import type { Response } from "express";
import {
  appendConversationTurn,
  formatConversationForPrompt,
  formatSourcesForPrompt,
  loadConversation,
  type ConversationRecord,
} from "../agent/conversationStore.js";
import { createChatModel } from "../agent/utils/model.js";
import { env } from "../config/env.js";
import { extractMetadataFilter } from "../rag/metadataExtractor.js";
import { hybridSearch } from "../rag/hybridRetriever.js";
import { formatSearchResults, searchWeb } from "../agent/tools/searchTool.js";
import {
  createStreamKnowledgeAnswerSystemPrompt,
  emptyKnowledgeDecisionSystemPrompt,
  modelSelfAnswerSystemPrompt,
  knowledgeReuseDecisionSystemPrompt,
  queryRewriteSystemPrompt,
  routingDecisionSystemPrompt,
  searchAnswerSystemPrompt,
  streamFallbackAnswerText,
} from "../prompts/p_api.js";
import { rerankDocuments } from "../rag/reranker.js";
import type { KnowledgeDocument, KnowledgeMetadata, RetrievalOptions } from "../rag/types.js";

export type AgentStreamInput = {
  query: string;
  sessionId?: string;
  filter?: Partial<KnowledgeMetadata>;
  k?: number;
};

type StreamStepStatus = "running" | "completed" | "warning" | "error";

type StreamEvent =
  | {
      type: "snapshot";
      id: string;
      node: string;
      step: string;
      tool?: string;
      status: StreamStepStatus;
      result?: string;
      records?: Array<{ title: string; content: string; metadata: KnowledgeMetadata }>;
    }
  | { type: "token"; content: string }
  | { type: "done"; sources: Array<{ content: string; metadata: KnowledgeMetadata }> }
  | { type: "error"; message: string };

const model = createChatModel(0.2);

type RoutingDecision =
  | { action: "knowledge"; reason: string }
  | { action: "web"; reason: string; searchQuery: string };

type EmptyKnowledgeDecision =
  | { action: "answer"; reason: string }
  | { action: "search"; reason: string; searchQuery: string };

type KnowledgeReuseDecision =
  | { action: "reuse"; reason: string }
  | { action: "retrieve"; reason: string }
  | { action: "supplement"; reason: string };

