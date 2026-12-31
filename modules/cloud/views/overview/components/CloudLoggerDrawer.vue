<template>
  <ElDrawer v-model="drawerVisible" size="min(760px, 95vw)" destroy-on-close :title="drawerTitle">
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

  import { computed } from 'vue'
  import { useI18n } from 'vue-i18n'
  import type { CloudLoggerItem } from '@/api/cloud'
  import { useInstanceLoggers, INHERIT_SENTINEL } from '../useInstanceLoggers'

  const props = defineProps<{ stale: boolean }>()
  const DEFAULT_LEVELS = ['TRACE', 'DEBUG', 'INFO', 'WARN', 'ERROR', 'OFF']
  const { t } = useI18n()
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
