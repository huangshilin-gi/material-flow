import { createChatModel } from "../agent/utils/model.js";
import { env } from "../config/env.js";
import {
  createRagAnswerSystemPrompt,
  noRagDocumentsAnswer,
} from "../prompts/p_rag.js";
import type { KnowledgeDocument } from "./types.js";

const model = createChatModel(0.2);

export async function generateAnswer(
  query: string,
  docs: KnowledgeDocument[],
): Promise<string> {
  if (!docs.length) {
    return noRagDocumentsAnswer;
  }

  const context = docs
    .map((doc, index) => {
      const source = doc.metadata.source
        ? `来源：${doc.metadata.source}`
        : "来源：未知";
      return `[${index + 1}] ${source}\n${doc.pageContent}`;
    })
    .join("\n\n---\n\n");

  const response = await model.invoke([
    ["system", createRagAnswerSystemPrompt(env.KNOWLEDGE_DOMAIN)],
    ["human", `用户问题：${query}\n\n知识片段：\n${context}`],
  ]);

  return Array.isArray(response.content)
    ? response.content.map(String).join("\n")
    : String(response.content);
}
