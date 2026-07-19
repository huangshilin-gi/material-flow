<script setup lang="ts">
import { nextTick, useTemplateRef, watch } from 'vue'
import type { Message } from '../../types'
import ChatInput from './ChatInput.vue'
import ChatMessage from './ChatMessage.vue'

const props = defineProps<{
  messages: Message[]
  isStreaming: boolean
}>()

const emit = defineEmits<{
  submit: [query: string]
  stop: []
}>()

const messagesRef = useTemplateRef<HTMLDivElement>('messagesRef')

async function scrollToLatest() {
  await nextTick()
  requestAnimationFrame(() => {
    if (!messagesRef.value) return
    messagesRef.value.scrollTo({
      top: messagesRef.value.scrollHeight,
      behavior: 'smooth',
    })
  })
}

watch(
  () => [
    props.messages.length,
    props.messages.at(-1)?.id,
    props.messages.at(-1)?.content,
  ],
  scrollToLatest,
  { flush: 'post' },
)
</script>

<template>
  <section class="flex h-full min-h-0 flex-col overflow-hidden rounded-3xl border border-white/10 bg-slate-900/80 shadow-2xl shadow-black/30">
    <div class="shrink-0 border-b border-white/10 px-4 py-3 sm:px-5">
      <p class="text-sm font-medium text-white">对话</p>
      <p class="mt-0.5 text-xs text-slate-400">支持 PC 双栏，H5 自动堆叠。</p>
    </div>

    <div ref="messagesRef" class="scrollbar-soft min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5 sm:py-5">
      <ChatMessage
        v-for="message in messages"
        :key="message.id"
        :message="message"
        :is-streaming="isStreaming"
      />
    </div>

    <ChatInput :is-streaming="isStreaming" @submit="emit('submit', $event)" @stop="emit('stop')" />
  </section>
</template>
