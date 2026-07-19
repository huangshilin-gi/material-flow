<script setup lang="ts">
import { useAgentChat } from '../../composables/useAgentChat'
import ChatPanel from './ChatPanel.vue'
import SnapshotPanel from './SnapshotPanel.vue'

const {
  activeStep,
  isStreaming,
  messages,
  snapshots,
  sources,
  clearCache,
  sendMessage,
  stopStreaming,
} = useAgentChat()
</script>

<template>
  <main class="h-svh overflow-hidden bg-slate-950 text-slate-100">
    <section class="mx-auto flex h-svh w-full max-w-7xl flex-col overflow-hidden px-2 py-2 sm:px-5 lg:px-8 lg:py-6">
      <header class="mb-2 flex shrink-0 items-center justify-between gap-2 rounded-2xl border border-white/10 bg-white/6 px-3 py-2 shadow-2xl shadow-sky-950/30 backdrop-blur sm:mb-3 sm:rounded-3xl sm:px-4 sm:py-4 md:flex-row md:items-center md:justify-between">
        <div class="min-w-0">
          <p class="hidden text-xs font-semibold uppercase tracking-[0.35em] text-cyan-300 sm:block">RAG Agent Console</p>
          <h1 class="truncate text-base font-semibold tracking-tight text-white sm:mt-2 sm:text-3xl">Material Flow 智能体对话框</h1>
          <p class="mt-1 hidden text-sm text-slate-400 sm:block">Vue 3 组件化前端通过 SSE 对接后端 RAG 服务，实时展示知识库检索、工具调用和生成进度。</p>
        </div>
        <div class="flex shrink-0 items-center gap-2">
          <button
            type="button"
            class="hidden rounded-full border border-white/10 bg-white/5 px-3 py-2 text-sm text-slate-200 transition hover:border-rose-300/40 hover:bg-rose-400/10 hover:text-rose-100 disabled:cursor-not-allowed disabled:opacity-60 sm:inline-flex"
            :disabled="isStreaming"
            @click="clearCache"
          >
            清除缓存
          </button>
          <div class="flex items-center gap-2 rounded-full border border-cyan-400/20 bg-cyan-400/10 px-2.5 py-1.5 text-xs text-cyan-100 sm:px-3 sm:py-2 sm:text-sm">
            <span class="h-2 w-2 rounded-full" :class="isStreaming ? 'animate-pulse bg-emerald-300' : 'bg-slate-500'" />
            {{ isStreaming ? '执行中' : '就绪' }}
          </div>
        </div>
      </header>

      <div class="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)_6.5rem] gap-2 overflow-hidden sm:grid-rows-[minmax(0,1fr)_minmax(9rem,34svh)] sm:gap-3 lg:grid-cols-[minmax(0,1.35fr)_minmax(360px,0.65fr)] lg:grid-rows-1">
        <ChatPanel
          :messages="messages"
          :is-streaming="isStreaming"
          @submit="sendMessage"
          @stop="stopStreaming"
        />
        <SnapshotPanel :active-step="activeStep" :snapshots="snapshots" :sources="sources" />
      </div>
    </section>
  </main>
</template>
