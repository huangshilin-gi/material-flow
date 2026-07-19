<script setup lang="ts">
import { shallowRef } from 'vue'

defineProps<{
  isStreaming: boolean
}>()

const emit = defineEmits<{
  submit: [query: string]
  stop: []
}>()

const query = shallowRef('')

function handleSubmit() {
  const value = query.value.trim()
  if (!value) return
  emit('submit', value)
  query.value = ''
}
</script>

<template>
  <form class="shrink-0 border-t border-white/10 bg-slate-950/80 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:p-4" @submit.prevent="handleSubmit">
    <div class="flex min-h-0 flex-col gap-2 rounded-2xl border border-white/10 bg-white/[0.04] p-2 focus-within:border-cyan-300/60 sm:flex-row sm:items-end">
      <textarea
        v-model="query"
        rows="2"
        placeholder="请输入你的问题，例如：消费者退款纠纷如何处理？"
        class="max-h-24 min-h-12 flex-1 resize-none rounded-xl border-0 bg-transparent px-3 py-2 text-sm leading-6 text-white outline-none placeholder:text-slate-500 sm:min-h-16"
        @keydown.enter.exact.prevent="handleSubmit"
      />
      <div class="grid grid-cols-1 gap-2 sm:flex sm:pb-1">
        <button
          v-if="isStreaming"
          type="button"
          class="min-h-11 rounded-xl border border-rose-300/30 bg-rose-400/10 px-4 py-2 text-sm font-medium text-rose-100 transition hover:bg-rose-400/20"
          @click="emit('stop')"
        >
          停止
        </button>
        <button
          type="submit"
          :disabled="isStreaming"
          class="min-h-11 rounded-xl bg-cyan-300 px-5 py-2 text-sm font-semibold text-slate-950 transition hover:bg-cyan-200 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
        >
          发送
        </button>
      </div>
    </div>
  </form>
</template>
