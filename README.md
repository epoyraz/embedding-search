# Search Jobs

A clean, search-first Next.js demo for semantic job search over the latest Swiss job export.

![Search demo screenshot](docs/search-demo.png)

## What It Does

- downloads the latest `all_jobs.sqlite` export from `jobboard-data-exports`
- creates embeddings for job cards with Microsoft Harrier
- stores vectors locally in SQLite with `sqlite-vec`
- serves a minimal search UI that feels closer to a search engine than a dashboard

The runtime uses the JavaScript-friendly ONNX port of Harrier:

- source model: `microsoft/harrier-oss-v1-270m`
- runtime model: `onnx-community/harrier-oss-v1-270m-ONNX`

## Stack

- Next.js 16
- React 19
- `better-sqlite3`
- `sqlite-vec`
- `@huggingface/transformers`

## Screenshot

The UI is intentionally minimal:

- one search field
- no debug panels
- no vector-score noise in the interface
- plain result links with lightweight metadata

## Local Setup

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

## Building The Index

Build the full local search index:

```bash
npm run index:jobs
```

Build a smaller subset for faster iteration:

```bash
npm run index:jobs -- --limit=250
```

## Notes

- The current source export contains compact job-card data, not full descriptions, so searchable text is synthesized from title, company, category, location, workload, and posting date.
- Model weights are downloaded locally into `.cache/huggingface/` on first use.
- Generated SQLite files live under `data/`.
- Model files, caches, and generated databases are ignored by git and are not committed to this repository.

## Why This Repo Exists

This is a small reference project for people who want to see a pragmatic local embedding-search setup in Next.js without pulling in a larger vector database or an overbuilt UI.