export async function streamAgentAnswer(input: AgentStreamInput, res: Response): Promise<void> {
  prepareSseResponse(res);

  try {
    sendEvent(res, {
      type: "snapshot",
      id: "start",
      node: "任务编排",
      step: "接收用户问题",
      status: "completed",
      result: input.query,
    });

    const sessionId = input.sessionId ?? "default";
    const conversation = await loadConversation(sessionId);
    sendEvent(res, {
      type: "snapshot",
      id: "conversation-history",
      node: "对话记忆",
      step: "读取历史记录",
      status: "completed",
      result: conversation.messages.length
        ? `已读取最近 ${conversation.messages.length} 条历史消息`
        : "当前会话暂无历史消息",
    });

    const standaloneQuery = await rewriteQueryWithHistory(input.query, conversation, res);
    const routeDecision = await decideRouting(standaloneQuery, res);
    let answer = "";
    let sourcePayload: Array<{ content: string; metadata: KnowledgeMetadata }> = [];

    if (routeDecision.action === "knowledge") {
      const reuseDecision = await decideKnowledgeReuse(input.query, standaloneQuery, conversation, res);
      const cachedDocs = reuseDecision.action === "reuse" ? getCachedSources(conversation) : [];

      if (cachedDocs.length) {
        sendEvent(res, {
          type: "snapshot",
          id: "cached-sources",
          node: "对话记忆",
          step: "复用上一轮知识片段",
          status: "completed",
          result: `模型判断可复用上一轮 ${cachedDocs.length} 条知识片段，不重新检索知识库：${reuseDecision.reason}`,
          records: cachedDocs.map(toRecord),
        });
        sendEvent(res, {
          type: "snapshot",
          id: "llm-thinking",
          node: "大模型生成",
          step: "大模型思考",
          tool: env.DEEPSEEK_CHAT_MODEL,
          status: "running",
          result: "正在基于上一轮知识片段和当前追问生成回答",
        });
        answer = await streamLlmAnswer(standaloneQuery, cachedDocs, res);
        sourcePayload = cachedDocs.map((doc) => ({ content: doc.pageContent, metadata: doc.metadata }));
      } else {
        sendEvent(res, {
          type: "snapshot",
          id: "metadata-filter",
          node: "知识库检索",
          step: "抽取元数据过滤条件",
          tool: "metadataExtractor",
          status: "running",
        });
        const extractedFilter = await extractMetadataFilter(standaloneQuery);
        const filter = { ...extractedFilter, ...input.filter };
      sendEvent(res, {
        type: "snapshot",
        id: "metadata-filter",
        node: "知识库检索",
        step: "抽取元数据过滤条件",
        tool: "metadataExtractor",
        status: "completed",
        result: formatFilter(filter),
      });

      sendEvent(res, {
        type: "snapshot",
        id: "hybrid-search",
        node: "知识库检索",
        step: "从知识库混合检索",
        tool: "hybridSearch",
        status: "running",
        result: "正在同时执行向量检索与关键词检索",
      });

      const candidates = await searchWithFilterFallback(standaloneQuery, filter, {
        vectorK: input.k ?? 20,
        keywordK: 0,
      });

      if (!candidates.length) {
        sendEvent(res, {
          type: "snapshot",
          id: "hybrid-search",
          node: "知识库检索",
          step: "从知识库混合检索",
          tool: "hybridSearch",
          status: "warning",
          result: "数据库未返回知识库候选记录，结束知识库分支并改为模型直接回答",
        });
      } else {
        sendEvent(res, {
          type: "snapshot",
          id: "hybrid-search",
          node: "知识库检索",
          step: "从知识库混合检索",
          tool: "hybridSearch",
          status: "completed",
          result: `数据库返回 ${candidates.length} 条候选记录，准备重排筛选`,
        });
      }

      sendEvent(res, {
        type: "snapshot",
        id: "merge-rerank",
        node: "知识整理",
        step: "记录合并与排序",
        tool: "reranker",
        status: candidates.length ? "running" : "warning",
        result: candidates.length ? "正在重排候选记录" : "无候选记录可重排",
      });
      const docs = candidates.length
        ? await rerankDocuments(standaloneQuery, candidates, input.k ?? 5)
        : [];
      sendEvent(res, {
        type: "snapshot",
        id: "merge-rerank",
        node: "知识整理",
        step: "记录合并与排序",
        tool: "reranker",
        status: docs.length ? "completed" : "warning",
        result: docs.length ? `得到 ${docs.length} 条高相关记录` : "未得到可引用记录",
        records: docs.map(toRecord),
      });

      if (docs.length) {
        sendEvent(res, {
          type: "snapshot",
          id: "llm-thinking",
          node: "大模型生成",
          step: "大模型思考",
          tool: env.DEEPSEEK_CHAT_MODEL,
          status: "running",
          result: "正在基于知识库检索结果生成回答",
        });
        answer = await streamLlmAnswer(standaloneQuery, docs, res);
        sourcePayload = docs.map((doc) => ({ content: doc.pageContent, metadata: doc.metadata }));
      } else {
        const decision = await decideAfterEmptyKnowledge(standaloneQuery, res);
        if (decision.action === "answer") {
          sendEvent(res, {
            type: "snapshot",
            id: "llm-thinking",
            node: "大模型生成",
            step: "大模型思考",
            tool: env.DEEPSEEK_CHAT_MODEL,
            status: "running",
            result: "模型判断该问题可以不依赖外部搜索，正在直接回答",
          });
          answer = await streamModelSelfAnswer(standaloneQuery, decision.reason, res);
        } else {
          const searchResults = await runWebSearchFallback(decision.searchQuery, res);
          if (searchResults.length) {
            sendEvent(res, {
              type: "snapshot",
              id: "llm-thinking",
              node: "大模型生成",
              step: "大模型思考",
              tool: env.DEEPSEEK_CHAT_MODEL,
              status: "running",
              result: "正在基于外部搜索资料生成回答",
            });
            answer = await streamSearchAnswer(standaloneQuery, searchResults, res);
            sourcePayload = searchResults.map((result) => ({
              content: result.snippet,
              metadata: {
                source: result.link,
                title: result.title,
                docType: "web_search",
              },
            }));
          } else {
            answer = await streamFallbackAnswer(res);
          }
        }
      }
      }

    } else {
      const searchResults = await runWebSearchFallback(routeDecision.searchQuery, res);
      if (searchResults.length) {
        sendEvent(res, {
          type: "snapshot",
          id: "llm-thinking",
          node: "大模型生成",
          step: "大模型思考",
          tool: env.DEEPSEEK_CHAT_MODEL,
          status: "running",
          result: "正在基于外部搜索资料生成回答",
        });
        answer = await streamSearchAnswer(standaloneQuery, searchResults, res);
        sourcePayload = searchResults.map((result) => ({
          content: result.snippet,
          metadata: {
            source: result.link,
            title: result.title,
            docType: "web_search",
          },
        }));
      } else {
        answer = await streamFallbackAnswer(res);
      }
    }

    await appendConversationTurn(sessionId, {
      user: input.query,
      assistant: answer,
      sources: sourcePayload,
    });
    sendEvent(res, {
      type: "snapshot",
      id: "conversation-save",
      node: "对话记忆",
      step: "持久化历史记录",
      status: "completed",
      result: "已保存本轮问答和引用片段，供后续追问使用",
    });
    sendEvent(res, {
      type: "snapshot",
      id: "final-answer",
      node: "完成",
      step: "得出结果",
      status: "completed",
      result: answer,
    });
    sendEvent(res, {
      type: "done",
      sources: sourcePayload,
    });
  } catch (error) {
    const message = formatError(error);
    console.error("Agent stream failed:", message, error);
    sendEvent(res, {
      type: "error",
      message,
    });
  } finally {
    res.end();
  }
}

