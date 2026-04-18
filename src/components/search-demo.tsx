import type { SearchResult, SearchStatus } from "@/lib/demo-types";

type SearchDemoProps = {
  query: string;
  results: SearchResult[];
  searchError: string | null;
  status: SearchStatus;
};

const DATE_ONLY_TIME_ZONE = "UTC";

function formatNumber(value: number | null) {
  if (value === null) {
    return "";
  }

  return value.toLocaleString("en-US");
}

function formatPostedDate(value: string | null) {
  if (!value) {
    return null;
  }

  const safeValue = `${value}T00:00:00Z`;

  return new Intl.DateTimeFormat("en-CH", {
    dateStyle: "medium",
    timeZone: DATE_ONLY_TIME_ZONE,
  }).format(new Date(safeValue));
}

function getHostLabel(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function buildMetaLine(result: SearchResult) {
  return [getHostLabel(result.url), result.company, result.locations]
    .filter(Boolean)
    .join("  ·  ");
}

function buildSnippet(result: SearchResult) {
  return [
    result.category,
    result.workload,
    result.postedDate ? `Posted ${formatPostedDate(result.postedDate)}` : null,
  ]
    .filter(Boolean)
    .join("  ·  ");
}

function SearchResultItem({ result }: { result: SearchResult }) {
  const metaLine = buildMetaLine(result);
  const snippet = buildSnippet(result);

  return (
    <article className="space-y-1">
      {metaLine ? <p className="text-sm text-muted">{metaLine}</p> : null}
      <a
        className="block text-[1.45rem] leading-8 text-accent transition-colors hover:underline"
        href={result.url}
        target="_blank"
        rel="noreferrer"
      >
        {result.title}
      </a>
      {snippet ? <p className="text-sm text-muted">{snippet}</p> : null}
    </article>
  );
}

export function SearchDemo({
  query,
  results,
  searchError,
  status,
}: SearchDemoProps) {
  const trimmedQuery = query.trim();
  const showResults = Boolean(trimmedQuery || searchError);

  return (
    <div
      className={`mx-auto flex w-full max-w-5xl flex-1 flex-col px-6 ${
        showResults ? "pb-20 pt-8" : "min-h-screen justify-center pb-28"
      }`}
    >
      <section
        className={`w-full ${
          showResults ? "max-w-3xl" : "mx-auto max-w-2xl text-center"
        }`}
      >
        <h1
          className={`font-medium tracking-tight text-foreground ${
            showResults ? "mb-6 text-3xl" : "mb-8 text-6xl"
          }`}
        >
          Search Jobs
        </h1>

        <form className="w-full" method="get">
          <div className="flex items-center rounded-full border border-line bg-white px-5 shadow-[0_1px_6px_rgba(32,33,36,0.16)] transition-shadow focus-within:shadow-[0_2px_12px_rgba(32,33,36,0.22)]">
            <svg
              aria-hidden="true"
              className="mr-4 h-5 w-5 shrink-0 text-muted"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              className="h-14 w-full bg-transparent text-[1.05rem] text-foreground outline-none placeholder:text-muted"
              defaultValue={query}
              disabled={!status.isIndexReady}
              name="q"
              placeholder={
                status.isIndexReady
                  ? "Search by title, company, or location"
                  : "Preparing the search index..."
              }
              type="search"
            />
            <button className="sr-only" type="submit">
              Search
            </button>
          </div>
        </form>

        {!showResults && status.isIndexReady && status.sourceJobCount ? (
          <p className="mt-6 text-sm text-muted">
            Search across {formatNumber(status.sourceJobCount)} jobs.
          </p>
        ) : null}

        {!status.isIndexReady ? (
          <p className="mt-6 text-sm text-muted">
            The local index is still being prepared.
          </p>
        ) : null}

        {searchError ? (
          <p className="mt-4 text-sm text-[#d93025]">{searchError}</p>
        ) : null}
      </section>

      {showResults && !searchError ? (
        <section className="mt-10 max-w-3xl">
          {trimmedQuery ? (
            <p className="mb-6 text-sm text-muted">Results for “{trimmedQuery}”</p>
          ) : null}

          <div className="space-y-8">
            {results.length ? (
              results.map((result) => (
                <SearchResultItem
                  key={`${result.sourceId}-${result.jobId}`}
                  result={result}
                />
              ))
            ) : (
              <p className="text-sm text-muted">
                No close matches found. Try a role and a location.
              </p>
            )}
          </div>
        </section>
      ) : null}
    </div>
  );
}
