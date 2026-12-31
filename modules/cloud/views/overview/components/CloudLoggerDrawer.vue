<template>
  <ElDrawer
    v-model="drawerVisible"
    size="min(760px, 95vw)"
    destroy-on-close
    :title="drawerTitle"
    @opened="scrollToTail"
  >
    <div class="cloud-drawer-body">
      <ElAlert
        type="info"
        :closable="false"
        show-icon
        :title="$t('pages.cloud.overview.drawerHint')"
        class="mb-3"
      />

      <div class="cloud-drawer-toolbar">
        <ElInput
          v-model="loggerPrefix"
          clearable
          :aria-label="$t('pages.cloud.overview.prefixPlaceholder')"
          :placeholder="$t('pages.cloud.overview.prefixPlaceholder')"
          class="cloud-drawer-input"
          @keyup.enter="loadLoggers"
        >
          <template #prefix>
            <ArtSvgIcon icon="ri:search-line" />
          </template>
        </ElInput>
        <ElButton
          type="primary"
          data-gate-action="query"
          :loading="loggersLoading"
          @click="loadLoggers"
        >
          <ArtSvgIcon icon="ri:search-line" class="mr-1" />
          {{ $t('pages.cloud.overview.queryLoggers') }}
        </ElButton>
      </div>

      <div v-if="loggerMeta" class="cloud-drawer-meta">
        <ElSelect
          v-model="restoreMinutes"
          :aria-label="$t('reliability.restoreTime')"
          style="width: min(100%, 240px)"
        >
          <ElOption :value="0" :label="$t('reliability.manual')" />
          <ElOption
            v-for="n in [5, 15, 30]"
            :key="n"
            :value="n"
            :label="$t('reliability.restoreIn', { minutes: n })"
          />
        </ElSelect>
        <span>{{ $t('pages.cloud.overview.currentFilter') }}:</span>
        <ElTag size="small" type="info" effect="plain">{{ loggerMeta.filter }}</ElTag>
        <span class="cloud-drawer-count">{{ loggers.length }}</span>
      </div>

      <ElAlert
        v-if="loggerError"
        type="error"
        :closable="false"
        show-icon
        :title="loggerError"
        class="mb-3"
      />

      <section v-if="loggerMeta || tail.lines.length" class="cloud-log-view">
        <div class="cloud-log-controls">
          <strong>{{ t('c6CloudCi.logs.title') }}</strong>
          <ElButton
            size="small"
            data-gate-action="toggle"
            :aria-pressed="tail.paused"
            @click="tail = setTailPaused(tail, !tail.paused)"
          >
            <ArtSvgIcon
              :icon="tail.paused ? 'ri:play-circle-line' : 'ri:pushpin-2-line'"
              class="mr-1"
            />
            {{ t(tail.paused ? 'c6CloudCi.logs.resume' : 'c6CloudCi.logs.pause') }}
          </ElButton>
          <span v-if="tail.pending" role="status" class="cloud-log-pending">
            {{ t('c6CloudCi.logs.pending', { count: tail.pending }) }}
          </span>
        </div>
        <p class="cloud-log-hint">
          {{ t('c6CloudCi.logs.source', { count: LOG_BUFFER_LIMIT }) }}
        </p>
        <ElAlert
          v-if="snapshotFailed"
          type="warning"
          :closable="false"
          :title="t('c6CloudCi.logs.refreshFailed')"
        />
        <div class="cloud-log-controls" role="group" :aria-label="t('c6CloudCi.logs.level')">
          <ElButton
            v-for="level in LOG_LEVELS"
            :key="level"
            size="small"
            round
            data-gate-action="query"
            :aria-pressed="levelFilter === level"
            :type="level === 'ALL' ? 'primary' : levelTagType(level)"
            :plain="levelFilter !== level"
            @click="levelFilter = level"
          >
            {{ level }} · {{ levelCounts[level] }}
          </ElButton>
          <ElInput
            v-model="keyword"
            size="small"
            clearable
            :maxlength="128"
            class="cloud-log-keyword"
            :aria-label="t('c6CloudCi.logs.keyword')"
            :placeholder="t('c6CloudCi.logs.keyword')"
          >
            <template #prefix><ArtSvgIcon icon="ri:search-line" /></template>
          </ElInput>
        </div>
        <div
          v-if="visibleLines.length"
          ref="logViewport"
          class="cloud-log-viewport cloud-mono"
          data-track-mask
          role="region"
          :aria-label="t('c6CloudCi.logs.title')"
          tabindex="0"
        >
          <div v-for="line in highlightedLines" :key="line.number" class="cloud-log-line">
            <span aria-hidden="true" class="cloud-log-number">{{ line.number }}</span>
            <span class="cloud-log-text">
              <template v-for="(part, index) in line.segments" :key="index">
                <mark v-if="part.match">{{ part.text }}</mark>
                <template v-else>{{ part.text }}</template>
              </template>
            </span>
          </div>
        </div>
        <ArtEmptyState v-else size="compact" :title="t('c6CloudCi.logs.empty')" />
        <div class="cloud-log-controls">
          <ElCheckbox v-model="withNumbers" size="small">
            {{ t('c6CloudCi.logs.numbers') }}
          </ElCheckbox>
          <ElButton
            size="small"
            data-gate-action="export"
            :disabled="!visibleLines.length"
            @click="copyLogs"
          >
            <ArtSvgIcon icon="ri:file-copy-line" class="mr-1" />
            {{ t('c6CloudCi.logs.copy') }}
          </ElButton>
          <ElButton
            size="small"
            data-gate-action="export"
            :disabled="!visibleLines.length"
            @click="downloadLogs"
          >
            <ArtSvgIcon icon="ri:download-line" class="mr-1" />
            {{ t('c6CloudCi.logs.download') }}
          </ElButton>
        </div>
      </section>

      <ElSkeleton v-if="loggersLoading && loggers.length === 0" :rows="6" animated />

      <template v-else>
        <ElTable
          :data="pagedLoggers"
          row-key="name"
          stripe
          max-height="500"
          :empty-text="$t('pages.cloud.overview.loggerEmpty')"
        >
          <ElTableColumn
            prop="name"
            :label="$t('pages.cloud.overview.colLoggerName')"
            min-width="240"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <span class="cloud-mono">{{ row.name }}</span>
            </template>
          </ElTableColumn>
          <ElTableColumn
            :label="$t('pages.cloud.overview.colEffectiveLevel')"
            width="102"
            align="center"
          >
            <template #default="{ row }">
              <ElTag size="small" :type="levelTagType(row.effectiveLevel)" effect="light">
                {{ row.effectiveLevel || '—' }}
              </ElTag>
            </template>
          </ElTableColumn>
          <ElTableColumn
            :label="$t('pages.cloud.overview.colConfiguredLevel')"
            width="102"
            align="center"
          >
            <template #default="{ row }">
              <span class="cloud-mono text-xs">{{
                row.configuredLevel || $t('pages.cloud.overview.inheritDefault')
              }}</span>
            </template>
          </ElTableColumn>
          <ElTableColumn
            prop="operation"
            :label="$t('pages.cloud.overview.colTargetLevel')"
            width="210"
            align="center"
          >
            <template #default="{ row }">
              <div class="cloud-level-editor">
                <ElSelect v-model="draftLevels[row.name]" size="small" class="cloud-level-select">
                  <ElOption v-for="lvl in selectableLevels" :key="lvl" :label="lvl" :value="lvl" />
                  <ElOption
                    :label="$t('pages.cloud.overview.inheritDefault')"
                    :value="INHERIT_SENTINEL"
                  />
                </ElSelect>
                <ElButton
                  v-perm="'sys:cloud:logger'"
                  link
                  type="primary"
                  data-gate-action="edit"
                  :disabled="stale || !!applyingLogger || !changed(row as CloudLoggerItem)"
                  :loading="applyingLogger === row.name"
                  @click="applyLoggerLevel(row as CloudLoggerItem)"
                >
                  <ArtSvgIcon icon="ri:check-line" class="mr-1" />
                  {{ $t('pages.cloud.overview.apply') }}
                </ElButton>
              </div>
            </template>
          </ElTableColumn>
        </ElTable>
        <div v-if="loggers.length > loggerPageSize" class="cloud-drawer-pager">
          <ElPagination
            v-model:current-page="loggerPage"
            :page-size="loggerPageSize"
            :total="loggers.length"
            layout="total, prev, pager, next"
            :pager-count="5"
            small
            background
          />
        </div>
      </template>
    </div>
  </ElDrawer>
