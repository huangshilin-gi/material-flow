import { PGVectorStore } from "@langchain/community/vectorstores/pgvector";
import { OpenAIEmbeddings } from "@langchain/openai";
import { Pool } from "pg";
import { env } from "../config/env.js";
import type { KnowledgeDocument, KnowledgeMetadata } from "./types.js";

let vectorStore: PGVectorStore | null = null;

export const embeddings = new OpenAIEmbeddings({
  apiKey: env.QWEN_API_KEY,
  configuration: {
    baseURL: env.QWEN_BASE_URL,
  },
  model: env.QWEN_EMBEDDING_MODEL,
  dimensions: env.QWEN_EMBEDDING_DIMENSIONS,
  batchSize: 20,
});

const postgresConnectionOptions = {
  host: env.PGHOST,
  port: env.PGPORT,
  user: env.PGUSER,
  password: env.PGPASSWORD,
  database: env.PGDATABASE,
};

const storeConfig = {
  postgresConnectionOptions,
  tableName: env.PGVECTOR_TABLE,
  columns: {
    idColumnName: "id",
    vectorColumnName: "embedding",
    contentColumnName: "content",
    metadataColumnName: "metadata",
  },
  distanceStrategy: "cosine" as const,
};

export async function ensureDatabaseReady(): Promise<void> {
  const pool = new Pool(postgresConnectionOptions);
  try {
    await pool.query("CREATE EXTENSION IF NOT EXISTS vector");
  } finally {
    await pool.end();
  }
}

export async function resetKnowledgeTable(): Promise<void> {
  const pool = new Pool(postgresConnectionOptions);
  try {
    await pool.query(
      `DROP TABLE IF EXISTS ${quoteIdentifier(env.PGVECTOR_TABLE)}`,
    );
  } finally {
    await pool.end();
  }
  vectorStore = null;
}

export async function initVectorStore(
  chunks?: KnowledgeDocument[],
): Promise<PGVectorStore> {
  await ensureDatabaseReady();
  // 生成 embedding 向量
  if (chunks?.length) {
    vectorStore = await PGVectorStore.fromDocuments(
      chunks,
      embeddings,
      storeConfig,
    );
    await ensureVectorIndex(vectorStore);
    return vectorStore;
  }

  vectorStore = await PGVectorStore.initialize(embeddings, storeConfig);
  await ensureVectorIndex(vectorStore);
  return vectorStore;
}

export async function getVectorStore(): Promise<PGVectorStore> {
  if (!vectorStore) {
    console.log("[vectorStore] initializing PGVectorStore", {
      host: env.PGHOST,
      port: env.PGPORT,
      database: env.PGDATABASE,
      user: env.PGUSER,
      table: env.PGVECTOR_TABLE,
      embeddingModel: env.QWEN_EMBEDDING_MODEL,
      embeddingDimensions: env.QWEN_EMBEDDING_DIMENSIONS,
    });
    return initVectorStore();
  }

  return vectorStore;
}

export async function similaritySearchWithFilter(
  query: string,
  k = 20,
  filter?: Partial<KnowledgeMetadata>,
): Promise<KnowledgeDocument[]> {
  const store = await getVectorStore();
  const normalizedFilter = removeEmptyFilterValues(filter);

  console.log("[similaritySearchWithFilter] query =", query);
  console.log("[similaritySearchWithFilter] k =", k);
  console.log("[similaritySearchWithFilter] filter =", normalizedFilter);

  try {
    const results = (await store.similaritySearch(
      query,
      k,
      normalizedFilter,
    )) as KnowledgeDocument[];

    console.log(
      "[similaritySearchWithFilter] results.length =",
      results.length,
    );
    console.log(
      "[similaritySearchWithFilter] sample metadata =",
      results.slice(0, 3).map((doc) => doc.metadata),
    );

    return results;
  } catch (error) {
    console.error("[similaritySearchWithFilter] error =", error);
    throw error;
  }
}

async function ensureVectorIndex(store: PGVectorStore): Promise<void> {
  const storeWithIndex = store as PGVectorStore & {
    ensureIndexInStore?: (dimensions?: number) => Promise<void>;
  };

  try {
    await storeWithIndex.ensureIndexInStore?.(env.QWEN_EMBEDDING_DIMENSIONS);
  } catch (error) {
    console.warn(
      "Vector index creation skipped:",
      error instanceof Error ? error.message : error,
    );
  }
}

type MetadataFilterValue = string | number | boolean;
type MetadataFilter = Record<string, MetadataFilterValue>;

function removeEmptyFilterValues(
  filter?: Partial<KnowledgeMetadata>,
): MetadataFilter | undefined {
  if (!filter) return undefined;

  const entries = Object.entries(filter).filter(
    (entry): entry is [string, MetadataFilterValue] =>
      typeof entry[1] === "string" ||
      typeof entry[1] === "number" ||
      typeof entry[1] === "boolean",
  );
  return entries.length ? Object.fromEntries(entries) : undefined;
}

function quoteIdentifier(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`;
}
