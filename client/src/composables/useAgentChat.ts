import { computed, nextTick, shallowRef, watch } from "vue";
import type { Message, Snapshot, Source, StreamEvent } from "../types";

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://localhost:3000/api";
const SESSION_STORAGE_KEY = "material-flow-agent-session-id";
const MESSAGES_STORAGE_KEY = "material-flow-agent-messages";
const MAX_PERSISTED_MESSAGES = 6;

function createWelcomeMessage(): Message {
  return {
    id: crypto.randomUUID(),
    role: "assistant",
    content:
      "你好，我是 Material Flow 知识库智能体。你可以询问安全生产、消费者权益、劳动关系等已导入知识库的问题。",
  };
}

export function useAgentChat() {
  const sessionId = shallowRef(getOrCreateSessionId());
  const messages = shallowRef<Message[]>(loadPersistedMessages());
  const snapshots = shallowRef<Snapshot[]>([]);
  const sources = shallowRef<Source[]>([]);
  const isStreaming = shallowRef(false);
  const errorMessage = shallowRef("");
  const abortController = shallowRef<AbortController | null>(null);

  const activeStep = computed(() =>
    snapshots.value.find((item) => item.status === "running"),
  );

  watch(messages, (nextMessages) => persistMessages(nextMessages), {
    deep: true,
  });

  async function sendMessage(query: string) {
    const normalizedQuery = query.trim();
    if (!normalizedQuery || isStreaming.value) return;

    const assistantMessage: Message = {
      id: crypto.randomUUID(),
      role: "assistant",
      content: "",
    };

    messages.value = [
      ...messages.value,
      { id: crypto.randomUUID(), role: "user", content: normalizedQuery },
      assistantMessage,
    ];
    snapshots.value = [];
    sources.value = [];
    errorMessage.value = "";
    isStreaming.value = true;
    abortController.value = new AbortController();

    try {
      const response = await fetch(`${API_BASE_URL}/agent/stream`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: normalizedQuery,
          sessionId: sessionId.value,
          k: 5,
        }),
        signal: abortController.value.signal,
      });

      if (!response.ok || !response.body)
        throw new Error(`请求失败：${response.status}`);
      await readSseStream(response.body, assistantMessage.id);
    } catch (error) {
      if ((error as Error).name !== "AbortError") {
        const message = (error as Error).message;
        errorMessage.value = message;
        appendAssistantToken(
          assistantMessage.id,
          `\n\n连接服务端失败：${message}`,
        );
        upsertSnapshot({
          id: "client-error",
          node: "前端请求",
          step: "连接服务端",
          status: "error",
          result: message,
        });
      }
    } finally {
      isStreaming.value = false;
      abortController.value = null;
      await nextTick();
    }
  }

  function stopStreaming() {
    abortController.value?.abort();
    isStreaming.value = false;
  }

  async function clearCache() {
    stopStreaming();
    const previousSessionId = sessionId.value;
    localStorage.removeItem(MESSAGES_STORAGE_KEY);
    localStorage.removeItem(SESSION_STORAGE_KEY);
    messages.value = [createWelcomeMessage()];
    snapshots.value = [];
    sources.value = [];
    errorMessage.value = "";
    sessionId.value = getOrCreateSessionId();

    try {
      await fetch(`${API_BASE_URL}/agent/conversation/clear`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: previousSessionId }),
      });
    } catch {
      errorMessage.value = "本地缓存已清除，服务端会话清理请求未完成。";
    }
  }

  async function readSseStream(
    body: ReadableStream<Uint8Array>,
    assistantMessageId: string,
  ) {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const chunks = buffer.split("\n\n");
      buffer = chunks.pop() ?? "";

      for (const chunk of chunks) {
        const line = chunk
          .split("\n")
          .find((item) => item.startsWith("data: "));
        if (!line) continue;
        handleStreamEvent(
          JSON.parse(line.slice(6)) as StreamEvent,
          assistantMessageId,
        );
      }
    }
  }

  function handleStreamEvent(event: StreamEvent, assistantMessageId: string) {
    if (event.type === "snapshot") {
      const { type: _type, ...snapshot } = event;
      upsertSnapshot(snapshot);
      return;
    }

    if (event.type === "token") {
      appendAssistantToken(assistantMessageId, event.content);
      return;
    }

    if (event.type === "done") {
      sources.value = event.sources;
      return;
    }

    appendAssistantToken(assistantMessageId, `\n\n${event.message}`);
    upsertSnapshot({
      id: "server-error",
      node: "服务端",
      step: "流式处理",
      status: "error",
      result: event.message,
    });
  }

  function upsertSnapshot(snapshot: Snapshot) {
    const index = snapshots.value.findIndex((item) => item.id === snapshot.id);
    snapshots.value =
      index >= 0
        ? snapshots.value.map((item, itemIndex) =>
            itemIndex === index ? snapshot : item,
          )
        : [...snapshots.value, snapshot];
  }

  function appendAssistantToken(messageId: string, token: string) {
    messages.value = messages.value.map((message) =>
      message.id === messageId
        ? { ...message, content: message.content + token }
        : message,
    );
  }

  return {
    activeStep,
    errorMessage,
    isStreaming,
    messages,
    snapshots,
    sources,
    clearCache,
    sendMessage,
    stopStreaming,
  };
}

function getOrCreateSessionId() {
  const existing = localStorage.getItem(SESSION_STORAGE_KEY);
  if (existing) return existing;

  const sessionId = crypto.randomUUID();
  localStorage.setItem(SESSION_STORAGE_KEY, sessionId);
  return sessionId;
}

function loadPersistedMessages(): Message[] {
  try {
    const parsed = JSON.parse(
      localStorage.getItem(MESSAGES_STORAGE_KEY) ?? "[]",
    ) as unknown;
    if (!Array.isArray(parsed)) return [createWelcomeMessage()];

    const messages = parsed.filter(isMessage).slice(-MAX_PERSISTED_MESSAGES);
    return messages.length ? messages : [createWelcomeMessage()];
  } catch {
    return [createWelcomeMessage()];
  }
}

function persistMessages(messages: Message[]) {
  localStorage.setItem(
    MESSAGES_STORAGE_KEY,
    JSON.stringify(messages.slice(-MAX_PERSISTED_MESSAGES)),
  );
}

function isMessage(message: unknown): message is Message {
  if (!message || typeof message !== "object") return false;

  const candidate = message as Partial<Message>;
  return (
    typeof candidate.id === "string" &&
    (candidate.role === "user" || candidate.role === "assistant") &&
    typeof candidate.content === "string"
  );
}