async function rewriteQueryWithHistory(query: string, conversation: ConversationRecord, res: Response): Promise<string> {
  if (!conversation.messages.length) return query;

  sendEvent(res, {
    type: "snapshot",
    id: "query-rewrite",
    node: "对话记忆",
    step: "结合历史补全追问",
    tool: env.DEEPSEEK_CHAT_MODEL,
    status: "running",
    result: "正在判断当前问题是否需要结合历史改写",
  });

  const response = await model.invoke([
    ["system", queryRewriteSystemPrompt],
    [
      "human",
      `历史对话：\n${formatConversationForPrompt(conversation)}\n\n上一轮知识片段：\n${formatSourcesForPrompt(conversation)}\n\n当前问题：${query}`,
    ],
  ]);

  const content = Array.isArray(response.content) ? response.content.map(String).join("") : String(response.content);
  const rewritten = parseRewriteDecision(content, query);

  sendEvent(res, {
    type: "snapshot",
    id: "query-rewrite",
    node: "对话记忆",
    step: "结合历史补全追问",
    tool: env.DEEPSEEK_CHAT_MODEL,
    status: "completed",
    result: rewritten === query ? "当前问题无需改写" : `已改写为：${rewritten}`,
  });

  return rewritten;
}

async function streamLlmAnswer(query: string, docs: KnowledgeDocument[], res: Response): Promise<string> {
  const context = docs
    .map((doc, index) => {
      const source = doc.metadata.source ? `来源：${doc.metadata.source}` : "来源：未知";
      return `[${index + 1}] ${source}\n${doc.pageContent}`;
    })
    .join("\n\n---\n\n");

  const stream = await model.stream([
    ["system", createStreamKnowledgeAnswerSystemPrompt(env.KNOWLEDGE_DOMAIN)],
    ["human", `用户问题：${query}\n\n知识片段：\n${context}`],
  ]);

  let answer = "";
  for await (const chunk of stream) {
    const content = Array.isArray(chunk.content) ? chunk.content.map(String).join("") : String(chunk.content ?? "");
    if (!content) continue;
    answer += content;
    sendEvent(res, { type: "token", content });
  }

  return answer;
}

