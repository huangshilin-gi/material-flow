import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import {
  classifyIntent,
  createRetrieveKnowledgeNode,
  extractEntities,
  summarize,
} from "./nodes/index.js";
import type {
  LegalAgentOptions,
  LegalAgentResult,
  LegalEntities,
  LegalIntent,
  LegalState,
} from "./state.js";
import type { KnowledgeMetadata, RetrievedDocument } from "../rag/types.js";

const LegalStateAnnotation = Annotation.Root({
  query: Annotation<string>(),
  intent: Annotation<LegalIntent | undefined>(),
  entities: Annotation<LegalEntities>({
    reducer: (_current, update) => update,
    default: () => ({}),
  }),
  filter: Annotation<Partial<KnowledgeMetadata>>({
    reducer: (_current, update) => update,
    default: () => ({}),
  }),
  documents: Annotation<RetrievedDocument[]>({
    reducer: (_current, update) => update,
    default: () => [],
  }),
  answer: Annotation<string | undefined>(),
  steps: Annotation<string[]>({
    reducer: (current, update) => update ?? current,
    default: () => [],
  }),
});

function routeAfterIntent(state: LegalState): "extractEntities" | "summarize" {
  return state.intent === "small_talk" ? "summarize" : "extractEntities";
}

export function createLegalAgent(options: LegalAgentOptions = {}) {
  const retrieveKnowledge = createRetrieveKnowledgeNode(options);

  return new StateGraph(LegalStateAnnotation)
    .addNode("classifyIntent", classifyIntent)
    .addNode("extractEntities", extractEntities)
    .addNode("retrieveKnowledge", retrieveKnowledge)
    .addNode("summarize", summarize)
    .addEdge(START, "classifyIntent")
    .addConditionalEdges("classifyIntent", routeAfterIntent)
    .addEdge("extractEntities", "retrieveKnowledge")
    .addEdge("retrieveKnowledge", "summarize")
    .addEdge("summarize", END)
    .compile();
}

export async function runLegalAgent(
  query: string,
  options: LegalAgentOptions = {},
): Promise<LegalAgentResult> {
  const agent = createLegalAgent(options);
  const initialState: LegalState = {
    query,
    entities: {},
    filter: options.filter ?? {},
    documents: [],
    steps: [],
  };

  const result = await agent.invoke(initialState);

  return {
    answer: result.answer ?? "我暂时无法生成回答。",
    intent: result.intent ?? "knowledge_search",
    entities: result.entities,
    filter: result.filter,
    sources: result.documents,
    steps: result.steps,
  };
}
