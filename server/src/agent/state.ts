import type { KnowledgeMetadata, RetrievedDocument } from "../rag/types.js";

export type LegalIntent = "knowledge_search" | "small_talk";

export interface LegalEntities {
  lawName?: string;
  article?: string;
  caseType?: string;
  jurisdiction?: string;
  docType?: string;
  domain?: string;
  language?: string;
  [key: string]: unknown;
}

export interface LegalState {
  query: string;
  intent?: LegalIntent;
  entities: LegalEntities;
  filter: Partial<KnowledgeMetadata>;
  documents: RetrievedDocument[];
  answer?: string;
  steps: string[];
}

export interface LegalAgentOptions {
  filter?: Partial<KnowledgeMetadata>;
  k?: number;
}

export interface LegalAgentResult {
  answer: string;
  intent: LegalIntent;
  entities: LegalEntities;
  filter: Partial<KnowledgeMetadata>;
  sources: RetrievedDocument[];
  steps: string[];
}
