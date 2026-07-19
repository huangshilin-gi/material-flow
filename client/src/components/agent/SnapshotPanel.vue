<script setup lang="ts">
import type { Snapshot, Source } from '../../types'
import SnapshotItem from './SnapshotItem.vue'
import SourceList from './SourceList.vue'

defineProps<{
  activeStep?: Snapshot
  snapshots: Snapshot[]
  sources: Source[]
}>()
</script>

<template>
  <aside class="flex h-full max-h-full min-h-0 flex-col overflow-hidden rounded-3xl border border-white/10 bg-slate-900/80 shadow-2xl shadow-black/30">
    <div class="shrink-0 border-b border-white/10 px-4 py-3 sm:px-5">
      <p class="text-sm font-medium text-white">执行快照</p>
      <p class="mt-0.5 text-xs text-slate-400">
        当前节点：{{ activeStep ? `${activeStep.node} / ${activeStep.step}` : '等待任务' }}
      </p>
    </div>

    <div class="scrollbar-soft h-0 min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-5">
      <ol v-if="snapshots.length" class="space-y-3">
        <SnapshotItem
          v-for="(snapshot, index) in snapshots"
          :key="snapshot.id"
          :snapshot="snapshot"
          :index="index"
        />
      </ol>
      <div v-else class="rounded-2xl border border-dashed border-white/10 p-6 text-center text-sm text-slate-500">
        发送问题后，这里会按顺序显示：知识库混合检索 → 记录合并 → 记录排序 → 大模型思考 → 得出结果。
      </div>

      <SourceList :sources="sources" />
    </div>
  </aside>
</template>