async function decideRouting(query: string, res: Response): Promise<RoutingDecision> {
  sendEvent(res, {
    type: "snapshot",
    id: "routing-decision",
    node: "大模型决策",
    step: "判断是否为知识库相关问题",
    tool: env.DEEPSEEK_CHAT_MODEL,
    status: "running",
    result: "正在判断是否进入知识库检索或外部搜索分支",
  });

  const response = await model.invoke([
    ["system", routingDecisionSystemPrompt],
    ["human", `用户问题：${query}`],
  ]);

  const decision = parseRoutingDecision(Array.isArray(response.content) ? response.content.map(String).join("") : String(response.content));

  sendEvent(res, {
    type: "snapshot",
    id: "routing-decision",
    node: "大模型决策",
    step: "判断是否为知识库相关问题",
    tool: env.DEEPSEEK_CHAT_MODEL,
    status: "completed",
    result: decision.action === "knowledge" ? `进入知识库检索：${decision.reason}` : `进入外部搜索：${decision.reason}`,
  });

  return decision;
}

async function decideAfterEmptyKnowledge(query: string, res: Response): Promise<EmptyKnowledgeDecision> {
  sendEvent(res, {
    type: "snapshot",
    id: "llm-decision",
    node: "大模型决策",
    step: "判断是否需要调用搜索工具",
    tool: env.DEEPSEEK_CHAT_MODEL,
    status: "running",
    result: "知识库返回空结果，正在判断是否能直接回答或需要搜索",
  });

  const response = await model.invoke([
    ["system", emptyKnowledgeDecisionSystemPrompt],
    ["human", `用户问题：${query}`],
  ]);

  const decision = parseDecision(Array.isArray(response.content) ? response.content.map(String).join("") : String(response.content));

  sendEvent(res, {
    type: "snapshot",
    id: "llm-decision",
    node: "大模型决策",
    step: "判断是否需要调用搜索工具",
    tool: env.DEEPSEEK_CHAT_MODEL,
    status: "completed",
    result: decision.action === "search"
      ? `模型判断需要搜索：${decision.reason}；搜索词：${decision.searchQuery}`
      : `模型判断可直接回答：${decision.reason}`,
  });

  return decision;
}

async function streamModelSelfAnswer(query: string, reason: string, res: Response): Promise<string> {
  const stream = await model.stream([
    ["system", modelSelfAnswerSystemPrompt],
    ["human", `用户问题：${query}\n\n直接回答的判断原因：${reason}`],
  ]);

  let answer = "";
  for await (const chunk of stream) {
    const content = Array.isArray(chunk.content) ? chunk.content.map(String).join("") : String(chunk.content ?? "");
    if (!content) continue;
    answer += content;
    sendEvent(res, { type: "token", content });
  }

  return answer;
}

async function streamSearchAnswer(
  query: string,
  searchResults: Awaited<ReturnType<typeof searchWeb>>,
  res: Response,
): Promise<string> {
  const stream = await model.stream([
    ["system", searchAnswerSystemPrompt],
    ["human", `用户问题：${query}\n\n外部搜索资料：\n${formatSearchResults(searchResults)}`],
  ]);

  let answer = "";
  for await (const chunk of stream) {
    const content = Array.isArray(chunk.content) ? chunk.content.map(String).join("") : String(chunk.content ?? "");
    if (!content) continue;
    answer += content;
    sendEvent(res, { type: "token", content });
  }

  return answer;
}

