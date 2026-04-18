import { searchJobs } from "@/lib/job-search";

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
      query?: unknown;
    };

    if (typeof body.query !== "string" || !body.query.trim()) {
      return Response.json(
        { error: "Provide a query to run embedding search." },
        { status: 400 },
      );
    }

    const response = await searchJobs(
      body.query,
      normalizeLimit(body.limit),
    );

    return Response.json(response);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "The search request failed.";

    const status =
      message.includes("Build the index first") || message.includes("query")
        ? 409
        : 500;

    return Response.json({ error: message }, { status });
  }
}
