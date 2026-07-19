import { CohereRerank } from "@langchain/cohere";
import { env } from "../config/env.js";
import type { KnowledgeDocument } from "./types.js";

export async function rerankDocuments(
  query: string,
  docs: KnowledgeDocument[],
  topN = 5,
): Promise<KnowledgeDocument[]> {
  if (!docs.length) return [];

  if (env.COHERE_API_KEY) {
    try {
      const reranker = new CohereRerank({
        apiKey: env.COHERE_API_KEY,
        model: env.COHERE_RERANK_MODEL,
        topN,
      });
      return (await reranker.compressDocuments(
        docs,
        query,
      )) as KnowledgeDocument[];
    } catch (error) {
      console.warn(
        "Cohere rerank failed, falling back to local rerank:",
        error instanceof Error ? error.message : error,
      );
    }
  }

  return localRerank(query, docs).slice(0, topN);
}

function localRerank(
  query: string,
  docs: KnowledgeDocument[],
): KnowledgeDocument[] {
  const queryTerms = tokenize(query);

  return [...docs].sort(
    (a, b) => scoreDocument(b, queryTerms) - scoreDocument(a, queryTerms),
  );
}

function scoreDocument(doc: KnowledgeDocument, queryTerms: string[]): number {
  const text =
    `${doc.pageContent}\n${Object.values(doc.metadata).join(" ")}`.toLowerCase();
  return queryTerms.reduce(
    (score, term) => score + (text.includes(term) ? 1 : 0),
    0,
  );
}

function tokenize(text: string): string[] {
  const asciiTerms = text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  const chineseTerms = text.match(/[\u4e00-\u9fa5]{2,}/g) ?? [];
  return [...new Set([...asciiTerms, ...chineseTerms])];
}
