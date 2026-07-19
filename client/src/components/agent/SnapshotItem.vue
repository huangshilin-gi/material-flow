<script setup lang="ts">
import type { Snapshot, StepStatus } from '../../types'

defineProps<{
  index: number
  snapshot: Snapshot
}>()

const statusLabel: Record<StepStatus, string> = {
  running: '执行中',
  completed: '已完成',
  warning: '需注意',
  error: '失败',
}

const statusClass: Record<StepStatus, string> = {
  running: 'border-cyan-300/50 bg-cyan-300/10 text-cyan-100',
  completed: 'border-emerald-300/40 bg-emerald-300/10 text-emerald-100',
  warning: 'border-amber-300/40 bg-amber-300/10 text-amber-100',
  error: 'border-rose-300/40 bg-rose-300/10 text-rose-100',
}
</script>

<template>
  <li class="relative rounded-2xl border p-4 wrap-break-word" :class="statusClass[snapshot.status]">
    <div class="flex items-start justify-between gap-3">
      <div>
        <p class="text-xs font-semibold uppercase tracking-[0.25em] opacity-70">步骤 {{ index + 1 }}</p>
        <h3 class="mt-1 text-sm font-semibold text-white">{{ snapshot.node }} · {{ snapshot.step }}</h3>
      </div>
      <span class="rounded-full border border-white/10 px-2 py-1 text-[11px]">
        {{ statusLabel[snapshot.status] }}
      </span>
    </div>

    <p v-if="snapshot.tool" class="mt-2 text-xs text-slate-300">
      工具：<span class="font-mono text-cyan-200">{{ snapshot.tool }}</span>
    </p>
    <p v-if="snapshot.result" class="mt-2 text-xs leading-5 text-slate-300">{{ snapshot.result }}</p>

    <div v-if="snapshot.records?.length" class="mt-3 space-y-2">
      <details
        v-for="record in snapshot.records"
        :key="`${record.title}-${record.content}`"
        class="rounded-xl border border-white/10 bg-slate-950/40 p-3"
      >
        <summary class="cursor-pointer text-xs font-medium text-cyan-100">{{ record.title }}</summary>
        <p class="mt-2 text-xs leading-5 text-slate-400">{{ record.content }}</p>
      </details>
    </div>
  </li>
</template>