async function runWebSearchFallback(query: string, res: Response): Promise<Awaited<ReturnType<typeof searchWeb>>> {
  sendEvent(res, {
    type: "snapshot",
    id: "web-search",
    node: "外部搜索",
    step: "进行网络搜索",
    tool: "serp_search",
    status: "running",
    result: "正在搜索互联网公开资料",
  });

  const searchResults = await searchWeb(query, 5);

  sendEvent(res, {
    type: "snapshot",
    id: "web-search",
    node: "外部搜索",
    step: "进行网络搜索",
    tool: "serp_search",
    status: searchResults.length ? "completed" : "warning",
    result: searchResults.length ? `搜索到 ${searchResults.length} 篇外部资料` : "未搜索到可用外部资料",
    records: searchResults.map((result) => ({
      title: result.title,
      content: result.snippet || result.link || "无摘要",
      metadata: {
        source: result.link,
        title: result.title,
        docType: "web_search",
      },
    })),
  });

  return searchResults;
}

async function streamFallbackAnswer(res: Response): Promise<string> {
  const answer = streamFallbackAnswerText;
  for (const char of answer) {
    sendEvent(res, { type: "token", content: char });
    await new Promise((resolve) => setTimeout(resolve, 12));
  }
  return answer;
}

async function searchWithFilterFallback(
  query: string,
  filter: RetrievalOptions["filter"],
  options: { vectorK: number; keywordK: number },
) {
  const candidates = await hybridSearch(query, filter, options);
  if (candidates.length || !hasActiveFilter(filter)) return candidates;
  return hybridSearch(query, undefined, options);
}

function hasActiveFilter(filter: RetrievalOptions["filter"]): boolean {
  return Object.values(filter ?? {}).some((value) => value !== undefined && value !== null && value !== "");
}

async function decideKnowledgeReuse(
  originalQuery: string,
  standaloneQuery: string,
  conversation: ConversationRecord,
  res: Response,
): Promise<KnowledgeReuseDecision> {
  if (!conversation.lastSources.length) {
    return { action: "retrieve", reason: "当前会话没有可复用的上一轮知识片段。" };
  }

  sendEvent(res, {
    type: "snapshot",
    id: "knowledge-reuse-decision",
    node: "大模型决策",
    step: "判断是否复用上一轮知识片段",
    tool: env.DEEPSEEK_CHAT_MODEL,
    status: "running",
    result: "正在根据历史对话和上一轮知识片段判断是否需要重新检索",
  });

  const response = await model.invoke([
    ["system", knowledgeReuseDecisionSystemPrompt],
    [
      "human",
      `历史对话：\n${formatConversationForPrompt(conversation)}\n\n上一轮知识片段：\n${formatSourcesForPrompt(conversation)}\n\n当前原始问题：${originalQuery}\n\n当前独立问题：${standaloneQuery}`,
    ],
  ]);

  const decision = parseKnowledgeReuseDecision(
    Array.isArray(response.content) ? response.content.map(String).join("") : String(response.content),
  );

  sendEvent(res, {
    type: "snapshot",
    id: "knowledge-reuse-decision",
    node: "大模型决策",
    step: "判断是否复用上一轮知识片段",
    tool: env.DEEPSEEK_CHAT_MODEL,
    status: "completed",
    result: formatKnowledgeReuseDecision(decision),
  });

  return decision;
}

function getCachedSources(conversation: ConversationRecord): KnowledgeDocument[] {
  return conversation.lastSources.map((source) => ({
    pageContent: source.content,
    metadata: source.metadata,
  }));
}

function parseKnowledgeReuseDecision(content: string): KnowledgeReuseDecision {
  const fallback: KnowledgeReuseDecision = {
    action: "retrieve",
    reason: "模型决策结果无法解析，为避免遗漏新知识，默认重新检索知识库。",
  };

  try {
    const jsonText = content.match(/\{[\s\S]*\}/)?.[0] ?? content;
    const parsed = JSON.parse(jsonText) as Partial<KnowledgeReuseDecision>;
    const reason = typeof parsed.reason === "string" && parsed.reason.trim()
      ? parsed.reason.trim()
      : "模型未提供具体原因。";

    if (parsed.action === "reuse" || parsed.action === "retrieve" || parsed.action === "supplement") {
      return { action: parsed.action, reason };
    }
  } catch {
    return fallback;
  }

  return fallback;
}

