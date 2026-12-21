import { NextResponse } from "next/server";

export function timedJson(body: unknown, status: number, started: number, route: string) {
  const durationMs = Math.round(performance.now() - started);
  const operationId = crypto.randomUUID();
  const response = NextResponse.json(body, { status });
  response.headers.set("Server-Timing", `app;dur=${durationMs}`);
  response.headers.set("x-operation-id", operationId);
  if (durationMs >= 1500) {
    console.warn(JSON.stringify({ event: "slow-api", route, operationId, durationMs }));
  }
  return response;
}
