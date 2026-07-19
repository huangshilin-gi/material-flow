import dotenv from "dotenv";
import { z } from "zod";

dotenv.config({
  path: process.env.NODE_ENV === "production" ? ".env.production" : ".env",
});

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PORT: z.coerce.number().int().positive().default(3000),
  DEEPSEEK_API_KEY: z.string().min(1),
  DEEPSEEK_BASE_URL: z.string().url().default("https://api.deepseek.com"),
  DEEPSEEK_CHAT_MODEL: z.string().default("deepseek-chat"),
  QWEN_API_KEY: z.string().min(1),
  QWEN_BASE_URL: z
    .string()
    .url()
    .default("https://dashscope.aliyuncs.com/compatible-mode/v1"),
  QWEN_EMBEDDING_MODEL: z.string().default("text-embedding-v4"),
  QWEN_EMBEDDING_DIMENSIONS: z.coerce.number().int().positive().default(1024),
  COHERE_API_KEY: z.string().optional(),
  COHERE_RERANK_MODEL: z.string().default("rerank-multilingual-v3.0"),
  PGHOST: z.string().default("localhost"),
  PGPORT: z.coerce.number().int().positive().default(5432),
  PGUSER: z.string().default("agent"),
  PGPASSWORD: z.string().default("secret"),
  PGDATABASE: z.string().default("rag_knowledge_base"),
  PGVECTOR_TABLE: z.string().default("knowledge_chunks"),
  KNOWLEDGE_DOMAIN: z.string().default("跨境物流"),
});

export const env = envSchema.parse(process.env);
