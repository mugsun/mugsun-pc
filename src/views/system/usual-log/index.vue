<!-- 通用日志：按级别和业务编号查看业务流水 -->
<template>
  <div class="usual-log-page art-full-height">
    <ArtSearchBar
      v-model="searchForm"
      :items="searchItems"
      :span="6"
      @search="handleSearch"
      @reset="handleResetSearch"
    />
    <ElCard class="art-table-card">
      <ArtTableHeader v-model:columns="columnChecks" :loading="loading" @refresh="refreshData" />
      <ArtTable
        :loading="loading"
        :data="data as any[]"
        :columns="columns"
        :pagination="pagination"
        :empty-text="$t('pages.system.usualLog.empty')"
        @pagination:size-change="handleSizeChange"
        @pagination:current-change="handleCurrentChange"
      />
    </ElCard>

    <ElDialog
      v-model="detailVisible"
      :title="$t('pages.system.usualLog.detailTitle')"
      width="min(560px, 94vw)"
      align-center
      :close-on-click-modal="false"
    >
      <ElDescriptions v-if="detail" :column="1" border label-width="96px" class="ul-desc">
        <ElDescriptionsItem :label="$t('pages.system.usualLog.level')">{{
          levelLabel(detail.logLevel)
        }}</ElDescriptionsItem>
        <ElDescriptionsItem :label="$t('pages.system.usualLog.logId')">{{
          detail.logId || '—'
        }}</ElDescriptionsItem>
        <ElDescriptionsItem :label="$t('pages.system.usualLog.data')">
          <div class="ul-pre">{{ detail.logData || '—' }}</div>
        </ElDescriptionsItem>
        <ElDescriptionsItem :label="$t('pages.system.usualLog.method')">{{
          detail.method || '—'
        }}</ElDescriptionsItem>
        <ElDescriptionsItem :label="$t('pages.system.usualLog.uri')">{{
          detail.requestUri || '—'
        }}</ElDescriptionsItem>
        <ElDescriptionsItem label="IP">{{ detail.remoteIp || '—' }}</ElDescriptionsItem>
        <ElDescriptionsItem :label="$t('pages.system.usualLog.time')">{{
          formatTableTime(detail.createTime)
        }}</ElDescriptionsItem>
        <ElDescriptionsItem :label="$t('pages.system.usualLog.userAgent')">
          <div class="ul-pre">{{
            detail.userAgent || $t('pages.system.usualLog.userAgentEmpty')
          }}</div>
        </ElDescriptionsItem>
      </ElDescriptions>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import { computed, h, onDeactivated, ref } from 'vue'
  import ArtSearchBar from '@/components/core/forms/art-search-bar/index.vue'
  import { useTable } from '@/hooks/core/useTable'
  import { fetchUsualLogDetail, fetchUsualLogPage } from '@/api/system-manage'
  import { ElButton, ElTag } from 'element-plus'
  import { formatTableTime } from '@/utils/date'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'UsualLog' })

  const { t } = useI18n()
  const detailVisible = ref(false)
  const detail = ref<any>(null)

  function levelLabel(value?: string) {
    if (value === 'info') return t('pages.system.usualLog.info')
    if (value === 'debug') return t('pages.system.usualLog.debug')
    if (value === 'warn') return t('pages.system.usualLog.warn')
    if (value === 'error') return t('pages.system.usualLog.error')
    return value || '—'
  }

  function levelTagType(value?: string): 'info' | 'warning' | 'danger' | 'primary' {
    if (value === 'error') return 'danger'
    if (value === 'warn') return 'warning'
    if (value === 'info') return 'primary'
    return 'info'
  }

  async function openDetail(row: any) {
    try {
      detail.value = await fetchUsualLogDetail(row.id)
      detailVisible.value = true
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const searchForm = ref({
    level: '',
    logId: '',
    uri: ''
  })
  const searchItems = computed(() => [
    {
      key: 'level',
      label: t('pages.system.usualLog.level'),
      type: 'select',
      props: {
        placeholder: t('pages.system.usualLog.levelAll'),
        clearable: true,
        options: [
          { label: t('pages.system.usualLog.info'), value: 'info' },
          { label: t('pages.system.usualLog.debug'), value: 'debug' },
          { label: t('pages.system.usualLog.warn'), value: 'warn' },
          { label: t('pages.system.usualLog.error'), value: 'error' }
        ]
      }
    },
    {
      key: 'logId',
      label: t('pages.system.usualLog.logId'),
      type: 'input',
      props: { placeholder: t('pages.system.usualLog.logIdPlaceholder'), clearable: true }
    },
    {
      key: 'uri',
      label: t('pages.system.usualLog.uri'),
      type: 'input',
      props: { placeholder: t('pages.system.usualLog.uriPlaceholder'), clearable: true }
    }
  ])

  const {
    columns,
    columnChecks,
    data,
    loading,
    pagination,
    handleSizeChange,
    handleCurrentChange,
    refreshData,
    fetchData,
    replaceSearchParams,
    resetSearchParams
  } = useTable({
    core: {
      apiFn: fetchUsualLogPage,
      apiParams: { pageNum: 1, pageSize: 20 },
      paginationKey: { current: 'pageNum', size: 'pageSize' },
      columnsFactory: () => [
        { type: 'index', width: 64, fixed: 'left', label: t('table.column.index') },
        {
          prop: 'logLevel',
          label: t('pages.system.usualLog.level'),
          width: 92,
          fixed: 'left',
          showOverflowTooltip: false,
          formatter: (row: any) =>
            h(ElTag, { type: levelTagType(row.logLevel), size: 'small' }, () =>
              levelLabel(row.logLevel)
            )
        },
        {
          prop: 'logId',
          label: t('pages.system.usualLog.logId'),
          minWidth: 140,
          className: 'font-mono-code',
          showOverflowTooltip: true
        },
        {
          prop: 'logData',
          label: t('pages.system.usualLog.data'),
          minWidth: 150,
          showOverflowTooltip: true
        },
        {
          prop: 'method',
          label: t('pages.system.usualLog.method'),
          width: 84,
          className: 'font-mono-code',
          showOverflowTooltip: false
        },
        {
          prop: 'requestUri',
          label: t('pages.system.usualLog.uri'),
          minWidth: 180,
          className: 'font-mono-code',
          showOverflowTooltip: true
        },
        {
          prop: 'remoteIp',
          label: 'IP',
          width: 140,
          className: 'font-mono-code',
          showOverflowTooltip: true
        },
        {
          prop: 'createTime',
          label: t('pages.system.usualLog.time'),
          width: 176,
          className: 'tabular-nums',
          formatter: (row: any) => formatTableTime(row.createTime)
        },
        {
          prop: 'operation',
          label: t('table.column.operation'),
          width: 96,
          fixed: 'right',
          formatter: (row: any) =>
            h(
              ElButton,
              {
                'data-gate-action': 'query',
                link: true,
                type: 'primary',
                size: 'small',
                onClick: () => openDetail(row)
              },
              () => [
                h(ArtSvgIcon, { icon: 'ri:eye-line', class: 'btn-icon' }),
                t('pages.system.usualLog.detail')
              ]
            )
        }
      ]
    },
    transform: {
      responseAdapter: (resp: any) => ({
        records: resp?.records ?? [],
        total: resp?.totalRow ?? 0,
        current: resp?.pageNumber ?? 1,
        size: resp?.pageSize ?? 20
      })
    }
  })

  const handleSearch = async (params: Record<string, any>): Promise<void> => {
    replaceSearchParams({ ...params, pageNum: 1, pageSize: pagination.size || 20 })
    await fetchData()
  }

  const handleResetSearch = async (): Promise<void> => {
    searchForm.value = { level: '', logId: '', uri: '' }
    await resetSearchParams()
  }

  onDeactivated(() => {
    detailVisible.value = false
    detail.value = null
  })
</script>

<style scoped>
  .ul-desc :deep(.el-descriptions__label) {
    white-space: nowrap;
  }

  .ul-desc :deep(.el-descriptions__content) {
    word-break: break-word;
  }

  .ul-pre {
    max-height: 200px;
    overflow: auto;
    word-break: break-word;
    white-space: pre-wrap;
  }
</style>
