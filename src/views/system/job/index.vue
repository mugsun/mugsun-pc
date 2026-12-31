<!-- 定时任务管理页（对接后端 /system/job，代理 PowerJob） -->
<template>
  <div class="job-page art-full-height">
    <ElCard class="art-table-card">
      <div class="job-toolbar">
        <div class="job-filters">
          <ElSelect v-if="servers.length" v-model="serverId" class="job-server-select">
            <ElOption
              v-for="item in servers"
              :key="item.id"
              :label="`${item.serverName}（${item.serverUrl}）`"
              :value="String(item.id)"
            />
          </ElSelect>
          <ElInput
            v-model="keyword"
            clearable
            :placeholder="$t('pages.system.job.searchPlaceholder')"
            style="width: min(220px, 100%)"
            @keyup.enter="loadData"
            @clear="loadData"
          />
          <ElButton data-gate-action="query" type="primary" plain @click="loadData"
            ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
              $t('pages.system.job.search')
            }}</ElButton
          >
          <ElButton data-gate-action="query" @click="resetSearch">{{
            $t('common.reset')
          }}</ElButton>
        </div>
        <div class="job-actions">
          <ElButton
            data-gate-action="create"
            v-perm="'sys:job:save'"
            type="primary"
            :disabled="!serversReady"
            @click="showDialog()"
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
              $t('pages.system.job.createJob')
            }}</ElButton
          >
        </div>
      </div>
      <ElAlert
        v-if="!servers.length"
        class="job-default-hint"
        type="info"
        :closable="false"
        :title="$t('pages.system.jobServer.defaultHint')"
      />
      <ElAlert
        v-if="loadError"
        class="job-default-hint"
        type="warning"
        show-icon
        :closable="false"
        :title="loadError"
      />

      <!-- 表格自由增长：包一层 flex:1 定高壳内部滚动，防矮视口裁切 -->
      <div class="job-table-wrap">
        <ElTable :data="tableData" height="100%" v-loading="loading">
          <template #empty>
            <ElButton v-if="loadError" data-gate-action="query" @click="loadData">
              {{ t('common.session.retry') }}
            </ElButton>
            <ArtEmptyState
              v-else-if="!loading"
              size="compact"
              :description="
                keyword.trim() ? t('pages.system.job.emptySearch') : t('pages.system.job.emptyList')
              "
            />
          </template>
          <ElTableColumn
            type="index"
            :label="$t('table.column.index')"
            width="56"
            :fixed="narrow ? false : 'left'"
          />
          <ElTableColumn
            prop="jobName"
            :label="$t('pages.system.job.jobName')"
            min-width="112"
            :fixed="narrow ? false : 'left'"
            show-overflow-tooltip
          />
          <ElTableColumn
            :label="$t('pages.system.job.processor')"
            min-width="112"
            class-name="font-mono-code"
            show-overflow-tooltip
          >
            <template v-slot:default="{ row }">{{ simpleName(row.processorInfo) }}</template>
          </ElTableColumn>
          <ElTableColumn
            prop="jobParams"
            :label="$t('pages.system.job.jobParams')"
            min-width="84"
            class-name="font-mono-code"
            show-overflow-tooltip
          >
            <template v-slot:default="{ row }">{{ row.jobParams || '—' }}</template>
          </ElTableColumn>
          <ElTableColumn
            :label="$t('pages.system.job.triggerType')"
            min-width="120"
            class-name="font-mono-code"
            show-overflow-tooltip
          >
            <template v-slot:default="{ row }">
              {{
                row.timeExpression
                  ? `CRON ${row.timeExpression}`
                  : $t('pages.system.job.manualTrigger')
              }}
            </template>
          </ElTableColumn>
          <ElTableColumn
            :label="$t('pages.system.job.nextTrigger')"
            width="168"
            class-name="tabular-nums"
            show-overflow-tooltip
          >
            <template v-slot:default="{ row }">{{ fmt(row.nextTriggerTime) }}</template>
          </ElTableColumn>
          <ElTableColumn :label="$t('pages.system.job.status')" width="80">
            <template v-slot:default="{ row }">
              <ElTag :type="row.status === 1 ? 'success' : 'info'">
                {{
                  row.status === 1 ? $t('pages.system.job.enable') : $t('pages.system.job.disable')
                }}
              </ElTag>
            </template>
          </ElTableColumn>
          <ElTableColumn
            :label="$t('pages.system.job.colOperation')"
            width="200"
            :fixed="narrow ? false : 'right'"
          >
            <template v-slot:default="{ row }">
              <div class="job-row-ops">
                <ElButton
                  data-gate-action="edit"
                  v-perm="'sys:job:run'"
                  link
                  type="success"
                  :disabled="busy"
                  @click="run(row as JobRow, confirmDangerAction)"
                  ><ArtSvgIcon icon="ri:play-circle-line" class="btn-icon" />{{
                    $t('pages.system.job.runNow')
                  }}</ElButton
                >
                <ElButton
                  data-gate-action="edit"
                  v-perm="'sys:job:save'"
                  link
                  type="primary"
                  @click="showDialog(row as JobRow)"
                  ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                    $t('pages.system.job.edit')
                  }}</ElButton
                >
                <ArtButtonMore
                  :list="getJobMoreItems(row as JobRow)"
                  @click="(item) => handleJobMore(item, row as JobRow)"
                />
              </div>
            </template>
          </ElTableColumn>
        </ElTable>
      </div>
    </ElCard>

    <!-- 新建 / 编辑 -->
    <ElDialog
      v-model="dialogVisible"
      :before-close="beforeClose"
      :title="form.id ? $t('pages.system.job.editJob') : $t('pages.system.job.createJob')"
      width="min(500px, 94vw)"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
    >
      <ElForm
        ref="formRef"
        :model="form"
        :disabled="saving"
        :rules="rules"
        label-width="auto"
        :label-position="narrow ? 'top' : 'right'"
      >
        <ElFormItem :label="$t('pages.system.job.jobName')" prop="jobName">
          <ElInput
            v-model="form.jobName"
            :placeholder="$t('pages.system.job.jobNamePlaceholder')"
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.job.description')">
          <ElInput
            v-model="form.jobDescription"
            :placeholder="$t('pages.system.job.descriptionPlaceholder')"
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.job.processor')" prop="processorInfo">
          <ElSelect
            v-model="form.processorInfo"
            :placeholder="$t('pages.system.job.processorPlaceholder')"
            style="width: 100%"
          >
            <ElOption
              v-for="p in processorOptions"
              :key="p.value"
              :label="p.label"
              :value="p.value"
            />
          </ElSelect>
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.job.jobParams')">
          <ElInput
            v-model="form.jobParams"
            :placeholder="$t('pages.system.job.jobParamsPlaceholder')"
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.job.triggerType')" prop="timeExpressionType">
          <ElSelect v-model="form.timeExpressionType" style="width: 100%">
            <ElOption :label="$t('pages.system.job.manualTrigger')" value="API" />
            <ElOption :label="$t('pages.system.job.cronTrigger')" value="CRON" />
          </ElSelect>
        </ElFormItem>
        <ElFormItem
          v-if="form.timeExpressionType === 'CRON'"
          label="CRON"
          prop="timeExpression"
          :show-message="false"
        >
          <ElInput
            v-model="form.timeExpression"
            :aria-invalid="(cronTouched && !expression) || preview?.valid === false"
            @blur="cronTouched = true"
            :placeholder="$t('pages.system.job.cronPlaceholder')"
          />
          <CronPanel
            v-model="form.timeExpression"
            :cron-touched="cronTouched"
            :preview="preview"
            :preview-failed="previewFailed"
            @retry="ensurePreview"
          />
        </ElFormItem>
        <ElAlert
          v-if="saveFailed"
          type="error"
          :closable="false"
          :title="t('c6JobOss.job.saveFailed')"
        />
      </ElForm>
      <template #footer>
        <ElButton data-gate-ignore="shell" :disabled="saving" @click="cancelEditor">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton
          data-gate-action="edit"
          type="primary"
          :loading="saving"
          :disabled="preview?.valid === false"
          @click="submit"
          >{{ $t('table.form.submit') }}</ElButton
        >
      </template>
    </ElDialog>

    <JobLogDrawer
      v-model="logsVisible"
      :logs="logs"
      :name="logRow?.jobName ?? ''"
      :loading="logsLoading"
      :error="logsFailed"
      :format-time="fmt"
      @retry="logRow && showLogs(logRow)"
    />
  </div>
