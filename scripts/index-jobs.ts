import { indexJobs } from "../src/lib/job-search";

function parseLimitArgument() {
  const argument = process.argv.find((value) => value.startsWith("--limit="));

  if (!argument) {
    return undefined;
  }

  const value = Number(argument.split("=")[1]);

  return Number.isFinite(value) ? value : undefined;
}

const limit = parseLimitArgument();

async function main() {
  console.log(
    limit
      ? `Building the job index with limit=${limit}...`
      : "Building the job index for the full dataset...",
  );

  const status = await indexJobs({ limit });

  console.log(JSON.stringify(status, null, 2));
}

void main().catch((error) => {
  const message =
    error instanceof Error ? error.message : "The index build failed.";

  console.error(message);
  process.exitCode = 1;
});
