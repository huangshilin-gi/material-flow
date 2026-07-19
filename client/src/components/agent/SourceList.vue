<script setup lang="ts">
import type { Source } from '../../types'

defineProps<{
  sources: Source[]
}>()

function sourceName(source: Source) {
  return String(source.metadata.source ?? '未知')
}
</script>

<template>
  <section v-if="sources.length" class="mt-5 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
    <h3 class="text-sm font-semibold text-white">引用来源</h3>
    <div class="mt-3 space-y-2">
      <details
        v-for="(source, index) in sources"
        :key="`${sourceName(source)}-${index}`"
        class="rounded-xl border border-white/10 bg-slate-950/50 p-3"
      >
        <summary class="cursor-pointer text-xs text-cyan-100 wrap-break-word">来源 {{ index + 1 }}：{{ sourceName(source) }}</summary>
        <p class="mt-2 text-xs leading-5 text-slate-400">{{ source.content.slice(0, 320) }}</p>
      </details>
    </div>
  </section>
</template>
