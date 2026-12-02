import { NextRequest, NextResponse } from "next/server";
import { rateLimitClue, tooManyRequests } from "@/lib/rateLimit";
import { db } from "@/lib/db";
import { auth } from "@/auth";

export async function POST(req: NextRequest) {
  if (!rateLimitClue(req)) return tooManyRequests();
  try {
    let body: unknown;
    try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 }); }
    const b = (body || {}) as Record<string, unknown>;
    const puzzle_id = typeof b.puzzle_id === "string" ? b.puzzle_id.trim() : "";
    const requested_clue_order = typeof b.requested_clue_order === "number" ? b.requested_clue_order : NaN;
    const guest_id = typeof b.guest_id === "string" ? b.guest_id.trim().slice(0,128) : "";

    if (!puzzle_id || typeof requested_clue_order !== "number") {
      return NextResponse.json(
        { error: "puzzle_id and requested_clue_order are required" },
        { status: 400 }
      );
    }

    if (requested_clue_order < 1 || requested_clue_order > 5) {
      return NextResponse.json(
        { error: "Invalid requested clue order" },
        { status: 400 }
      );
    }

    // Clue 1 is always public
    if (requested_clue_order > 1) {
      // Find session if logged in
      const session = await auth();
      const userId = (session?.user as any)?.id || null;

      // Check for guess logs
      const userFilter = userId ? { userId } : { guestId: guest_id || "guest-none" };
      
      const previousGuess = await db.guess.findFirst({
        where: {
          puzzleId: puzzle_id,
          clueNumber: requested_clue_order - 1,
          ...userFilter
        }
      });

      if (!previousGuess) {
        return NextResponse.json(
          { error: "Cannot reveal next clue before attempting a guess on the current clue." },
          { status: 403 }
        );
      }
    }

    // Fetch the specific clue
    const clue = await db.clue.findFirst({
      where: {
        puzzleId: puzzle_id,
        clueOrder: requested_clue_order
      }
    });

    if (!clue) {
      return NextResponse.json(
        { error: "Clue not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      order: clue.clueOrder,
      text: clue.clueText
    });
  } catch (error: any) {
    console.error("Failed to fetch clue:", error);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    );
  }
}
