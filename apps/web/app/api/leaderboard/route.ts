import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { auth } from "@/auth";

// Helper to find or seed the current active season
async function getOrCreateActiveSeason() {
  const today = new Date();

  let season = await db.leaderboardSeason.findFirst({
    where: {
      startDate: { lte: today },
      endDate: { gte: today }
    }
  });

  if (!season) {
    // Seed new 30-day season
    const endDate = new Date();
    endDate.setDate(endDate.getDate() + 30);

    season = await db.leaderboardSeason.create({
      data: {
        name: `Season ${new Date().toLocaleString("default", { month: "long" })} ${new Date().getFullYear()}`,
        startDate: today,
        endDate: endDate
      }
    });
  }

  return season;
}

export async function GET() {
  try {
    const season = await getOrCreateActiveSeason();

    const entries = await db.leaderboardEntry.findMany({
      where: { seasonId: season.id },
      orderBy: { score: "desc" },
      take: 50,
      include: {
        user: {
          select: {
            id: true,
            name: true,
            username: true,
            image: true
          }
        }
      }
    });

    return NextResponse.json({
      season_name: season.name,
      ends_at: season.endDate,
      entries: entries.map(e => ({
        id: e.id,
        score: e.score,
        username: e.user?.username || e.user?.name || `Guest_${e.guestId?.substring(0, 5)}`,
        avatar: e.user?.image || null
      }))
    });
  } catch (error: any) {
    console.error("Leaderboard GET failed:", error);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    );
  }
}

export async function POST(_req: NextRequest) {
  // Server-authoritative scoring only: scores must come from verified /api/guess.
  // Direct client score submissions are rejected to prevent leaderboard cheating (see #27).
  return NextResponse.json(
    { error: "Direct score submission is not allowed. Scores are awarded by POST /api/guess only." },
    { status: 403 }
  );
}
