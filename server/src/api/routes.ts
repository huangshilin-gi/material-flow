import { Router } from "express";
import { clearConversation } from "../agent/conversationStore.js";
import { runLegalAgent } from "../agent/graph.js";
import { ingestDocuments } from "../scripts/ingest.js";
import { askKnowledgeBase, retrieveKnowledge } from "../rag/retriever.js";
import { streamAgentAnswer } from "./agentStream.js";
import {
  agentAskSchema,
  agentStreamSchema,
  askSchema,
  clearConversationSchema,
  ingestSchema,
  retrieveSchema,
} from "./schemas.js";

export const apiRouter = Router();

apiRouter.get("/health", (_req, res) => {
  res.json({ ok: true });
});

apiRouter.post("/knowledge/ingest", async (req, res, next) => {
  try {
    const input = ingestSchema.parse(req.body);
    const result = await ingestDocuments(input.directory, {
      reset: input.reset,
    });
    res.json(result);
  } catch (error) {
    next(error);
  }
});

apiRouter.post("/knowledge/retrieve", async (req, res, next) => {
  try {
    const input = retrieveSchema.parse(req.body);
    const documents = await retrieveKnowledge(input.query, {
      filter: input.filter,
      k: input.k,
    });
    res.json({ documents });
  } catch (error) {
    next(error);
  }
});

apiRouter.post("/knowledge/ask", async (req, res, next) => {
  try {
    const input = askSchema.parse(req.body);
    const result = await askKnowledgeBase(input.query, {
      filter: input.filter,
      k: input.k,
    });
    res.json(result);
  } catch (error) {
    next(error);
  }
});

apiRouter.post("/agent/ask", async (req, res, next) => {
  try {
    const input = agentAskSchema.parse(req.body);
    const result = await runLegalAgent(input.query, {
      filter: input.filter,
      k: input.k,
    });
    res.json(result);
  } catch (error) {
    next(error);
  }
});

apiRouter.post("/agent/stream", async (req, res, next) => {
  try {
    const input = agentStreamSchema.parse(req.body);
    await streamAgentAnswer(input, res);
  } catch (error) {
    next(error);
  }
});

apiRouter.post("/agent/conversation/clear", async (req, res, next) => {
  try {
    const input = clearConversationSchema.parse(req.body);
    await clearConversation(input.sessionId);
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});
