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
        <ElDescriptionsItem :label="$t('pages.system.usualLog.level')">
          <ElTag :type="levelTagType(detail.logLevel)" size="small">
            {{ levelLabel(detail.logLevel) }}
          </ElTag>
        </ElDescriptionsItem>
        <ElDescriptionsItem :label="$t('pages.system.usualLog.logId')">
          <code class="ul-code">{{ detail.logId || '—' }}</code>
        </ElDescriptionsItem>
        <ElDescriptionsItem :label="$t('pages.system.usualLog.data')">
          <div class="ul-code-block">
            <pre class="art-code-pre ul-code-pre" :class="{ 'has-copy': !!detail.logData }">{{
              formatJsonBlock(detail.logData)
            }}</pre>
            <ElButton
              v-if="detail.logData"
              data-gate-action="query"
              link
              type="primary"
              size="small"
              class="ul-copy-btn"
              @click="copyPayload(detail.logData)"
              ><ArtSvgIcon icon="ri:file-copy-line" class="btn-icon" />{{
                $t('common.copy')
              }}</ElButton
            >
          </div>
        </ElDescriptionsItem>
        <ElDescriptionsItem :label="$t('pages.system.usualLog.method')">
          <ArtHttpMethodTag v-if="detail.method" :method="detail.method" />
          <span v-else>—</span>
        </ElDescriptionsItem>
        <ElDescriptionsItem :label="$t('pages.system.usualLog.uri')">
          <code class="ul-code">{{ detail.requestUri || '—' }}</code>
        </ElDescriptionsItem>
        <ElDescriptionsItem label="IP">
          <code class="ul-code">{{ detail.remoteIp || '—' }}</code>
        </ElDescriptionsItem>
        <ElDescriptionsItem :label="$t('pages.system.usualLog.time')">
          <span class="tabular-nums">{{ formatTableTime(detail.createTime) }}</span>
        </ElDescriptionsItem>
        <ElDescriptionsItem :label="$t('pages.system.usualLog.userAgent')">
          <pre class="art-code-pre ul-ua-pre">{{
            detail.userAgent || $t('pages.system.usualLog.userAgentEmpty')
          }}</pre>
        </ElDescriptionsItem>
      </ElDescriptions>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import ArtHttpMethodTag from '@/components/core/tables/art-http-method-tag/index.vue'
  import { computed, h, onDeactivated, ref } from 'vue'
  import { useClipboard } from '@vueuse/core'
  import ArtSearchBar from '@/components/core/forms/art-search-bar/index.vue'
  import { useTable } from '@/hooks/core/useTable'
  import { fetchUsualLogDetail, fetchUsualLogPage } from '@/api/system-manage'
  import { ElButton, ElMessage, ElTag } from 'element-plus'
  import { formatTableTime } from '@/utils/date'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'UsualLog' })

  const { t } = useI18n()
  const { copy } = useClipboard({ legacy: true })
  const detailVisible = ref(false)
  const detail = ref<any>(null)

  function formatJsonBlock(raw?: string): string {
    if (!raw) return '—'
    try {
      return JSON.stringify(JSON.parse(raw), null, 2)
    } catch {
      return raw
    }
  }

  async function copyPayload(raw?: string): Promise<void> {
    if (!raw) return
    try {
      await copy(formatJsonBlock(raw))
      ElMessage.success(t('common.copied'))
    } catch {
      ElMessage.warning(t('common.copyFailed'))
    }
  }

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
        { type: 'index', width: 56, fixed: 'left', label: t('table.column.index') },
        {
          prop: 'logLevel',
          label: t('pages.system.usualLog.level'),
          width: 78,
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
          minWidth: 108,
          className: 'font-mono-code',
          showOverflowTooltip: true
        },
        {
          prop: 'logData',
          label: t('pages.system.usualLog.data'),
          minWidth: 116,
          showOverflowTooltip: true
        },
        {
          prop: 'method',
          label: t('pages.system.usualLog.method'),
          width: 76,
          className: 'font-mono-code',
          showOverflowTooltip: false
        },
        {
          prop: 'requestUri',
          label: t('pages.system.usualLog.uri'),
          minWidth: 128,
          className: 'font-mono-code',
          showOverflowTooltip: true
        },
        {
          prop: 'remoteIp',
          label: 'IP',
          width: 116,
          className: 'font-mono-code',
          showOverflowTooltip: true
        },
        {
          prop: 'createTime',
          label: t('pages.system.usualLog.time'),
          width: 168,
          className: 'tabular-nums',
          formatter: (row: any) => formatTableTime(row.createTime)
        },
        {
          prop: 'operation',
          label: t('table.column.operation'),
          width: 84,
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
    overflow-wrap: break-word;
  }

  .ul-code {
    font-family: var(--art-font-mono);
    font-size: 12px;
    word-break: break-all;
  }

  .ul-code-block {
    position: relative;
    width: 100%;
  }

  .ul-code-pre {
    max-height: 240px;
  }

  .ul-code-pre.has-copy {
    padding-right: 72px;
  }

  .ul-ua-pre {
    max-height: 120px;
  }

  .ul-copy-btn {
    position: absolute;
    top: 8px;
    right: 8px;
    padding: 3px 8px;
    color: var(--art-primary-text, var(--el-color-primary));
    background: var(--el-bg-color-overlay, var(--default-box-color));
    border: 1px solid var(--default-border);
    border-radius: 5px;
  }
</style>
