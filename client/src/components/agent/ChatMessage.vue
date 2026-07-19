<script setup lang="ts">
import type { Message } from '../../types'

defineProps<{
  message: Message
  isStreaming?: boolean
}>()
</script>

<template>
  <article class="flex" :class="message.role === 'user' ? 'justify-end' : 'justify-start'">
    <div
      class="max-w-[92%] rounded-3xl px-4 py-3 text-left text-sm leading-7 sm:max-w-[78%]"
      :class="message.role === 'user'
        ? 'bg-cyan-300 text-slate-950'
        : 'border border-white/10 bg-white/[0.06] text-slate-100'"
    >
      <div
        class="mb-1 text-xs font-semibold"
        :class="message.role === 'user' ? 'text-slate-700' : 'text-cyan-200'"
      >
        {{ message.role === 'user' ? '你' : '智能体' }}
      </div>
      <div class="whitespace-pre-wrap">
        {{ message.content || (isStreaming && message.role === 'assistant' ? '正在生成...' : '') }}
      </div>
    </div>
  </article>
</template>
