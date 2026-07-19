import type { Document } from "@langchain/core/documents";

export interface KnowledgeMetadata {
  source?: string;
  domain?: string;
  title?: string;
  lawName?: string;
  article?: string;
  caseType?: string;
  jurisdiction?: string;
  docType?: string;
  language?: string;
  [key: string]: unknown;
}

export interface RetrievalOptions {
  filter?: Partial<KnowledgeMetadata>;
  k?: number;
  vectorK?: number;
  keywordK?: number;
  rerankK?: number;
}

export interface RetrievedDocument {
  content: string;
  metadata: KnowledgeMetadata;
  score?: number;
}

export type KnowledgeDocument = Document<KnowledgeMetadata>;
