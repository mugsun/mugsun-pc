<!-- 开放接口调用日志 -->
<template>
  <div class="oauth-log-page art-full-height">
    <ElCard class="art-table-card">
      <ArtTableHeader v-model:columns="columnChecks" :loading="loading" @refresh="refreshData">
        <template #left>
          <ElSelect
            v-model="statusFilter"
            :placeholder="t('pages.system.oauthLog.allStatus')"
            clearable
            style="width: 160px"
            @change="onFilterChange"
          >
            <ElOption :label="t('pages.system.oauthLog.pass')" :value="1" />
            <ElOption :label="t('pages.system.oauthLog.deny')" :value="0" />
          </ElSelect>
          <ElDatePicker
            v-model="timeRange"
            v-bind="timeItem.props"
            style="width: min(360px, 100%); max-width: 100%"
            @change="onFilterChange"
          />
          <ElButton data-gate-action="query" type="primary" @click="refreshData">
            <ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{
              t('pages.system.oauthLog.refresh')
            }}
          </ElButton>
        </template>
      </ArtTableHeader>
      <ArtTable
        :loading="loading"
        :data="data as CrudRow[]"
        :columns="columns"
        :pagination="paginationMobile"
        :error-message="error?.message"
        :has-active-filters="statusFilter != null || !!timeRange?.length"
        @reset-filters="resetSearchParams"
        @retry="refreshData"
        @pagination:size-change="handleSizeChange"
        @pagination:current-change="handleCurrentChange"
      >
        <template #status="{ row }">
          <ElTag :type="row.status === 1 ? 'success' : 'danger'">
            {{ t(row.status === 1 ? 'pages.system.oauthLog.pass' : 'pages.system.oauthLog.deny') }}
          </ElTag>
        </template>
        <template #msg="{ row }">
          <ElButton
            v-if="row.msg"
            data-gate-action="query"
            link
            type="primary"
            class="log-description"
            :title="row.msg"
            @click="openDetail(row)"
          >
            <span>{{ row.msg }}</span>
          </ElButton>
          <span v-else>—</span>
        </template>
        <template #createTime="{ row }">{{ formatTableTime(row.createTime) }}</template>
      </ArtTable>
    </ElCard>
    <ElDialog
      v-model="detailVisible"
      :title="t('pages.system.oauthLog.description')"
      width="min(600px, 94vw)"
      align-center
      :close-on-click-modal="false"
      destroy-on-close
    >
      <LogPayloadViewer v-if="detail" :value="detail.msg" />
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import { computed, onActivated, ref } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { useWindowSize } from '@vueuse/core'
  import { fetchOauthLogPage } from '@/api/oauth'
  import { formatTableTime } from '@/utils/date'
  import { useCrud, type CrudRow } from '@/hooks/core/useCrud'
  import {
    useLogPage,
    logListOptions,
    bindLogFilters,
    readLogRange,
    rangeQuery
  } from '../log/shared/useLogPage'
  import LogPayloadViewer from '../log/shared/LogPayloadViewer.vue'

  defineOptions({ name: 'OauthLog' })
  const { t } = useI18n()
  const { width } = useWindowSize()
  const narrow = computed(() => width.value <= 768)
  const { timeItem, detail, detailVisible, openDetail } = useLogPage<{
    id?: string | number
    msg?: string
  }>()
  const statusFilter = ref<number>()
  const timeRange = ref<string[]>()
  const filterFields = ['status']
  const {
    columns,
    columnChecks,
    data,
    loading,
    error,
    pagination,
    paginationMobile,
    refreshData,
    searchParams,
    fetchData,
    resetSearchParams,
    replaceSearchParams,
    handleCurrentChange,
    handleSizeChange
  } = useCrud({
    listApi: fetchOauthLogPage,
    apiParams: { pageNum: 1, pageSize: 10 },
    ...logListOptions('sys-oauth-log', filterFields),
    columnsFactory: () => [
      {
        type: 'index',
        label: t('table.column.index'),
        width: 56,
        fixed: narrow.value ? false : 'left'
      },
      {
        prop: 'clientId',
        label: t('pages.system.logShared.clientId'),
        minWidth: 140,
        fixed: narrow.value ? false : 'left',
        className: 'font-mono-code',
        showOverflowTooltip: true
      },
      {
        prop: 'apiPath',
        label: t('pages.system.oauthLog.api'),
        minWidth: 150,
        className: 'font-mono-code',
        showOverflowTooltip: true
      },
      {
        prop: 'scope',
        label: t('pages.system.oauthLog.scopeRequired'),
        minWidth: 112,
        className: 'font-mono-code',
        showOverflowTooltip: true
      },
      { prop: 'status', label: t('pages.system.oauthLog.result'), width: 88, useSlot: true },
      { prop: 'msg', label: t('pages.system.oauthLog.description'), minWidth: 120, useSlot: true },
      {
        prop: 'ip',
        label: 'IP',
        width: 116,
        className: 'font-mono-code',
        showOverflowTooltip: true
      },
      {
        prop: 'createTime',
        label: t('pages.system.oauthLog.time'),
        width: 172,
        className: 'tabular-nums',
        useSlot: true
      }
    ]
  })
  bindLogFilters(searchParams, filterFields, (params) => {
    statusFilter.value = ['0', '1'].includes(String(params.status))
      ? Number(params.status)
      : undefined
    timeRange.value = readLogRange(params)
  })

  function onFilterChange() {
    replaceSearchParams({
      ...rangeQuery({ status: statusFilter.value, timeRange: timeRange.value }),
      pageNum: 1,
      pageSize: pagination.size
    })
    void fetchData()
  }
  let seenOauthLog = false
  onActivated(() => {
    if (seenOauthLog) void refreshData()
    seenOauthLog = true
  })
</script>

<style scoped>
  .log-description,
  .log-description :deep(span) {
    display: block;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