</template>

<script setup lang="ts">
  import {
    computed,
    ref,
    shallowRef,
    watch,
    onMounted,
    onActivated,
    onDeactivated,
    onBeforeUnmount
  } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import {
    fetchJobList,
    fetchJobProcessors,
    fetchJobInstances,
    fetchJobServerOptions
  } from '@/api/system-manage'
  import { formatTableTime } from '@/utils/date'
  import { hasPerm } from '@/utils/permission'
  import ArtButtonMore, {
    type ButtonMoreItem
  } from '@/components/core/forms/art-button-more/index.vue'
  import { confirmDangerAction } from '@/utils/ui/confirmDanger'
  import type { JobLog } from './durationSparkline'
  import { useJobActions } from './useJobActions'
  import CronPanel from './modules/cron-panel.vue'
  import JobLogDrawer from './modules/job-log-drawer.vue'
  import { useJobEditor, type JobRow, type JobTarget } from './useJobEditor'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'Job' })

  const { t } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const narrow = computed(() => viewportWidth.value <= 768)

  const tableData = ref<JobRow[]>([])
  const serversReady = ref(false)
  let generation = 0
  let logSeq = 0
  let active = true

  const snapshot = (row?: JobRow) => ({
    generation,
    serverId: serverId.value || undefined,
    id: row?.id,
    row
  })
  const isCurrent = (target: JobTarget) =>
    active &&
    target.generation === generation &&
    target.serverId === (serverId.value || undefined) &&
    (!target.row ||
      (target.id != null && target.row.id === target.id && tableData.value.includes(target.row)))
  const loading = ref(false)
  const loadError = ref('')
  const logsVisible = ref(false)
  const logsLoading = ref(false)
  const logsFailed = ref(false)
  const logs = ref<JobLog[]>([])
  const logRow = shallowRef<JobRow>()
  const processorOptions = ref<Array<{ label: string; value: string }>>([])
  const servers = ref<Array<{ id: string; serverName: string; serverUrl: string }>>([])
  const serverId = ref('')
  const keyword = ref('')
  /** 全限定类名 → 简单类名展示 */
  const simpleName = (className?: string): string =>
    className ? className.substring(className.lastIndexOf('.') + 1) : '—'

  // 列表拉取关闭全局一闪而过的错误 toast，改为页内常驻 warning Alert（离线 PowerJob 不误导用户为空列表）
  const loadData = async (): Promise<void> => {
    if (!serversReady.value || !active) return
    generation++
    closeDialogs()
    const target = snapshot()
    tableData.value = []
    loading.value = true
    loadError.value = ''
    try {
      const rows = await fetchJobList(target.serverId, keyword.value.trim() || undefined)
      // 为这一代创建独立行，A → B → A 也不能复用旧行触发操作。
      if (isCurrent(target)) tableData.value = (rows ?? []).map((row: JobRow) => ({ ...row }))
    } catch (error) {
      if (isCurrent(target)) {
        loadError.value =
          (error instanceof Error && error.message) || t('common.session.loadFailed')
      }
    } finally {
      if (isCurrent(target)) loading.value = false
    }
  }

  watch(serverId, loadData, { flush: 'sync' })

  const loadProcessors = async (): Promise<void> => {
    try {
      processorOptions.value = (await fetchJobProcessors()) || []
    } catch {
      processorOptions.value = []
    }
  }

  // 注册表与列表并行拉：串行等列表回来再拉处理器，会让"列表还在转就点新建"的用户看到空下拉
  onMounted(async () => {
    try {
      servers.value = (await fetchJobServerOptions()) || []
      if (servers.value.length) serverId.value = String(servers.value[0].id)
    } catch {
      servers.value = []
    }
    serversReady.value = true
    loadData()
    loadProcessors()
  })

  const {
    dialogVisible,
    form,
    formRef,
    rules,
    saving,
    saveFailed,
    cronTouched,
    expression,
    preview,
    previewFailed,
    ensurePreview,
    openEditor,
    closeEditor,
    beforeClose,
    cancelEditor,
    submit
  } = useJobEditor(isCurrent, loadData)

  const closeDialogs = (): void => {
    logSeq++
    logRow.value = undefined
    logsVisible.value = false
    closeEditor()
  }

  const showDialog = (row?: JobRow): void => {
    const target = snapshot(row)
    if (!serversReady.value || !isCurrent(target)) return
    closeDialogs()
    if (!processorOptions.value.length) void loadProcessors()
    openEditor(target)
  }

  const resetSearch = (): void => {
    keyword.value = ''
    loadData()
  }

  const { busy, run, changeJob } = useJobActions(
    snapshot,
    isCurrent,
    (id) => servers.value.find((server) => String(server.id) === id)?.serverName,
    loadData
  )

  const showLogs = async (row: JobRow): Promise<void> => {
    const target = snapshot(row)
    if (target.id == null || !isCurrent(target)) return
    closeEditor()
    const seq = ++logSeq
    logRow.value = row
    logs.value = []
    logsLoading.value = true
    logsFailed.value = false
    logsVisible.value = true
    try {
      const rows = await fetchJobInstances(target.id, target.serverId)
      if (seq === logSeq && isCurrent(target)) logs.value = rows ?? []
    } catch {
      if (seq === logSeq && isCurrent(target)) logsFailed.value = true
    } finally {
      if (seq === logSeq) logsLoading.value = false
    }
  }

  const getJobMoreItems = (row: JobRow): ButtonMoreItem[] => {
    const items: ButtonMoreItem[] = []
    if (hasPerm('sys:job:edit')) {
      items.push({
        key: 'toggle',
        disabled: busy.value,
        label: row.status === 1 ? t('pages.system.job.disable') : t('pages.system.job.enable'),
        icon: row.status === 1 ? 'ri:close-circle-line' : 'ri:check-line'
      })
    }
    items.push({
      key: 'logs',
      label: t('pages.system.job.logs'),
      icon: 'ri:file-list-3-line'
    })
    if (hasPerm('sys:job:remove')) {
      items.push({
        key: 'remove',
        disabled: busy.value,
        label: t('pages.system.job.remove'),
        icon: 'ri:delete-bin-line',
        color: 'var(--el-color-danger)'
      })
    }
    return items
  }

  const handleJobMore = (item: ButtonMoreItem, row: JobRow): void => {
    if (item.key === 'toggle')
      void changeJob(row, row.status === 1 ? 'disable' : 'enable', confirmDangerAction)
    else if (item.key === 'logs') void showLogs(row)
    else if (item.key === 'remove') void changeJob(row, 'remove', confirmDangerAction)
  }

  const invalidate = () => {
    active = false
    generation++
    loading.value = false
    closeDialogs()
  }
  onActivated(() => {
    if (active) return
    active = true
    void loadData()
  })
  onDeactivated(invalidate)
  onBeforeUnmount(invalidate)

  const fmt = (ts?: number): string => {
    if (!ts) return '—'
    const date = new Date(ts)
    if (!Number.isFinite(date.getTime())) return '—'
    const formatted = formatTableTime(date.toISOString())
    return formatted === '-' ? '—' : formatted
  }
</script>

<style scoped>
  .job-toolbar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 12px;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 12px;
  }

  .job-filters,
  .job-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .job-toolbar :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .job-row-ops {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
    white-space: nowrap;
  }

  .job-row-ops :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .job-page :deep(.el-form-item__error) {
    position: static;
    width: 100%;
    line-height: 1.4;
  }

  .job-server-select {
    width: min(280px, 100%);
  }

  .job-default-hint {
    margin-bottom: 12px;
  }

  /* 表格自由增长：卡片体改 flex 列布局 + 表格壳 flex:1 定高，
     表格 height="100%" 内部滚动，防矮视口下行被 .el-card__body 裁切不可达 */
  .art-table-card :deep(.el-card__body) {
    display: flex;
    flex-direction: column;
  }

  .job-table-wrap {
    flex: 1;
    min-height: 0;
  }
</style>
