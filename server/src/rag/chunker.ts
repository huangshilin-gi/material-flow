import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import type { KnowledgeDocument, KnowledgeMetadata } from "./types.js";

// chunk切割
export async function chunkDocuments(
  rawDocs: KnowledgeDocument[],
): Promise<KnowledgeDocument[]> {
  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize: 600, // 600字符
    chunkOverlap: 100, // 重叠100字符
    separators: [
      "\n## ",
      "\n### ",
      "\n#### ",
      "\n\n",
      "\n",
      "。",
      ". ",
      " ",
      "",
    ],
  });

  const chunks = (await splitter.splitDocuments(
    rawDocs,
  )) as KnowledgeDocument[];

  return chunks.map((chunk, index) => {
    const metadata: KnowledgeMetadata = {
      ...chunk.metadata,
      chunkIndex: index,
      chunkId: buildChunkId(chunk.metadata.source, index),
    };

    return {
      ...chunk,
      metadata,
    };
  });
}

function buildChunkId(source: unknown, index: number): string {
  const normalizedSource = typeof source === "string" ? source : "unknown";
  return `${normalizedSource}#${index}`;
}
