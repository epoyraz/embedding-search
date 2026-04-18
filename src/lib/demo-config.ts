import path from "node:path";

export const SOURCE_SQLITE_URL =
  "https://storage.googleapis.com/jobboard-data-exports/latest/all_jobs.sqlite";

export const SOURCE_MODEL_ID = "microsoft/harrier-oss-v1-270m";
export const ONNX_MODEL_ID = "onnx-community/harrier-oss-v1-270m-ONNX";
export const EMBEDDING_DIMENSIONS = 640;
export const EMBEDDING_DTYPE = "q8";

export const QUERY_PROMPT =
  "Instruct: Given a job search query, retrieve relevant job postings that match the candidate's intent\nQuery: ";

export const DEFAULT_INDEX_LIMIT_FALLBACK = 750;
export const DEFAULT_RESULT_LIMIT = 12;
export const MAX_RESULT_LIMIT = 24;
export const EMBEDDING_BATCH_SIZE = 8;
export const TOKEN_LIMIT = 256;

export const SOURCE_DB_PATH = path.join(
  process.cwd(),
  "data",
  "raw",
  "all_jobs.sqlite",
);

export const INDEX_DB_PATH = path.join(
  process.cwd(),
  "data",
  "search",
  "jobs-search.sqlite",
);

export const INDEX_LOCK_PATH = path.join(
  process.cwd(),
  "data",
  "search",
  "jobs-search.lock",
);

export const HF_CACHE_DIR = path.join(
  process.cwd(),
  ".cache",
  "huggingface",
);

export const QUICK_INDEX_LIMIT_OPTIONS = [250, 750, 2000];
