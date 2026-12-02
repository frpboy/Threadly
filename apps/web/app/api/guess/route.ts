import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { auth } from "@/auth";
import { checkAnswer } from "@/services/answerService";
import { calculateScore } from "@/services/scoringService";
import { updatePlayerStreak } from "@/services/streakService";
import { updatePlayerStats } from "@/services/statsService";
import { recalculatePuzzleDifficulty } from "@/services/difficultyService";
import { rateLimitGuess, tooManyRequests } from "@/lib/rateLimit";

function clampClues(n: number) {
  if (!Number.isFinite(n)) return 1;
  return Math.min(5, Math.max(1, Math.round(n)));
}

export async function POST(req: NextRequest) {
  if (!rateLimitGuess(req)) return tooManyRequests();
  try {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }
    const b = (body || {}) as Record<string, unknown>;
    const puzzle_id = typeof b.puzzle_id === "string" ? b.puzzle_id.trim() : "";
    const guessRaw = typeof b.guess === "string" ? b.guess.trim() : "";
    const clientClues = typeof b.clues_revealed === "number" ? b.clues_revealed : 1;
    const guest_id = typeof b.guest_id === "string" && b.guest_id.trim().length > 0 ? b.guest_id.trim().slice(0, 128) : null;

    if (!puzzle_id || !guessRaw) {
      return NextResponse.json(
        { error: "puzzle_id and guess fields are required" },
        { status: 400 }
      );
    }
    if (guessRaw.length > 500) {
      return NextResponse.json({ error: "Guess too long (max 500 chars)" }, { status: 400 });
    }

    const puzzle = await db.puzzle.findUnique({
      where: { id: puzzle_id }
    });

    if (!puzzle) {
      return NextResponse.json({ error: "Puzzle not found" }, { status: 404 });
    }
    if (puzzle.status !== "published") {
      return NextResponse.json({ error: "Puzzle not published" }, { status: 403 });
    }

    const session = await auth();
    const userId = (session?.user as any)?.id || null;

    // Server-authoritative clue count: derive from persisted guesses for this player + 1.
    // Ignore client-supplied clues_revealed except as a clamped fallback when no history exists.
    let serverClues = clampClues(clientClues);
    try {
      const filter = userId ? { userId } : guest_id ? { guestId: guest_id } : null;
      if (filter) {
        const priorCount = await db.guess.count({
          where: { puzzleId: puzzle.id, ...filter },
        });
        // At least 1 clue revealed for first guess; each prior guess reveals one more (max 5)
        serverClues = clampClues(Math.max(1, priorCount + 1));
        // Never trust client to lower clue count below server-derived
        if (serverClues < clampClues(clientClues) && priorCount > 0) {
          serverClues = clampClues(clientClues);
        }
      }
    } catch (e) {
      console.error("Failed to derive server clue count, falling back to clamped client value", e);
      serverClues = clampClues(clientClues);
    }
    const clues_revealed = serverClues;

    // Prevent guesses after solve/exhaustion
    try {
      const filter2 = userId ? { userId } : guest_id ? { guestId: guest_id } : null;
      if (filter2) {
        const solved = await db.guess.findFirst({
          where: { puzzleId: puzzle.id, ...filter2, isCorrect: true },
          select: { id: true },
        });
        if (solved) {
          return NextResponse.json(
            { error: "Already solved", correct: true, clues_used: clues_revealed },
            { status: 409 }
          );
        }
      }
    } catch {}

    const { isCorrect, similarity } = checkAnswer(guessRaw, puzzle.answer);

    let scoreAwarded = 0;
    if (isCorrect) {
      scoreAwarded = calculateScore(clues_revealed);
    }

    await db.guess.create({
      data: {
        userId,
        guestId: guest_id || null,
        puzzleId: puzzle.id,
        guessText: guessRaw.slice(0, 500),
        isCorrect: isCorrect,
        clueNumber: clues_revealed
      }
    });

    const streakInfo = await updatePlayerStreak(userId, guest_id || null, isCorrect);
    const statsInfo = await updatePlayerStats(userId, guest_id || null, isCorrect, clues_revealed);

    if (isCorrect && scoreAwarded > 0) {
      try {
        const today = new Date();
        let season = await db.leaderboardSeason.findFirst({
          where: {
            startDate: { lte: today },
            endDate: { gte: today }
          }
        });
        if (!season) {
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

        const userFilter = userId ? { userId } : { guestId: guest_id };
        const existingEntry = await db.leaderboardEntry.findFirst({
          where: { seasonId: season.id, ...userFilter }
        });

        if (existingEntry) {
          await db.leaderboardEntry.update({
            where: { id: existingEntry.id },
            data: { score: existingEntry.score + scoreAwarded }
          });
        } else {
          const data: any = {
            seasonId: season.id,
            score: scoreAwarded,
            updatedAt: new Date()
          };
          if (userId) data.userId = userId;
          else if (guest_id) data.guestId = guest_id;
          await db.leaderboardEntry.create({ data });
        }
      } catch (leaderboardErr) {
        console.error("Failed to update leaderboard score:", leaderboardErr);
      }
    }

    recalculatePuzzleDifficulty(puzzle.id).catch(err => {
      console.error("Difficulty engine failed:", err);
    });

    const showAnswer = isCorrect || clues_revealed >= 5;

    return NextResponse.json({
      correct: isCorrect,
      similarity_score: parseFloat(similarity.toFixed(2)),
      clues_used: clues_revealed,
      score_awarded: scoreAwarded,
      answer: showAnswer ? puzzle.answer : undefined,
      streak: streakInfo.currentStreak,
      stats: statsInfo,
      message: isCorrect ? "Correct!" : "Incorrect answer"
    });
  } catch (error: any) {
    console.error("Failed to process guess:", error);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    );
  }
}
