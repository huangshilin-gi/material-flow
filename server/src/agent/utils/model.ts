import { ChatOpenAI } from "@langchain/openai";
import { env } from "../../config/env.js";

export function createChatModel(temperature = 0): ChatOpenAI {
  return new ChatOpenAI({
    apiKey: env.DEEPSEEK_API_KEY,
    configuration: {
      baseURL: env.DEEPSEEK_BASE_URL,
    },
    model: env.DEEPSEEK_CHAT_MODEL,
    temperature,
  });
}
