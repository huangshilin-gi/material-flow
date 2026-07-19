import {
  externalSearchAnswerSystemPrompt,
  knowledgeAnswerSystemPrompt,
  noKnowledgeOrSearchResultsAnswer,
  smallTalkAnswer,
} from "../prompts/index.js";
import type { LegalState } from "../state.js";
import { formatSearchResults, searchWeb } from "../tools/searchTool.js";
import { createChatModel } from "../utils/model.js";

function formatSources(state: LegalState): string {
  return state.documents
    .map((doc, index) => {
      const source = typeof doc.metadata.source === "string" ? doc.metadata.source : "unknown";
      const title = typeof doc.metadata.title === "string" ? doc.metadata.title : source;
      return `[${index + 1}] ${title}\n来源: ${source}\n内容: ${doc.content}`;
    })
    .join("\n\n");
}

export async function summarize(state: LegalState): Promise<Partial<LegalState>> {
  if (state.intent === "small_talk") {
    return {
      answer: smallTalkAnswer,
      steps: [...state.steps, "summarize: small_talk"],
    };
  }

  const model = createChatModel(0.2);

  if (state.documents.length === 0) {
    const searchResults = await searchWeb(state.query, 5);

    if (searchResults.length === 0) {
      return {
        answer: noKnowledgeOrSearchResultsAnswer,
        steps: [...state.steps, "summarize: no_docs", "serp_search: no_results"],
      };
    }

    const response = await model.invoke([
      ["system", externalSearchAnswerSystemPrompt],
      [
        "human",
        `用户问题：${state.query}\n\n外部搜索资料：\n${formatSearchResults(searchResults)}`,
      ],
    ]);

    return {
      answer: String(response.content),
      steps: [...state.steps, "summarize: no_docs", "serp_search: llm"],
    };
  }

  const response = await model.invoke([
    ["system", knowledgeAnswerSystemPrompt],
    [
      "human",
      `用户问题：${state.query}\n\n抽取实体：${JSON.stringify(state.entities)}\n\n知识库片段：\n${formatSources(state)}`,
    ],
  ]);

  return {
    answer: String(response.content),
    steps: [...state.steps, "summarize: llm"],
  };
}
