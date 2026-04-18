import { existsSync } from "node:fs";
import { mkdir, open, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";

import Database from "better-sqlite3";
import * as sqliteVec from "sqlite-vec";

import {
  DEFAULT_INDEX_LIMIT_FALLBACK,
  DEFAULT_RESULT_LIMIT,
  EMBEDDING_BATCH_SIZE,
  EMBEDDING_DIMENSIONS,
  INDEX_DB_PATH,
  INDEX_LOCK_PATH,
  MAX_RESULT_LIMIT,
  QUERY_PROMPT,
  SOURCE_DB_PATH,
  SOURCE_SQLITE_URL,
} from "./demo-config";
import type {
  SearchResponse,
  SearchResult,
  SearchStatus,
} from "./demo-types";
import { embedDocuments, embedQuery, getEmbeddingModelLabel } from "./embedder";

type RawJobRow = {
  category: string | null;
  company: string | null;
  jobId: string;
  locations: string | null;
  postedDate: string | null;
  sourceId: number;
  title: string;
  url: string;
  workloadMaxPercent: number | null;
  workloadMinPercent: number | null;
};

type IndexedJobRow = {
  category: string | null;
  company: string | null;
  jobId: string;
  locations: string | null;
  postedDate: string | null;
  searchableText: string;
  sourceId: number;
  title: string;
  url: string;
  workload: string | null;
};

type SearchRow = {
  category: string | null;
  company: string | null;
  distance: number;
  jobId: string;
  locations: string | null;
  postedDate: string | null;
  searchableText: string;
  sourceId: number;
  title: string;
  url: string;
  workload: string | null;
};

let activeIndexPromise: Promise<SearchStatus> | null = null;

function clampInteger(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, Math.round(value)));
}

function resolveDefaultIndexLimit(sourceJobCount: number | null) {
  return sourceJobCount ?? DEFAULT_INDEX_LIMIT_FALLBACK;
}

function formatWorkload(
  workloadMinPercent: number | null,
  workloadMaxPercent: number | null,
) {
  if (workloadMinPercent && workloadMaxPercent) {
    return `${workloadMinPercent}-${workloadMaxPercent}%`;
  }

  if (workloadMinPercent) {
    return `${workloadMinPercent}%+`;
  }

  if (workloadMaxPercent) {
    return `up to ${workloadMaxPercent}%`;
  }

  return null;
}

function buildSearchableText(job: RawJobRow) {
  const workload = formatWorkload(
    job.workloadMinPercent,
    job.workloadMaxPercent,
  );

  return [
    job.title,
    job.company ? `Company: ${job.company}` : null,
    job.category ? `Category: ${job.category}` : null,
    job.locations ? `Location: ${job.locations}` : null,
    workload ? `Workload: ${workload}` : null,
    job.postedDate ? `Posted: ${job.postedDate}` : null,
  ]
    .filter(Boolean)
    .join(". ");
}

function mapIndexedJob(job: RawJobRow): IndexedJobRow {
  return {
    category: job.category,
    company: job.company,
    jobId: job.jobId,
    locations: job.locations,
    postedDate: job.postedDate,
    searchableText: buildSearchableText(job),
    sourceId: job.sourceId,
    title: job.title,
    url: job.url,
    workload: formatWorkload(job.workloadMinPercent, job.workloadMaxPercent),
  };
}

function embeddingToBuffer(embedding: Float32Array) {
  return Buffer.from(embedding.buffer);
}

function distanceToSimilarity(distance: number) {
  const cosine = 1 - (distance * distance) / 2;
  return Math.max(0, Math.min(1, cosine));
}

async function ensureLocalDirectories() {
  await Promise.all([
    mkdir(path.dirname(SOURCE_DB_PATH), { recursive: true }),
    mkdir(path.dirname(INDEX_DB_PATH), { recursive: true }),
  ]);
}

