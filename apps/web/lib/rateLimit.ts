import { NextRequest, NextResponse } from "next/server";

/**
 * Simple in-memory rate limiter for abuse protection on guess/clue APIs.
 * In serverless (Vercel) each instance has its own map – this is a best-effort
 * guard, not a distributed limit. For strict abuse control use Upstash/Redis later.
 */
type Bucket = { count: number; reset: number };
const store = new Map<string, Bucket>();

const MAX_GUESSES_PER_MIN = 30;
const MAX_CLUES_PER_MIN = 60;
const WINDOW_MS = 60_000;

function key(req: NextRequest, prefix: string) {
  const fwd = req.headers.get("x-forwarded-for");
  const ip = fwd?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
  return `${prefix}:${ip}`;
}

function checkLimit(req: NextRequest, prefix: string, max: number): boolean {
  const k = key(req, prefix);
  const now = Date.now();
  const bucket = store.get(k);
  if (!bucket || bucket.reset < now) {
    store.set(k, { count: 1, reset: now + WINDOW_MS });
    return true;
  }
  bucket.count += 1;
  return bucket.count <= max;
}

export function rateLimitGuess(req: NextRequest): boolean {
  return checkLimit(req, "guess", MAX_GUESSES_PER_MIN);
}
export function rateLimitClue(req: NextRequest): boolean {
  return checkLimit(req, "clue", MAX_CLUES_PER_MIN);
}
export function tooManyRequests() {
  return NextResponse.json({ error: "Too many requests. Please slow down." }, { status: 429 });
}
