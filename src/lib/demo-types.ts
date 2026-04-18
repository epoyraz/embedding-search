export type SearchStatus = {
  defaultIndexLimit: number;
  indexPath: string;
  indexedCount: number;
  indexedLimit: number | null;
  isIndexReady: boolean;
  lastIndexedAt: string | null;
  modelLabel: string;
  sourceExists: boolean;
  sourceJobCount: number | null;
  sourcePath: string;
  sourceUrl: string;
};

export type SearchResult = {
  company: string | null;
  distance: number;
  jobId: string;
  locations: string | null;
  postedDate: string | null;
  searchableText: string;
  similarity: number;
  sourceId: number;
  title: string;
  url: string;
  workload: string | null;
  category: string | null;
};

export type SearchResponse = {
  query: string;
  resultCount: number;
  results: SearchResult[];
  tookMs: number;
};
