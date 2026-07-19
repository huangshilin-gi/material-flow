import { z } from "zod";

export const askSchema = z.object({
  query: z.string().min(1),
  filter: z.record(z.string(), z.unknown()).optional(),
  k: z.number().int().positive().max(20).optional(),
});

export const agentAskSchema = z.object({
  query: z.string().min(1),
  sessionId: z.string().min(1).max(80).optional(),
  filter: z.record(z.string(), z.unknown()).optional(),
  k: z.number().int().positive().max(20).optional(),
});

export const agentStreamSchema = z.object({
  query: z.string().min(1),
  sessionId: z.string().min(1).max(80).optional(),
  filter: z.record(z.string(), z.unknown()).optional(),
  k: z.number().int().positive().max(20).optional(),
});

export const clearConversationSchema = z.object({
  sessionId: z.string().min(1).max(80),
});

export const retrieveSchema = z.object({
  query: z.string().min(1),
  filter: z.record(z.string(), z.unknown()).optional(),
  k: z.number().int().positive().max(50).optional(),
});

export const ingestSchema = z.object({
  directory: z.string().min(1).optional(),
  reset: z.boolean().optional().default(true),
});
