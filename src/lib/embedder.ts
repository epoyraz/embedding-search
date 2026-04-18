import { AutoModel, AutoTokenizer, env } from "@huggingface/transformers";

import {
  EMBEDDING_DTYPE,
  HF_CACHE_DIR,
  ONNX_MODEL_ID,
  QUERY_PROMPT,
  SOURCE_MODEL_ID,
  TOKEN_LIMIT,
} from "./demo-config";

type EmbeddingResources = {
  model: Awaited<ReturnType<typeof AutoModel.from_pretrained>>;
  tokenizer: Awaited<ReturnType<typeof AutoTokenizer.from_pretrained>>;
};

let embeddingResourcesPromise: Promise<EmbeddingResources> | null = null;

function normalizeInput(text: string) {
  return text.trim().replace(/\s+/g, " ");
}

async function getEmbeddingResources() {
  if (embeddingResourcesPromise) {
    return embeddingResourcesPromise;
  }

  embeddingResourcesPromise = (async () => {
    env.cacheDir = HF_CACHE_DIR;
    env.allowLocalModels = false;

    const tokenizer = await AutoTokenizer.from_pretrained(ONNX_MODEL_ID);
    const model = await AutoModel.from_pretrained(ONNX_MODEL_ID, {
      dtype: EMBEDDING_DTYPE,
    });

    return { model, tokenizer };
  })();

  return embeddingResourcesPromise;
}

async function embedTexts(texts: string[]) {
  const cleanedTexts = texts.map(normalizeInput).filter(Boolean);

  if (!cleanedTexts.length) {
    return [];
  }

  const { model, tokenizer } = await getEmbeddingResources();
  const inputs = tokenizer(cleanedTexts, {
    max_length: TOKEN_LIMIT,
    padding: true,
    truncation: true,
  });

  const outputs = await model(inputs);
  const vectors = outputs.sentence_embedding.tolist() as number[][];

  return vectors.map((values) => Float32Array.from(values));
}

export async function embedDocuments(texts: string[]) {
  return embedTexts(texts);
}

export async function embedQuery(query: string) {
  const [embedding] = await embedTexts([`${QUERY_PROMPT}${query}`]);

  if (!embedding) {
    throw new Error("The query could not be embedded.");
  }

  return embedding;
}

export function getEmbeddingModelLabel() {
  return `${SOURCE_MODEL_ID} via ${ONNX_MODEL_ID} (${EMBEDDING_DTYPE})`;
}
