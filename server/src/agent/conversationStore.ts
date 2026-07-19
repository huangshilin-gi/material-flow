import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { KnowledgeMetadata } from "../rag/types.js";

const MAX_HISTORY_MESSAGES = 10;
const MAX_SOURCE_SNAPSHOTS = 3;
const MAX_SOURCE_CONTENT_LENGTH = 800;

export type ConversationMessage = {
  role: "user" | "assistant";
  content: string;
  createdAt: string;
};

export type SourceSnapshot = {
  content: string;
  metadata: KnowledgeMetadata;
};

export type ConversationRecord = {
  sessionId: string;
  messages: ConversationMessage[];
  lastSources: SourceSnapshot[];
  updatedAt: string;
};

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const storageDir = path.resolve(currentDir, "../../data/conversations");

export async function loadConversation(sessionId: string): Promise<ConversationRecord> {
  const safeSessionId = sanitizeSessionId(sessionId);

  try {
    const content = await readFile(getConversationPath(safeSessionId), "utf8");
    const parsed = JSON.parse(content) as Partial<ConversationRecord>;
    return normalizeConversation(safeSessionId, parsed);
  } catch (error) {
    if (isFileNotFound(error)) return createEmptyConversation(safeSessionId);
    throw error;
  }
}

export async function clearConversation(sessionId: string): Promise<void> {
  const safeSessionId = sanitizeSessionId(sessionId);
  await rm(getConversationPath(safeSessionId), { force: true });
}

export async function appendConversationTurn(
  sessionId: string,
  turn: { user: string; assistant: string; sources: SourceSnapshot[] },
): Promise<ConversationRecord> {
  const conversation = await loadConversation(sessionId);
  const now = new Date().toISOString();
  const userMessage: ConversationMessage = { role: "user", content: turn.user, createdAt: now };
  const assistantMessage: ConversationMessage = { role: "assistant", content: turn.assistant, createdAt: now };
  const messages: ConversationMessage[] = [
    ...conversation.messages,
    userMessage,
    assistantMessage,
  ].slice(-MAX_HISTORY_MESSAGES);

  const next: ConversationRecord = {
    sessionId: conversation.sessionId,
    messages,
    lastSources: normalizeSources(turn.sources).slice(0, MAX_SOURCE_SNAPSHOTS),
    updatedAt: now,
  };

  await saveConversation(next);
  return next;
}

export function formatConversationForPrompt(conversation: ConversationRecord): string {
  if (!conversation.messages.length) return "无历史对话。";

  return conversation.messages
    .map((message) => `${message.role === "user" ? "用户" : "助手"}：${message.content}`)
    .join("\n");
}

export function formatSourcesForPrompt(conversation: ConversationRecord): string {
  if (!conversation.lastSources.length) return "无上一轮知识片段。";

  return conversation.lastSources
    .map((source, index) => {
      const title = source.metadata.title ?? source.metadata.source ?? "未知来源";
      return `[${index + 1}] ${title}\n${source.content}`;
    })
    .join("\n\n---\n\n");
}

function normalizeConversation(sessionId: string, record: Partial<ConversationRecord>): ConversationRecord {
  return {
    sessionId,
    messages: Array.isArray(record.messages) ? record.messages.filter(isConversationMessage).slice(-MAX_HISTORY_MESSAGES) : [],
    lastSources: normalizeSources(Array.isArray(record.lastSources) ? record.lastSources : []),
    updatedAt: typeof record.updatedAt === "string" ? record.updatedAt : new Date().toISOString(),
  };
}

function normalizeSources(sources: SourceSnapshot[]): SourceSnapshot[] {
  return sources
    .filter((source) => source && typeof source.content === "string" && source.metadata)
    .map((source) => ({
      content: source.content.slice(0, MAX_SOURCE_CONTENT_LENGTH),
      metadata: source.metadata,
    }));
}

function isConversationMessage(message: unknown): message is ConversationMessage {
  if (!message || typeof message !== "object") return false;
  const candidate = message as Partial<ConversationMessage>;
  return (candidate.role === "user" || candidate.role === "assistant") && typeof candidate.content === "string";
}

async function saveConversation(conversation: ConversationRecord): Promise<void> {
  await mkdir(storageDir, { recursive: true });
  await writeFile(getConversationPath(conversation.sessionId), `${JSON.stringify(conversation, null, 2)}\n`, "utf8");
}

function createEmptyConversation(sessionId: string): ConversationRecord {
  return {
    sessionId,
    messages: [],
    lastSources: [],
    updatedAt: new Date().toISOString(),
  };
}

function getConversationPath(sessionId: string): string {
  return path.join(storageDir, `${sessionId}.json`);
}

function sanitizeSessionId(sessionId: string): string {
  return sessionId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80) || "default";
}

function isFileNotFound(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && (error as { code?: string }).code === "ENOENT";
}
