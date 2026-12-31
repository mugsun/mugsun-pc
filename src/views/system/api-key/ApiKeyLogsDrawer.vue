<template>
  <ElDrawer
    v-model="logVisible"
    @close="close"
    :title="logTitle"
    size="min(640px, 94vw)"
    append-to-body
    destroy-on-close
  >
    <div class="apikey-log-bar">
      <ElSelect
        v-model="logStatus"
        :placeholder="$t('pages.system.apiKey.resultAll')"
        clearable
        style="width: 140px"
        @change="loadLogs"
      >
        <ElOption :label="$t('pages.system.apiKey.pass')" :value="1" />
        <ElOption :label="$t('pages.system.apiKey.deny')" :value="0" />
      </ElSelect>
      <ElInput
        v-model="logIp"
        :placeholder="$t('pages.system.apiKey.ipPlaceholder')"
        clearable
        style="width: 180px"
        @keyup.enter="loadLogs"
        @clear="loadLogs"
      />
      <ElButton data-gate-action="query" type="primary" @click="loadLogs">{{
        $t('pages.system.apiKey.search')
      }}</ElButton>
      <ElButton data-gate-action="query" @click="resetLogs">{{
        $t('pages.system.apiKey.reset')
      }}</ElButton>
    </div>
    <ElAlert v-if="logError" type="error" :closable="false" :title="t('c5CloudOpen.keys.logError')">
      <ElButton data-gate-action="query" link type="primary" @click="loadLogs">{{
        t('c5CloudOpen.keys.retry')
      }}</ElButton>
    </ElAlert>
    <ElTable v-else :data="logRows" v-loading="logLoading">
      <template #empty>
        <span v-if="!logLoading">{{ $t('pages.system.apiKey.empty') }}</span>
      </template>
      <ElTableColumn
        prop="method"
        :label="$t('pages.system.apiKey.method')"
        width="84"
        class-name="font-mono-code"
      />
      <ElTableColumn
        prop="requestUri"
        :label="$t('pages.system.apiKey.path')"
        min-width="180"
        class-name="font-mono-code"
        show-overflow-tooltip
      />
      <ElTableColumn :label="$t('pages.system.apiKey.result')" width="92">
        <template #default="{ row }">
          <ElTag :type="row.status === 1 ? 'success' : 'danger'">
            {{ row.status === 1 ? $t('pages.system.apiKey.pass') : $t('pages.system.apiKey.deny') }}
          </ElTag>
        </template>
      </ElTableColumn>
      <ElTableColumn
        prop="remoteIp"
        label="IP"
        width="140"
        class-name="font-mono-code"
        show-overflow-tooltip
      />
      <ElTableColumn
        :label="$t('pages.system.apiKey.cost')"
        width="88"
        align="right"
        class-name="tabular-nums"
      >
        <template #default="{ row }">{{ row.costMs ?? 0 }} ms</template>
      </ElTableColumn>
      <ElTableColumn
        :label="$t('pages.system.apiKey.colOperation')"
        width="104"
        :fixed="narrow ? false : 'right'"
      >
        <template #default="{ row }">
          <ElButton
            data-gate-action="query"
            link
            type="primary"
            @click="openLogDetail(row as LogRow)"
            ><ArtSvgIcon icon="ri:shield-keyhole-line" class="btn-icon" />{{
              $t('pages.system.apiKey.detail')
            }}</ElButton
          >
        </template>
      </ElTableColumn>
    </ElTable>
  </ElDrawer>

  <ArtDetailDrawer
    v-model:visible="logDetailVisible"
    :title="$t('pages.system.apiKey.detailTitle')"
    :subtitle="logDetail?.requestUri || ''"
    :loading="logDetailLoading"
    :has-prev="hasPrevLog"
    :has-next="hasNextLog"
    :position-text="logDetailPositionText"
    :json="logDetail?.params"
    :json-title="$t('pages.system.apiKey.params')"
    @prev="navigateLogDetail(-1)"
    @next="navigateLogDetail(1)"
  >
    <template #meta>
      <ArtHttpMethodTag v-if="logDetail?.method" :method="logDetail.method" />
      <ElTag v-if="logDetail" :type="logDetail.status === 1 ? 'success' : 'danger'" size="small">
        {{
          logDetail.status === 1 ? $t('pages.system.apiKey.pass') : $t('pages.system.apiKey.deny')
        }}
      </ElTag>
      <ElTag v-if="logDetail" type="info" size="small" class="tabular-nums">
        {{ logDetail.costMs ?? 0 }} ms
      </ElTag>
    </template>
    <ElAlert
      v-if="detailError"
      type="error"
      :closable="false"
      :title="t('c5CloudOpen.keys.logError')"
    >
      <ElButton
        data-gate-action="query"
        link
        type="primary"
        @click="loadLogDetailAt(logDetailIndex)"
        >{{ t('c5CloudOpen.keys.retry') }}</ElButton
      >
    </ElAlert>
    <ElDescriptions v-if="logDetail" :column="1" border label-width="96px" class="apikey-desc">
      <ElDescriptionsItem :label="$t('pages.system.apiKey.path')">
        <code class="apikey-code">{{ logDetail.requestUri || '—' }}</code>
      </ElDescriptionsItem>
      <ElDescriptionsItem :label="$t('pages.system.apiKey.message')">{{
        logDetail.msg || '—'
      }}</ElDescriptionsItem>
      <ElDescriptionsItem label="IP">
        <code class="apikey-code">{{ logDetail.remoteIp || '—' }}</code>
      </ElDescriptionsItem>
      <ElDescriptionsItem :label="$t('pages.system.apiKey.time')">
        <span class="tabular-nums">{{ formatTableTime(logDetail.createTime) }}</span>
      </ElDescriptionsItem>
      <ElDescriptionsItem :label="$t('pages.system.apiKey.userAgent')">
        <pre class="art-code-pre apikey-ua-pre">{{
          logDetail.userAgent || $t('pages.system.apiKey.userAgentEmpty')
        }}</pre>
      </ElDescriptionsItem>
    </ElDescriptions>
  </ArtDetailDrawer>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { fetchApiKeyLogPage, type fetchApiKeyLogDetail } from '@/api/system-manage'
  import { formatTableTime } from '@/utils/date'
  import ArtHttpMethodTag from '@/components/core/tables/art-http-method-tag/index.vue'
  import ArtDetailDrawer from '@/components/core/others/art-detail-drawer/index.vue'

  const props = defineProps<{ narrow: boolean; loadDetail: typeof fetchApiKeyLogDetail }>()
  const { t } = useI18n()
  type LogRow = NonNullable<Awaited<ReturnType<typeof fetchApiKeyLogPage>>['records']>[number]
  type LogDetail = Awaited<ReturnType<typeof fetchApiKeyLogDetail>>
  let pageRequest = 0
  let detailRequest = 0
  const logVisible = ref(false)
  const logLoading = ref(false)
  const logError = ref(false)
  const detailError = ref(false)
  const logTitle = ref('')
  const logKeyId = ref('')
  const logStatus = ref<number | undefined>()
  const logIp = ref('')
  const logRows = ref<LogRow[]>([])
  const logDetailVisible = ref(false)
  const logDetailLoading = ref(false)
  const logDetailIndex = ref(-1)
  const logDetail = ref<LogDetail | null>(null)
  const hasPrevLog = computed(() => logDetailIndex.value > 0)
  const hasNextLog = computed(
    () => logDetailIndex.value >= 0 && logDetailIndex.value < logRows.value.length - 1
  )
  const logDetailPositionText = computed(() =>
    logDetailIndex.value >= 0 && logRows.value.length
      ? `${logDetailIndex.value + 1} / ${logRows.value.length}`
      : ''
  )
  const openLogs = (row: { id: string | number; name?: string; accessKey?: string }): void => {
    logKeyId.value = String(row.id)
    logTitle.value = t('pages.system.apiKey.callLogTitle', { name: row.name || row.accessKey })
    logStatus.value = undefined
    logIp.value = ''
    logRows.value = []
    logVisible.value = true
    loadLogs()
  }

  const loadLogs = async (): Promise<void> => {
    if (!logKeyId.value) return
    const seq = ++pageRequest
    detailRequest++
    logDetailVisible.value = false
    logDetail.value = null
    logError.value = false
    logRows.value = []
    logLoading.value = true
    try {
      const resp = await fetchApiKeyLogPage({
        apiKeyId: logKeyId.value,
        pageNum: 1,
        pageSize: 20,
        status: logStatus.value,
        ip: logIp.value || undefined
      })
      if (seq === pageRequest) logRows.value = resp?.records ?? []
    } catch {
      if (seq === pageRequest) logError.value = true
    } finally {
      if (seq === pageRequest) logLoading.value = false
    }
  }

  const resetLogs = (): void => {
    logStatus.value = undefined
    logIp.value = ''
    loadLogs()
  }

  const loadLogDetailAt = async (index: number): Promise<void> => {
    const row = logRows.value[index]
    if (!row) return
    const seq = ++detailRequest
    detailError.value = false
    logDetail.value = null
    logDetailIndex.value = index
    logDetailVisible.value = true
    logDetailLoading.value = true
    try {
      const detail = await props.loadDetail(row.id)
      if (seq === detailRequest) logDetail.value = detail
    } catch {
      if (seq === detailRequest) detailError.value = true
    } finally {
      if (seq === detailRequest) logDetailLoading.value = false
    }
  }

  const openLogDetail = async (row: LogRow): Promise<void> => {
    const idx = logRows.value.findIndex((item) => item.id === row.id)
    if (idx >= 0) await loadLogDetailAt(idx)
  }

  const navigateLogDetail = async (delta: -1 | 1): Promise<void> => {
    const nextIdx = logDetailIndex.value + delta
    if (nextIdx < 0 || nextIdx >= logRows.value.length) return
    await loadLogDetailAt(nextIdx)
  }

  function close() {
    pageRequest++
    detailRequest++
    logVisible.value = false
    logDetailVisible.value = false
    logDetail.value = null
    logRows.value = []
  }
  defineExpose({ openLogs, close })
</script>
<style scoped>
  .apikey-code {
    font-family: var(--art-font-mono);
    font-size: 12px;
    word-break: break-all;
  }

  .apikey-desc :deep(.el-descriptions__label) {
    white-space: nowrap;
  }

  .apikey-desc :deep(.el-descriptions__content) {
    overflow-wrap: break-word;
  }

  .apikey-ua-pre {
    max-height: 120px;
  }

  .apikey-log-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 12px;
  }

  .apikey-log-bar > * {
    max-width: 100%;
  }

  @media (width <= 480px) {
    .apikey-log-bar :deep(.el-input),
    .apikey-log-bar :deep(.el-select) {
      flex: 1 1 100%;
    }
  }

  .apikey-log-bar :deep(.el-button + .el-button) {
    margin-left: 0;
  }
</style>
