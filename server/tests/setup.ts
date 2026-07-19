import { Document } from "@langchain/core/documents";

import fs from "node:fs";

import path from "node:path";

import { fileURLToPath } from "node:url";

import { chunkDocuments } from "../src/rag/chunker.js";

import { setAllChunks } from "../src/rag/hybridRetriever.js";

import {
  initVectorStore,
  resetKnowledgeTable,
} from "../src/rag/vectorStore.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export async function setupTestDatabase(): Promise<void> {
  const rawDocs = loadMockDocuments();

  const chunks = await chunkDocuments(rawDocs);

  await resetKnowledgeTable();

  await initVectorStore(chunks);

  setAllChunks(chunks);
}

export function loadMockDocuments(): Document[] {
  const mockDir = path.join(__dirname, "../mock/documents");

  const files = fs.readdirSync(mockDir);

  return files.map((file) => {
    const content = fs.readFileSync(path.join(mockDir, file), "utf-8");

    return new Document({
      pageContent: content,

      metadata: { source: file },
    });
  });
}