async function downloadSourceDatabase() {
  await ensureLocalDirectories();

  if (existsSync(SOURCE_DB_PATH)) {
    return;
  }

  const response = await fetch(SOURCE_SQLITE_URL, { cache: "no-store" });

  if (!response.ok) {
    throw new Error(
      `Could not download the source SQLite export (${response.status}).`,
    );
  }

  const arrayBuffer = await response.arrayBuffer();
  await writeFile(SOURCE_DB_PATH, Buffer.from(arrayBuffer));
}

async function acquireIndexLock() {
  await ensureLocalDirectories();

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const handle = await open(INDEX_LOCK_PATH, "wx");
      const payload = JSON.stringify(
        {
          createdAt: new Date().toISOString(),
          pid: process.pid,
        },
        null,
        2,
      );

      await handle.writeFile(payload);

      return async () => {
        await handle.close();
        await rm(INDEX_LOCK_PATH, { force: true });
      };
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "EEXIST"
      ) {
        let lockDetails = "";
        let lockPid: number | null = null;

        try {
          lockDetails = await readFile(INDEX_LOCK_PATH, "utf8");
          const parsed = JSON.parse(lockDetails) as { pid?: unknown };

          if (typeof parsed.pid === "number" && Number.isInteger(parsed.pid)) {
            lockPid = parsed.pid;
          }
        } catch {
          lockDetails = "";
        }

        const lockIsStale = lockPid
          ? !isProcessAlive(lockPid)
          : false;

        if (lockIsStale) {
          await rm(INDEX_LOCK_PATH, { force: true });
          continue;
        }

        const suffix = lockDetails ? ` Current lock: ${lockDetails}` : "";

        throw new Error(
          `An index build is already running in another process.${suffix}`,
        );
      }

      throw error;
    }
  }

  throw new Error("Could not acquire the index lock.");
}

function isProcessAlive(pid: number) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function openSourceDatabase() {
  return new Database(SOURCE_DB_PATH, {
    fileMustExist: true,
    readonly: true,
  });
}

function openIndexDatabase() {
  const db = new Database(INDEX_DB_PATH);
  db.pragma("journal_mode = WAL");
  db.pragma("synchronous = NORMAL");
  db.pragma("temp_store = MEMORY");
  sqliteVec.load(db);
  return db;
}

function getSourceJobCount(db: Database.Database) {
  const row = db.prepare("select count(*) as count from jobs").get() as {
    count: number;
  };

  return row.count;
}

function getSourceRows(db: Database.Database, limit: number) {
  const statement = db.prepare(`
    with distinct_locations as (
      select distinct jobId, city
      from job_locations
      where city is not null and trim(city) <> ''
    ),
    grouped_locations as (
      select jobId, group_concat(city, ', ') as locations
      from distinct_locations
      group by jobId
    )
    select
      jobs.id as sourceId,
      jobs.jobId as jobId,
      jobs.company as company,
      jobs.title as title,
      coalesce(grouped_locations.locations, nullif(trim(jobs.city), ''), 'Unknown') as locations,
      jobs.category as category,
      jobs.workload_min_percent as workloadMinPercent,
      jobs.workload_max_percent as workloadMaxPercent,
      jobs.url as url,
      jobs.postedDate as postedDate
    from jobs
    left join grouped_locations on grouped_locations.jobId = jobs.jobId
    order by date(jobs.postedDate) desc, jobs.id desc
    limit ?
  `);

  return statement.all(limit) as RawJobRow[];
}

function resetIndexDatabase(db: Database.Database) {
  db.exec(`
    drop table if exists job_embeddings;
    drop table if exists indexed_jobs;
    drop table if exists index_meta;

    create table indexed_jobs (
      source_id integer primary key,
      job_id text not null,
      title text not null,
      company text,
      locations text,
      category text,
      workload text,
      url text not null,
      posted_date text,
      searchable_text text not null
    );

    create virtual table job_embeddings using vec0(
      embedding float[${EMBEDDING_DIMENSIONS}]
    );

    create table index_meta (
      key text primary key,
      value text not null
    );
  `);
}

