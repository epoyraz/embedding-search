import { indexJobs } from "@/lib/job-search";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function normalizeLimit(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return undefined;
  }

  return value;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      limit?: unknown;
    };

    const startedAt = Date.now();
    const status = await indexJobs({ limit: normalizeLimit(body.limit) });

    return Response.json({
      status,
      tookMs: Date.now() - startedAt,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "The index build failed.";
    const status = message.includes("already running") ? 409 : 500;

    return Response.json({ error: message }, { status });
  }
}
