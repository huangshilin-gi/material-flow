import type { KnowledgeDocument, KnowledgeMetadata } from "./types.js";
import { similaritySearchWithFilter } from "./vectorStore.js";

let allChunks: KnowledgeDocument[] = [];

export function setAllChunks(chunks: KnowledgeDocument[]): void {
  allChunks = chunks;
}

export async function hybridSearch(
  query: string,
  metadataFilter?: Partial<KnowledgeMetadata>,
  options: { vectorK?: number; keywordK?: number } = {},
): Promise<KnowledgeDocument[]> {
  const vectorK = options.vectorK ?? 20;
  const keywordK = options.keywordK ?? 10;

  console.log("[hybridSearch] query =", query);
  console.log("[hybridSearch] metadataFilter =", metadataFilter);
  console.log("[hybridSearch] vectorK =", vectorK, "keywordK =", keywordK);

  let vectorResults: KnowledgeDocument[] = [];
  try {
    vectorResults = await similaritySearchWithFilter(
      query,
      vectorK,
      metadataFilter,
    );
    console.log("[hybridSearch] vectorResults.length =", vectorResults.length);
  } catch (error) {
    console.error("[hybridSearch] vector search error =", error);
  }

  let keywordResults: KnowledgeDocument[] = [];
  try {
    keywordResults =
      keywordK > 0 ? await keywordSearch(query, keywordK, metadataFilter) : [];
    console.log("[hybridSearch] keywordResults.length =", keywordResults.length);
  } catch (error) {
    console.error("[hybridSearch] keyword search error =", error);
  }

  const merged = mergeHybridResults(vectorResults, keywordResults);
  console.log("[hybridSearch] merged.length =", merged.length);

  return merged;
}

async function keywordSearch(
  query: string,
  k: number,
  metadataFilter?: Partial<KnowledgeMetadata>,
): Promise<KnowledgeDocument[]> {
  if (!allChunks.length) return [];

  const terms = tokenize(query);
  if (!terms.length) return [];

  const scored = filterByMetadata(allChunks, metadataFilter)
    .map((doc) => ({ doc, score: scoreKeywordMatch(doc.pageContent, terms) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, k)
    .map((item) => item.doc);

  return scored;
}

function filterByMetadata(
  docs: KnowledgeDocument[],
  filter?: Partial<KnowledgeMetadata>,
): KnowledgeDocument[] {
  const activeFilter = Object.entries(filter ?? {}).filter(
    ([, value]) => value !== undefined && value !== null && value !== "",
  );
  if (!activeFilter.length) return docs;

  return docs.filter((doc) =>
    activeFilter.every(([key, value]) => {
      const metadataValue = doc.metadata[key];
      return typeof metadataValue === "string" && typeof value === "string"
        ? metadataValue.toLowerCase() === value.toLowerCase()
        : metadataValue === value;
    }),
  );
}

function mergeHybridResults(
  vectorResults: KnowledgeDocument[],
  keywordResults: KnowledgeDocument[],
): KnowledgeDocument[] {
  const keywordRankById = new Map<string, number>();

  keywordResults.forEach((doc, index) => {
    keywordRankById.set(getDocumentId(doc), index);
  });

  const promotedVectorResults = vectorResults
    .map((doc, index) => {
      const keywordRank = keywordRankById.get(getDocumentId(doc));
      const promotion =
        keywordRank === undefined
          ? 0
          : Math.min(3, keywordResults.length - keywordRank);

      return {
        doc,
        score: index - promotion,
        index,
      };
    })
    .sort((a, b) => a.score - b.score || a.index - b.index)
    .map((item) => item.doc);

  return mergeAndDeduplicate([...promotedVectorResults, ...keywordResults]);
}

function mergeAndDeduplicate(docs: KnowledgeDocument[]): KnowledgeDocument[] {
  const seen = new Set<string>();

  return docs.filter((doc) => {
    const id = getDocumentId(doc);
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

function getDocumentId(doc: KnowledgeDocument): string {
  return String(
    doc.metadata.chunkId ??
      `${doc.metadata.source ?? "unknown"}:${doc.pageContent.slice(0, 80)}`,
  );
}

function isLexicallyRelated(query: string, doc: KnowledgeDocument): boolean {
  const terms = tokenize(query);
  if (!terms.length) return true;

  const text =
    `${doc.pageContent}\n${Object.values(doc.metadata).join(" ")}`.toLowerCase();
  const matchedTerms = terms.filter((term) => text.includes(term));
  return matchedTerms.length > 0;
}

function tokenize(query: string): string[] {
  const normalized = query.toLowerCase();
  const latinTerms = normalized.match(/[a-z0-9]{2,}/g) ?? [];
  const cjkTerms = normalized.match(/[\p{Script=Han}]{2,}/gu) ?? [];
  const cjkBigrams = cjkTerms.flatMap((term) => {
    const chars = [...term];
    return chars.length <= 2
      ? [term]
      : chars.slice(0, -1).map((char, index) => `${char}${chars[index + 1]}`);
  });

  return [...new Set([...latinTerms, ...cjkTerms, ...cjkBigrams])];
}

function scoreKeywordMatch(content: string, terms: string[]): number {
  const text = content.toLowerCase();

  // 这里相当于轻量版关键词 rank：命中的 query 词越多、出现次数越多，分数越高。
  // keywordSearch 会按这个分数倒序返回，因此纯关键词补充结果本身也是按相关性排序的。
  return terms.reduce((score, term) => {
    const matches = text.matchAll(new RegExp(escapeRegExp(term), "g"));
    return score + [...matches].length;
  }, 0);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function formatError(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;

  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}
