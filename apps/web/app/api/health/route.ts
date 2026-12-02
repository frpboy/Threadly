import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  const start = Date.now();
  const checks: Record<string, unknown> = {
    up: true,
    timestamp: new Date().toISOString(),
    env: process.env.NODE_ENV || "development",
    db: "unknown",
    latencyMs: 0,
  };

  try {
    // Lightweight DB ping – uses Prisma $queryRaw via a known table
    await db.$queryRaw`SELECT 1`;
    checks.db = "ok";
  } catch (err) {
    checks.db = "error";
    checks.up = false;
    console.error("[health] DB ping failed", err);
  }

  checks.latencyMs = Date.now() - start;
  const ok = checks.db === "ok";

  return NextResponse.json(
    { status: ok ? "ok" : "degraded", checks },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } }
  );
}
