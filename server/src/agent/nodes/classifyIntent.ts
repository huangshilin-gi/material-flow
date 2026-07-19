import { intentClassifierSystemPrompt } from "../prompts/index.js";
import { intentSchema } from "../schemas/intent.js";
import type { LegalState } from "../state.js";
import { createChatModel } from "../utils/model.js";

const legalKeywords = [
  "法律",
  "法规",
  "法条",
  "条款",
  "合同",
  "劳动",
  "婚姻",
  "继承",
  "侵权",
  "赔偿",
  "诉讼",
  "仲裁",
  "证据",
  "法院",
  "案例",
  "判决",
  "民法典",
  "劳动合同法",
  "消费者权益",
  "流程",
  "规则",
  "FAQ",
];

export async function classifyIntent(state: LegalState): Promise<Partial<LegalState>> {
  if (legalKeywords.some((keyword) => state.query.toLowerCase().includes(keyword.toLowerCase()))) {
    return {
      intent: "knowledge_search",
      steps: [...state.steps, "classifyIntent: keyword -> knowledge_search"],
    };
  }

  try {
    const model = createChatModel(0).withStructuredOutput(intentSchema);

    const result = await model.invoke([
      ["system", intentClassifierSystemPrompt],
      ["human", state.query],
    ]);

    return {
      intent: result.intent,
      steps: [...state.steps, `classifyIntent: llm -> ${result.intent}`],
    };
  } catch {
    return {
      intent: "knowledge_search",
      steps: [...state.steps, "classifyIntent: fallback -> knowledge_search"],
    };
  }
}
