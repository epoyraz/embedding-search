import { SearchDemo } from "@/components/search-demo";
import type { SearchResult } from "@/lib/demo-types";
import { getSearchStatus, searchJobs } from "@/lib/job-search";

export const dynamic = "force-dynamic";

type HomeProps = {
  searchParams: Promise<{
    q?: string;
  }>;
};

export default async function Home({ searchParams }: HomeProps) {
  const { q = "" } = await searchParams;
  const status = await getSearchStatus();
  const query = q.trim();
  let searchError: string | null = null;
  let results: SearchResult[] = [];

  if (query && status.isIndexReady) {
    try {
      const response = await searchJobs(query, 12);
      results = response.results;
    } catch (error) {
      searchError =
        error instanceof Error ? error.message : "Search failed.";
    }
  }

  return (
    <main className="flex flex-1 flex-col">
      <SearchDemo
        query={query}
        results={results}
        searchError={searchError}
        status={status}
      />
    </main>
  );
}
