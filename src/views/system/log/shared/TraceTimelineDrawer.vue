<template>
  <ElDrawer
    :model-value="!!traceId"
    size="min(760px, 94vw)"
    append-to-body
    destroy-on-close
    :title="t('pages.system.logShared.traceTitle')"
    @update:model-value="!$event && (traceId = '')"
  >
    <div class="trace-row">
      <code>{{ traceId }}</code>
      <ElButton data-gate-action="query" size="small" @click="copyId">{{
        t('common.copy')
      }}</ElButton>
    </div>
    <ElSkeleton v-if="status === 'loading'" animated :rows="6" />
    <ElAlert
      v-else-if="status === 'error'"
      type="error"
      :closable="false"
      :title="t('common.session.loadFailed')"
    >
      <ElButton data-gate-action="query" @click="load">{{ t('common.session.retry') }}</ElButton>
    </ElAlert>
    <template v-else-if="data">
      <p v-if="data.allowedSources" class="trace-access">
        {{
          availableSources.length
            ? t('pages.system.logShared.traceSources', {
                sources: availableSources.map(sourceName).join(' · ')
              })
            : t('pages.system.logShared.traceNoAccess')
        }}
      </p>
      <div v-if="availableSources.length" class="trace-row">
        <ElButton
          v-for="key in sources"
          :key="key"
          data-gate-action="query"
          round
          size="small"
          :type="source === key ? 'primary' : 'default'"
          :aria-pressed="source === key"
          @click="source = key"
        >
          {{
            key === 'all'
              ? t('pages.system.logShared.traceTotal', { total: data.total })
              : sourceName(key) + ' ' + (data.counts[key] ?? 0)
          }}
        </ElButton>
      </div>
      <ElAlert
        v-if="data.truncated"
        :title="t('pages.system.logShared.traceTruncated')"
        type="warning"
        show-icon
        :closable="false"
      />
      <ArtEmptyState
        v-if="!events.length && availableSources.length"
        scene="empty-data"
        size="compact"
        :description="
          visibleEvents.length
            ? t('pages.system.logShared.traceFiltered')
            : t('pages.system.logShared.traceEmpty')
        "
      />
      <ElTimeline v-else-if="events.length" class="trace-events">
        <ElTimelineItem
          v-for="event in events"
          :key="event.source + ':' + event.id"
          :timestamp="event.timestamp"
          placement="top"
          :type="event.source === 'error' ? 'danger' : 'primary'"
        >
          <article>
            <div class="trace-row">
              <ElTag size="small" :type="event.source === 'error' ? 'danger' : 'primary'">{{
                sourceName(event.source)
              }}</ElTag>
              <ElTag v-if="event.status != null" size="small" :type="statusType(event)">{{
                event.status
              }}</ElTag>
              <span v-if="event.durationMs != null" class="tabular-nums"
                >{{ event.durationMs }} ms</span
              >
              <span>{{ event.operator }}</span>
            </div>
            <strong>{{ event.title }}</strong>
            <code v-if="event.method || event.path">{{ event.method }} {{ event.path }}</code>
            <p v-if="event.summary">{{ event.summary }}</p>
            <details>
              <summary>{{ t('pages.system.logShared.traceDetail') }}</summary>
              <LogPayloadViewer :value="event" />
            </details>
          </article>
        </ElTimelineItem>
      </ElTimeline>
    </template>
  </ElDrawer>
</template>

<script setup lang="ts">
  import { computed, onDeactivated, ref, watch } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { useClipboard } from '@vueuse/core'
  import { ElMessage } from 'element-plus'
  import {
    fetchLogTraceTimeline,
    type LogTraceEvent,
    type LogTraceSource,
    type LogTraceTimeline
  } from '@/api/system-manage'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { useAsyncSession } from '@/hooks/core/useAsyncSession'
  import LogPayloadViewer from './LogPayloadViewer.vue'

  const { t } = useI18n()
  const { copy } = useClipboard({ legacy: true })
  const traceId = defineModel<string>({ required: true })
  const { data, status, run, reset } = useAsyncSession<LogTraceTimeline>()
  const legacySources: LogTraceSource[] = ['api', 'error', 'oper', 'usual', 'audit']
  const availableSources = computed(() => data.value?.allowedSources ?? legacySources)
  type Filter = 'all' | LogTraceSource
  const sources = computed<Filter[]>(() => ['all', ...availableSources.value])
  const source = ref<Filter>('all')
  const sourceKeys = {
    api: 'traceApi',
    error: 'traceError',
    oper: 'traceOper',
    usual: 'traceUsual',
    audit: 'traceAudit'
  }
  const sourceName = (key: LogTraceSource) => t('pages.system.logShared.' + sourceKeys[key])
  const visibleEvents = computed(
    () => data.value?.events.filter((item) => availableSources.value.includes(item.source)) ?? []
  )
  const events = computed(() =>
    source.value === 'all'
      ? visibleEvents.value
      : visibleEvents.value.filter((item) => item.source === source.value)
  )
  const statusType = (event: LogTraceEvent) => {
    const code = Number(event.status)
    if (event.source === 'error' || code >= 400) return 'danger'
    if (code >= 200 && code < 300) return 'success'
    return 'info'
  }
  async function copyId() {
    try {
      await copy(traceId.value)
      ElMessage.success(t('common.copied'))
    } catch {
      ElMessage.warning(t('common.copyFailed'))
    }
  }
  function load() {
    const id = traceId.value
    if (!id) return reset()
    void run(id, () => fetchLogTraceTimeline(id))
  }
  watch(
    traceId,
    () => {
      source.value = 'all'
      load()
    },
    { immediate: true, flush: 'sync' }
  )
  onDeactivated(() => {
    traceId.value = ''
  })
</script>

<style scoped>
  .trace-access {
    margin: 0 0 12px;
    color: var(--el-text-color-regular);
    overflow-wrap: anywhere;
  }

  .trace-row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin-bottom: 12px;
    overflow-wrap: anywhere;
  }

  .trace-row .el-button {
    margin-left: 0;
  }

  .trace-events {
    padding: 16px 0 0 4px;
  }

  article {
    padding: 12px;
    color: var(--el-text-color-regular);
    overflow-wrap: anywhere;
    background: var(--el-fill-color-blank);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: var(--el-border-radius-base);
  }

  strong {
    color: var(--el-text-color-primary);
  }

  code {
    display: block;
  }

  p,
  summary,
  article code {
    margin-top: 8px;
  }

  p {
    white-space: pre-wrap;
  }

  summary {
    color: var(--el-color-primary);
    cursor: pointer;
  }
</style>