</template>

<script setup lang="ts">
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { computed, ref, shallowRef, watch } from 'vue'
  import { ElMessage } from 'element-plus'
  import { useI18n } from 'vue-i18n'
  import { fetchCloudInstanceLoggers, type CloudLoggerItem } from '@/api/cloud'
  import { copyText } from '@/utils/clipboard'
  import {
    LOG_BUFFER_LIMIT,
    LOG_LEVELS,
    appendLogLines,
    buildLogExport,
    buildLogFilename,
    countLogLevels,
    createLogTail,
    filterLogLines,
    loggerChanges,
    setTailPaused,
    splitLogSegments,
    type LogFilter
  } from '../composables/cloudLogUtils'
  import { useInstanceLoggers, INHERIT_SENTINEL } from '../useInstanceLoggers'

  const props = defineProps<{ stale: boolean; lastSuccess?: number }>()
  const DEFAULT_LEVELS = ['TRACE', 'DEBUG', 'INFO', 'WARN', 'ERROR', 'OFF']
  const { t, locale } = useI18n()
  // Drawer state
  const {
    drawerVisible,
    activeInstance,
    loggerPrefix,
    loggersLoading,
    loggerError,
    loggerMeta,
    loggers,
    loggerPage,
    draftLevels,
    applyingLogger,
    restoreMinutes,
    open,
    changed,
    loadLoggers,
    applyLoggerLevel
  } = useInstanceLoggers(() => props.stale)
  const loggerPageSize = 25

  const tail = shallowRef(createLogTail())
  const levelFilter = ref<LogFilter>('ALL')
  const keyword = ref('')
  const withNumbers = ref(false)
  const snapshotFailed = ref(false)
  const logViewport = ref<HTMLElement>()
  const keywordLines = computed(() => filterLogLines(tail.value.lines, 'ALL', keyword.value))
  const levelCounts = computed(() => countLogLevels(keywordLines.value))
  const visibleLines = computed(() => filterLogLines(keywordLines.value, levelFilter.value))
  const highlightedLines = computed(() =>
    visibleLines.value.map((line) => ({
      number: line.number,
      segments: splitLogSegments(line.text, keyword.value)
    }))
  )
  let previous: CloudLoggerItem[] = []

  watch(
    [activeInstance, drawerVisible, loggerPrefix],
    () => {
      previous = []
      tail.value = createLogTail()
      levelFilter.value = 'ALL'
      keyword.value = ''
      snapshotFailed.value = false
    },
    { flush: 'sync' }
  )

  function recordSnapshot(rows: CloudLoggerItem[]) {
    const entries = loggerChanges(
      rows,
      previous,
      new Date().toLocaleTimeString(locale.value),
      t('pages.cloud.overview.inheritDefault')
    )
    previous = rows
    tail.value = appendLogLines(tail.value, entries)
    snapshotFailed.value = false
  }

  // 编辑器自己的查询和调级回读直接复用。轮询旁路只更新查看区，不重置草稿、分页或恢复计划。
  watch(
    [loggerMeta, () => props.lastSuccess],
    async ([meta, updated], [oldMeta, last], onCleanup) => {
      if (!meta || !drawerVisible.value) return
      if (meta !== oldMeta) {
        recordSnapshot(meta.loggers || [])
        return
      }
      if (updated === last || props.stale || applyingLogger.value || document.hidden) return
      let cancelled = false
      onCleanup(() => {
        cancelled = true
      })
      const { serviceId, instanceId } = meta
      try {
        const result = await fetchCloudInstanceLoggers(serviceId, instanceId, loggerPrefix.value)
        if (cancelled || loggerMeta.value !== meta) return
        if (result.serviceId !== serviceId || result.instanceId !== instanceId) {
          snapshotFailed.value = true
          return
        }
        recordSnapshot(result.loggers || [])
      } catch {
        if (!cancelled && loggerMeta.value === meta) snapshotFailed.value = true
      }
    }
  )

  function scrollToTail() {
    const viewport = logViewport.value
    if (viewport && !tail.value.paused) viewport.scrollTop = viewport.scrollHeight
  }
  watch([visibleLines, () => tail.value.paused], scrollToTail, { flush: 'post' })

  async function copyLogs() {
    const copied = await copyText(buildLogExport(visibleLines.value, withNumbers.value))
    if (copied) ElMessage.success(t('c6CloudCi.logs.copied'))
    else ElMessage.error(t('c6CloudCi.logs.copyFailed'))
  }

  function downloadLogs() {
    const target = activeInstance.value
    if (!target || !visibleLines.value.length) return
    const text = buildLogExport(visibleLines.value, withNumbers.value)
    const link = document.createElement('a')
    let objectUrl: string | undefined
    try {
      objectUrl = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
      link.href = objectUrl
      link.download = buildLogFilename(target.serviceId, target.instanceId)
      document.body.appendChild(link)
      link.click()
    } catch {
      ElMessage.error(t('c6CloudCi.logs.downloadFailed'))
    } finally {
      link.remove()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }

  const pagedLoggers = computed<CloudLoggerItem[]>(() => {
    const start = (loggerPage.value - 1) * loggerPageSize
    return loggers.value.slice(start, start + loggerPageSize)
  })
  const selectableLevels = computed(() => {
    const avail = loggerMeta.value?.availableLevels?.filter((l) =>
      DEFAULT_LEVELS.includes(l.toUpperCase())
    )
    return avail && avail.length > 0 ? avail : DEFAULT_LEVELS
  })

  const drawerTitle = computed(() => {
    if (!activeInstance.value) return t('pages.cloud.overview.drawerTitle')
    return `${t('pages.cloud.overview.drawerTitle')} · ${activeInstance.value.serviceId} (${activeInstance.value.instanceId})`
  })
  function levelTagType(level: string | null): 'danger' | 'warning' | 'success' | 'info' {
    const u = (level || '').toUpperCase()
    if (u === 'ERROR' || u === 'OFF') return 'danger'
    if (u === 'WARN') return 'warning'
    if (u === 'INFO') return 'success'
    return 'info'
  }
  defineExpose({ open })
</script>

<style scoped lang="scss">
  @use '../styles/table';

  .cloud-drawer-body {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .cloud-drawer-toolbar {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  .cloud-drawer-input {
    flex: 1;
    min-width: 0;
  }

  .cloud-drawer-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    font-size: 12px;
    color: var(--art-gray-500);
  }

  .cloud-drawer-count {
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--art-gray-700);
  }

  .cloud-log-view {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    padding: 12px;
    border: 1px solid var(--art-card-border);
    border-radius: var(--art-radius-md, 8px);
  }

  .cloud-log-controls {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    font-size: 13px;
    color: var(--el-text-color-primary);

    :deep(.el-button + .el-button) {
      margin-left: 0;
    }

    strong {
      margin-right: auto;
    }
  }

  .cloud-log-keyword {
    flex: 1 1 180px;
    min-width: 0;
  }

  .cloud-log-hint,
  .cloud-log-pending {
    margin: 0;
    font-size: 12px;
    color: var(--el-text-color-regular);
  }

  .cloud-log-viewport {
    max-height: min(240px, 32vh);
    padding: 8px 0;
    overflow: auto;
    overscroll-behavior: contain;
    font-size: 12px;
    line-height: 1.75;
    color: var(--el-text-color-primary);
    background: var(--el-fill-color-light);
    border-radius: var(--art-radius-sm, 4px);

    &:focus-visible {
      outline: 2px solid var(--el-color-primary);
    }
  }

  .cloud-log-line {
    display: grid;
    grid-template-columns: 6ch minmax(0, 1fr);
    gap: 8px;
    padding-right: 8px;
  }

  .cloud-log-number {
    padding-right: 8px;
    font-variant-numeric: tabular-nums;
    color: var(--el-text-color-regular);
    text-align: right;
    user-select: none;
    border-right: 1px solid var(--el-border-color);
  }

  .cloud-log-text {
    overflow-wrap: anywhere;
    white-space: pre-wrap;

    mark {
      color: inherit;
      background: var(--el-color-warning-light-7);
      border-bottom: 1px solid var(--el-color-warning);
    }
  }

  .cloud-drawer-pager {
    display: flex;
    justify-content: flex-end;
    padding-top: 8px;
  }

  .cloud-level-editor {
    display: inline-flex;
    gap: 6px;
    align-items: center;
  }

  .cloud-level-select {
    width: 112px;
  }

  .cloud-drawer-meta :deep(.el-tag) {
    max-width: 100%;
    height: auto;
    overflow-wrap: anywhere;
    white-space: normal;
  }

  @media (width <= 480px) {
    .cloud-drawer-toolbar {
      flex-wrap: wrap;
    }

    .cloud-drawer-input {
      flex-basis: 100%;
    }

    .cloud-drawer-pager :deep(.el-pagination) {
      flex-wrap: wrap;
      gap: 6px 0;
      justify-content: flex-end;
      max-width: 100%;
    }

    .cloud-drawer-pager :deep(.el-pagination__total) {
      width: 100%;
    }
  }
</style>
