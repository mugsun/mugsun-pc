<template>
  <section class="workbench">
    <ElInput
      v-model="query"
      type="textarea"
      :rows="3"
      :disabled="loading"
      :placeholder="t('aiKbDetail.hitPlaceholder')"
      :aria-label="t('aiKbDetail.hitPlaceholder')"
      @keydown.ctrl.enter.prevent="submit"
      @keydown.meta.enter.prevent="submit"
    />
    <div class="parameters">
      <div>
        <label
          >TopK <strong>{{ topK }}</strong></label
        >
        <ElSlider
          v-model="topK"
          :min="1"
          :max="20"
          :step="1"
          aria-label="TopK"
          :disabled="loading"
        />
      </div>
      <div>
        <label
          >{{ t('aiKbDetail.minScore') }} <strong>{{ minScore.toFixed(2) }}</strong></label
        >
        <ElSlider
          v-model="minScore"
          :min="0"
          :max="1"
          :step="0.05"
          :aria-label="t('aiKbDetail.minScore')"
          :disabled="loading"
        />
      </div>
      <div class="actions">
        <ElButton data-gate-action="query" :disabled="loading" @click="emit('reset')">
          {{ t('c5AiRagOps.recall.reset') }}
        </ElButton>
        <ElButton data-gate-action="query" type="primary" :loading="loading" @click="emit('run')">
          {{ t('aiKbDetail.tabHit') }}
        </ElButton>
      </div>
    </div>
    <small>{{ t('c5AiRagOps.recall.shortcut') }}</small>
    <template v-if="activeQuery">
      <div class="metrics tabular-nums" aria-live="polite">
        <div v-for="item in metrics" :key="item.label">
          <small>{{ item.label }}</small>
          <strong>{{ item.value }}</strong>
        </div>
      </div>
      <div class="evaluated">{{ t('c5AiRagOps.recall.evaluated', { query: activeQuery }) }}</div>
      <ElEmpty
        v-if="!ranked.items.length"
        :description="t('aiKbDetail.hitEmpty')"
        :image-size="72"
      />
      <ol v-else>
        <li v-for="(hit, index) in ranked.items" :key="index">
          <div class="meta">
            <strong>#{{ index + 1 }}</strong>
            <ElTag :type="hitSourceTag(hit.source).type" size="small">{{
              hitSourceTag(hit.source).label
            }}</ElTag>
            <span>{{
              hit.fileName ||
              hit.assetName ||
              hit.metadata?.fileName ||
              hit.metadata?.title ||
              hit.assetId ||
              t('aiKbDetail.unknown')
            }}</span>
            <small v-if="hit.seq != null || hit.segmentId != null">
              {{ t('c5AiRagOps.recall.segment', { id: hit.seq ?? hit.segmentId }) }}
            </small>
            <div class="similarity tabular-nums">
              <ElProgress
                :percentage="scoreToPercent(hit.score)"
                :show-text="false"
                :color="colors[scoreSeverity(hit.score)]"
                :stroke-width="8"
              />
              <strong>{{ hit.score.toFixed(3) }}</strong>
            </div>
          </div>
          <p
            ><template v-for="(part, n) in fragments[index]" :key="n"
              ><mark v-if="part.matched">{{ part.text }}</mark
              ><span v-else>{{ part.text }}</span></template
            ></p
          >
        </li>
      </ol>
    </template>
  </section>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { useI18n } from 'vue-i18n'
  import {
    filterAndRankHits,
    scoreSeverity,
    scoreToPercent,
    splitHighlightSegments,
    type KbRecallHit
  } from '../composables/useKbRecall'

  const { t } = useI18n()
  const props = defineProps<{
    hits: KbRecallHit[]
    activeQuery: string
    elapsedMs: number
    loading: boolean
  }>()
  const query = defineModel<string>('query', { required: true })
  const topK = defineModel<number>('topK', { required: true })
  const minScore = defineModel<number>('minScore', { required: true })
  const emit = defineEmits<{ run: []; reset: [] }>()
  const colors = {
    high: 'var(--el-color-success)',
    medium: 'var(--el-color-warning)',
    low: 'var(--el-color-danger)'
  }
  const ranked = computed(() => filterAndRankHits(props.hits, minScore.value, topK.value))
  const fragments = computed(() =>
    ranked.value.items.map((hit) => splitHighlightSegments(hit.content || '', props.activeQuery))
  )
  const metrics = computed(() => [
    { label: t('c5AiRagOps.recall.raw'), value: ranked.value.totalRaw },
    { label: t('c5AiRagOps.recall.matched'), value: ranked.value.matchedCount },
    { label: t('c5AiRagOps.recall.filtered'), value: ranked.value.filteredOutCount },
    {
      label: t('c5AiRagOps.recall.average'),
      value: ranked.value.matchedCount ? ranked.value.avgScore.toFixed(3) : '—'
    },
    {
      label: t('c5AiRagOps.recall.maximum'),
      value: ranked.value.matchedCount ? ranked.value.maxScore.toFixed(3) : '—'
    },
    { label: t('c5AiRagOps.elapsed'), value: props.elapsedMs + ' ms' }
  ])

  function submit(event: Event) {
    if (event instanceof KeyboardEvent && !props.loading && !event.isComposing && !event.repeat)
      emit('run')
  }

  const hitSourceTag = (
    source?: string
  ): { type: 'primary' | 'success' | 'info'; label: string } => {
    const raw = String(source || '').trim()
    const s = raw.toLowerCase()
    if (!s) return { type: 'info', label: t('aiKbDetail.unknown') }
    if (s === 'hybrid' || (s.includes('vector') && s.includes('keyword'))) {
      return { type: 'primary', label: t('aiKbList.modeHybrid') }
    }
    if (s.includes('vector')) return { type: 'success', label: t('aiKbList.modeVector') }
    if (s.includes('keyword')) return { type: 'info', label: t('aiKbList.modeKeyword') }
    return { type: 'info', label: raw }
  }
</script>

<style scoped>
  .workbench {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    overflow-wrap: anywhere;
  }

  .parameters {
    display: grid;
    grid-template-columns: 1fr 1fr auto;
    gap: 24px;
    align-items: center;
    padding: 6px 10px 0;
  }

  label {
    display: flex;
    justify-content: space-between;
  }

  .actions,
  .meta,
  .similarity {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
  }

  .actions :deep(.el-button) {
    margin: 0;
  }

  small {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .metrics {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 8px;
  }

  .metrics div {
    padding: 10px;
    background: var(--el-fill-color-light);
    border-radius: 6px;
  }

  .metrics strong {
    display: block;
    margin-top: 4px;
    font-size: 18px;
  }

  ol {
    display: grid;
    gap: 10px;
    padding: 0;
    margin: 0;
    list-style: none;
  }

  li {
    min-width: 0;
    padding: 14px;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 8px;
  }

  .similarity {
    margin-left: auto;
  }

  .similarity :deep(.el-progress) {
    width: 112px;
  }

  p {
    margin: 10px 0 0;
    line-height: 1.7;
    white-space: pre-wrap;
  }

  mark {
    color: var(--el-text-color-primary);
    background: var(--el-color-warning-light-7);
    border-radius: 2px;
  }

  @media (width <= 800px) {
    .parameters {
      grid-template-columns: minmax(0, 1fr);
      gap: 8px;
    }

    .metrics {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>