function formatKnowledgeReuseDecision(decision: KnowledgeReuseDecision): string {
  if (decision.action === "reuse") return `复用上一轮知识片段：${decision.reason}`;
  if (decision.action === "supplement") return `补充检索知识库：${decision.reason}`;
  return `重新检索知识库：${decision.reason}`;
}

function parseRewriteDecision(content: string, fallback: string): string {
  try {
    const jsonText = content.match(/\{[\s\S]*\}/)?.[0] ?? content;
    const parsed = JSON.parse(jsonText) as { query?: unknown };
    if (typeof parsed.query === "string" && parsed.query.trim()) return parsed.query.trim();
  } catch {
    return fallback;
  }

  return fallback;
}

function parseRoutingDecision(content: string): RoutingDecision {
  const fallback: RoutingDecision = {
    action: "web",
    reason: "模型路由结果无法解析，为避免误入知识库检索，默认走外部搜索。",
    searchQuery: content.trim().slice(0, 120) || "用户问题",
  };

  try {
    const jsonText = content.match(/\{[\s\S]*\}/)?.[0] ?? content;
    const parsed = JSON.parse(jsonText) as Partial<RoutingDecision> & { searchQuery?: unknown };

    if (parsed.action === "knowledge") {
      return {
        action: "knowledge",
        reason: typeof parsed.reason === "string" && parsed.reason.trim() ? parsed.reason : "模型判断适合先查知识库。",
      };
    }

    if (parsed.action === "web") {
      return {
        action: "web",
        reason: typeof parsed.reason === "string" && parsed.reason.trim() ? parsed.reason : "模型判断应走外部搜索。",
        searchQuery: typeof parsed.searchQuery === "string" && parsed.searchQuery.trim() ? parsed.searchQuery : fallback.searchQuery,
      };
    }
  } catch {
    return fallback;
  }

  return fallback;
}

function parseDecision(content: string): EmptyKnowledgeDecision {
  const fallback: EmptyKnowledgeDecision = {
    action: "search",
    reason: "模型决策结果无法解析，为避免无依据回答，改为调用搜索工具。",
    searchQuery: content.trim().slice(0, 120) || "用户问题",
  };

  try {
    const jsonText = content.match(/\{[\s\S]*\}/)?.[0] ?? content;
    const parsed = JSON.parse(jsonText) as Partial<EmptyKnowledgeDecision> & { searchQuery?: unknown };

    if (parsed.action === "answer") {
      return {
        action: "answer",
        reason: typeof parsed.reason === "string" && parsed.reason.trim() ? parsed.reason : "模型判断可基于通用稳定知识回答。",
      };
    }

    if (parsed.action === "search") {
      return {
        action: "search",
        reason: typeof parsed.reason === "string" && parsed.reason.trim() ? parsed.reason : "模型判断需要外部资料。",
        searchQuery: typeof parsed.searchQuery === "string" && parsed.searchQuery.trim() ? parsed.searchQuery : fallback.searchQuery,
      };
    }
  } catch {
    return fallback;
  }

  return fallback;
}

function prepareSseResponse(res: Response): void {
  res.status(200);
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();
}

function sendEvent(res: Response, event: StreamEvent): void {
  res.write(`data: ${JSON.stringify(event)}\n\n`);
}

function toRecord(doc: KnowledgeDocument) {
  return {
    title: String(doc.metadata.title ?? doc.metadata.source ?? "知识片段"),
    content: doc.pageContent.slice(0, 220),
    metadata: doc.metadata,
  };
}

function formatFilter(filter: Partial<KnowledgeMetadata>): string {
  const activeEntries = Object.entries(filter).filter(([, value]) => value !== undefined && value !== null && value !== "");
  return activeEntries.length ? JSON.stringify(Object.fromEntries(activeEntries)) : "未识别到过滤条件";
}

function formatError(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string" && error) return error;

  try {
    const serialized = JSON.stringify(error);
    if (serialized && serialized !== "{}") return serialized;
  } catch {
    // ignore serialization errors
  }

  return "服务端流式响应异常，请查看服务端日志获取详细原因。";
}
