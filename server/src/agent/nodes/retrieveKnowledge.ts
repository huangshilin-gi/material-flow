import { retrieveKnowledge as retrieveKnowledgeFromRag } from "../../rag/retriever.js";
import type { LegalAgentOptions, LegalState } from "../state.js";

export function createRetrieveKnowledgeNode(options: LegalAgentOptions = {}) {
  return async function retrieveKnowledge(
    state: LegalState,
  ): Promise<Partial<LegalState>> {
    const filter = { ...state.filter, ...options.filter };
    const documents = await retrieveKnowledgeFromRag(state.query, {
      filter,
      k: options.k ?? 5,
    });

    return {
      filter,
      documents,
      steps: [...state.steps, `retrieveKnowledge: ${documents.length} docs`],
    };
  };
}