function writeIndexBatch(
  db: Database.Database,
  jobs: IndexedJobRow[],
  embeddings: Float32Array[],
) {
  const insertJob = db.prepare(`
    insert into indexed_jobs (
      source_id,
      job_id,
      title,
      company,
      locations,
      category,
      workload,
      url,
      posted_date,
      searchable_text
    ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertEmbedding = db.prepare(`
    insert into job_embeddings (rowid, embedding)
    values (cast(? as integer), ?)
  `);

  const transaction = db.transaction(() => {
    jobs.forEach((job, index) => {
      insertJob.run(
        job.sourceId,
        job.jobId,
        job.title,
        job.company,
        job.locations,
        job.category,
        job.workload,
        job.url,
        job.postedDate,
        job.searchableText,
      );

      insertEmbedding.run(job.sourceId, embeddingToBuffer(embeddings[index]));
    });
  });

  transaction();
}

function writeIndexMeta(
  db: Database.Database,
  values: Record<string, string | number>,
) {
  const statement = db.prepare(`
    insert into index_meta (key, value)
    values (?, ?)
  `);

  const transaction = db.transaction(() => {
    Object.entries(values).forEach(([key, value]) => {
      statement.run(key, String(value));
    });
  });

  transaction();
}

function readIndexMeta(db: Database.Database) {
  const rows = db.prepare("select key, value from index_meta").all() as Array<{
    key: string;
    value: string;
  }>;

  return Object.fromEntries(rows.map((row) => [row.key, row.value]));
}

function indexIsReady(db: Database.Database) {
  const row = db
    .prepare(`
      select count(*) as count
      from sqlite_master
      where type in ('table', 'view')
        and name in ('indexed_jobs', 'job_embeddings', 'index_meta')
    `)
    .get() as { count: number };

  return row.count === 3;
}

export async function getSearchStatus(): Promise<SearchStatus> {
  let sourceJobCount: number | null = null;
  const sourceExists = existsSync(SOURCE_DB_PATH);

  if (sourceExists) {
    const sourceDb = openSourceDatabase();

    try {
      sourceJobCount = getSourceJobCount(sourceDb);
    } finally {
      sourceDb.close();
    }
  }

  if (!existsSync(INDEX_DB_PATH)) {
    return {
      defaultIndexLimit: resolveDefaultIndexLimit(sourceJobCount),
      indexPath: INDEX_DB_PATH,
      indexedCount: 0,
      indexedLimit: null,
      isIndexReady: false,
      lastIndexedAt: null,
      modelLabel: getEmbeddingModelLabel(),
      sourceExists,
      sourceJobCount,
      sourcePath: SOURCE_DB_PATH,
      sourceUrl: SOURCE_SQLITE_URL,
    };
  }

  const indexDb = openIndexDatabase();

  try {
    if (!indexIsReady(indexDb)) {
      return {
        defaultIndexLimit: resolveDefaultIndexLimit(sourceJobCount),
        indexPath: INDEX_DB_PATH,
        indexedCount: 0,
        indexedLimit: null,
        isIndexReady: false,
        lastIndexedAt: null,
        modelLabel: getEmbeddingModelLabel(),
        sourceExists,
        sourceJobCount,
        sourcePath: SOURCE_DB_PATH,
        sourceUrl: SOURCE_SQLITE_URL,
      };
    }

    const countRow = indexDb
      .prepare("select count(*) as count from indexed_jobs")
      .get() as { count: number };
    const meta = readIndexMeta(indexDb);
    const resolvedSourceJobCount =
      sourceJobCount ?? (meta.sourceJobCount ? Number(meta.sourceJobCount) : null);

    return {
      defaultIndexLimit: resolveDefaultIndexLimit(resolvedSourceJobCount),
      indexPath: INDEX_DB_PATH,
      indexedCount: countRow.count,
      indexedLimit: meta.indexedLimit ? Number(meta.indexedLimit) : null,
      isIndexReady: countRow.count > 0,
      lastIndexedAt: meta.indexedAt ?? null,
      modelLabel: meta.modelLabel ?? getEmbeddingModelLabel(),
      sourceExists,
      sourceJobCount: resolvedSourceJobCount,
      sourcePath: SOURCE_DB_PATH,
      sourceUrl: SOURCE_SQLITE_URL,
    };
  } finally {
    indexDb.close();
  }
}

async function runIndex(limit?: number) {
  await downloadSourceDatabase();
  const releaseLock = await acquireIndexLock();
  const sourceDb = openSourceDatabase();
  const indexDb = openIndexDatabase();

  try {
    const sourceJobCount = getSourceJobCount(sourceDb);
    const safeLimit = clampInteger(
      limit ?? sourceJobCount,
      1,
      sourceJobCount,
    );
    const sourceRows = getSourceRows(sourceDb, safeLimit);
    const jobs = sourceRows.map(mapIndexedJob);

    resetIndexDatabase(indexDb);

    for (let offset = 0; offset < jobs.length; offset += EMBEDDING_BATCH_SIZE) {
      const batch = jobs.slice(offset, offset + EMBEDDING_BATCH_SIZE);
      const embeddings = await embedDocuments(
        batch.map((job) => job.searchableText),
      );

      writeIndexBatch(indexDb, batch, embeddings);
      console.log(
        `Indexed ${Math.min(offset + batch.length, jobs.length)} / ${jobs.length} jobs`,
      );
    }

    writeIndexMeta(indexDb, {
      indexedAt: new Date().toISOString(),
      indexedLimit: safeLimit,
      modelLabel: getEmbeddingModelLabel(),
      prompt: QUERY_PROMPT,
      sourceJobCount,
      sourceUrl: SOURCE_SQLITE_URL,
    });

    return getSearchStatus();
  } finally {
    indexDb.close();
    sourceDb.close();
    await releaseLock();
  }
}

export async function indexJobs(options?: { limit?: number }) {
  if (activeIndexPromise) {
    return activeIndexPromise;
  }

  activeIndexPromise = runIndex(options?.limit).finally(
    () => {
      activeIndexPromise = null;
    },
  );

  return activeIndexPromise;
}

export async function searchJobs(
  query: string,
  limit = DEFAULT_RESULT_LIMIT,
): Promise<SearchResponse> {
  const cleanQuery = query.trim();

  if (!cleanQuery) {
    throw new Error("Enter a search query before submitting.");
  }

  const status = await getSearchStatus();

  if (!status.isIndexReady) {
    throw new Error("Build the index first so the demo has vectors to search.");
  }

  const startTime = Date.now();
  const embedding = await embedQuery(cleanQuery);
  const safeLimit = clampInteger(limit, 1, MAX_RESULT_LIMIT);
  const indexDb = openIndexDatabase();

  try {
    const rows = indexDb
      .prepare(`
        select
          indexed_jobs.source_id as sourceId,
          indexed_jobs.job_id as jobId,
          indexed_jobs.title as title,
          indexed_jobs.company as company,
          indexed_jobs.locations as locations,
          indexed_jobs.category as category,
          indexed_jobs.workload as workload,
          indexed_jobs.url as url,
          indexed_jobs.posted_date as postedDate,
          indexed_jobs.searchable_text as searchableText,
          job_embeddings.distance as distance
        from job_embeddings
        join indexed_jobs on indexed_jobs.source_id = job_embeddings.rowid
        where job_embeddings.embedding match ?
          and k = cast(? as integer)
        order by job_embeddings.distance
      `)
      .all(embeddingToBuffer(embedding), safeLimit) as SearchRow[];

    const results: SearchResult[] = rows.map((row) => ({
      category: row.category,
      company: row.company,
      distance: row.distance,
      jobId: row.jobId,
      locations: row.locations,
      postedDate: row.postedDate,
      searchableText: row.searchableText,
      similarity: distanceToSimilarity(row.distance),
      sourceId: row.sourceId,
      title: row.title,
      url: row.url,
      workload: row.workload,
    }));

    return {
      query: cleanQuery,
      resultCount: results.length,
      results,
      tookMs: Date.now() - startTime,
    };
  } finally {
    indexDb.close();
  }
}

export async function getSourceFileTimestamp() {
  if (!existsSync(SOURCE_DB_PATH)) {
    return null;
  }

  const stats = await stat(SOURCE_DB_PATH);
  return stats.mtime.toISOString();
}
