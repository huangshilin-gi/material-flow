import { generateAnswer } from "./answerGenerator.js";
import { extractMetadataFilter } from "./metadataExtractor.js";
import { hybridSearch } from "./hybridRetriever.js";
import { rerankDocuments } from "./reranker.js";
import type { RetrievalOptions, RetrievedDocument } from "./types.js";

export async function retrieveKnowledge(query: string, options: RetrievalOptions = {}): Promise<RetrievedDocument[]> {
  const extractedFilter = await extractMetadataFilter(query);
  const filter = { ...extractedFilter, ...options.filter };
  const candidates = await searchWithFilterFallback(query, filter, {
    vectorK: options.vectorK ?? options.k ?? 20,
    keywordK: options.keywordK ?? 10,
  });
  const topDocs = await rerankDocuments(query, candidates, options.rerankK ?? options.k ?? 5);

  return topDocs.map((doc) => ({
    content: doc.pageContent,
    metadata: doc.metadata,
  }));
}

export async function askKnowledgeBase(query: string, options: RetrievalOptions = {}) {
  const extractedFilter = await extractMetadataFilter(query);
  const filter = { ...extractedFilter, ...options.filter };
  const candidates = await searchWithFilterFallback(query, filter, {
    vectorK: options.vectorK ?? 20,
    keywordK: options.keywordK ?? 10,
  });
  const docs = await rerankDocuments(query, candidates, options.rerankK ?? options.k ?? 5);
  const answer = await generateAnswer(query, docs);

  return {
    answer,
    filter,
    sources: docs.map((doc) => ({
      content: doc.pageContent,
      metadata: doc.metadata,
    })),
  };
}

async function searchWithFilterFallback(
  query: string,
  filter: RetrievalOptions["filter"],
  options: { vectorK: number; keywordK: number },
) {
  const candidates = await hybridSearch(query, filter, options);
  if (candidates.length || !hasActiveFilter(filter)) return candidates;

  console.warn("No documents matched metadata filter; retrying without filter.", filter);
  return hybridSearch(query, undefined, options);
}

function hasActiveFilter(filter: RetrievalOptions["filter"]): boolean {
  return Object.values(filter ?? {}).some((value) => value !== undefined && value !== null && value !== "");
}
