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
            style="width: 220px"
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
            <span v-else-if="!loading">{{
              keyword.trim() ? $t('pages.system.job.emptySearch') : $t('pages.system.job.emptyList')
            }}</span>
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
            <template #default="{ row }">{{ simpleName(row.processorInfo) }}</template>
          </ElTableColumn>
          <ElTableColumn
            prop="jobParams"
            :label="$t('pages.system.job.jobParams')"
            min-width="84"
            class-name="font-mono-code"
            show-overflow-tooltip
          >
            <template #default="{ row }">{{ row.jobParams || '—' }}</template>
          </ElTableColumn>
          <ElTableColumn
            :label="$t('pages.system.job.triggerType')"
            min-width="120"
            class-name="font-mono-code"
            show-overflow-tooltip
          >
            <template #default="{ row }">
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
          >
            <template #default="{ row }">{{ fmt(row.nextTriggerTime) }}</template>
          </ElTableColumn>
          <ElTableColumn :label="$t('pages.system.job.status')" width="80">
            <template #default="{ row }">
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
            <template #default="{ row }">
              <div class="job-row-ops">
                <ElButton
                  data-gate-action="edit"
                  v-perm="'sys:job:run'"
                  link
                  type="success"
                  @click="run(row as JobRow)"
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
      :title="form.id ? $t('pages.system.job.editJob') : $t('pages.system.job.createJob')"
      width="min(500px, 94vw)"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
    >
      <ElForm
        ref="formRef"
        :model="form"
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
          <div class="cron-panel">
            <div class="cron-presets">
              <ElButton
                v-for="preset in cronPresets"
                :key="preset.expression"
                round
                size="small"
                data-gate-action="edit"
                :type="form.timeExpression === preset.expression ? 'primary' : 'default'"
                :title="preset.expression"
                @click="form.timeExpression = preset.expression"
              >
                {{ t('pages.system.job.' + preset.label) }}
              </ElButton>
            </div>
            <div v-if="cronTouched && !expression" role="alert" class="cron-result cron-invalid">
              {{ t('pages.system.job.cronRequired') }}
            </div>
            <div v-if="expression" aria-live="polite" class="cron-result">
              <template v-if="previewFailed">
                <span class="cron-invalid">{{ t('pages.system.job.cronFailed') }}</span>
                <ElButton data-gate-action="query" link type="primary" @click="ensurePreview">{{
                  t('common.session.retry')
                }}</ElButton>
              </template>
              <span v-else-if="!preview">{{ t('pages.system.job.cronChecking') }}</span>
              <template v-else-if="preview.valid">
                <strong class="cron-valid">{{ t('pages.system.job.cronValid') }}</strong>
                <ol v-if="preview.nextFireTimes.length" class="tabular-nums">
                  <li v-for="time in preview.nextFireTimes" :key="time">{{ time }}</li>
                </ol>
                <span v-else>{{ t('pages.system.job.cronNoRuns') }}</span>
              </template>
              <strong v-else class="cron-invalid">{{
                preview.error || t('pages.system.job.cronInvalid')
              }}</strong>
            </div>
          </div>
        </ElFormItem>
      </ElForm>
      <template #footer>
        <ElButton data-gate-ignore="shell" @click="dialogVisible = false">{{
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

    <!-- 执行日志 -->
    <ElDialog
      v-model="logsVisible"
      :title="$t('pages.system.job.logsTitle')"
      width="min(680px, 94vw)"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
    >
      <ElTable :data="logs" size="small" max-height="420">
        <template #empty>
          <span>{{ $t('pages.system.job.emptyLogs') }}</span>
        </template>
        <ElTableColumn
          prop="instanceId"
          :label="$t('pages.system.job.instanceId')"
          min-width="180"
          class-name="font-mono-code tabular-nums"
          show-overflow-tooltip
        />
        <ElTableColumn :label="$t('pages.system.job.status')" width="104">
          <template #default="{ row }">
            <ElTag :type="instTagType(row.status)">{{ instStatus(row.status) }}</ElTag>
          </template>
        </ElTableColumn>
        <ElTableColumn
          :label="$t('pages.system.job.triggerTime')"
          width="176"
          class-name="tabular-nums"
        >
          <template #default="{ row }">{{ fmt(row.actualTriggerTime) }}</template>
        </ElTableColumn>
        <ElTableColumn
          prop="result"
          :label="$t('pages.system.job.result')"
          min-width="140"
          show-overflow-tooltip
        />
      </ElTable>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import {
    computed,
    ref,
    reactive,
    watch,
    onMounted,
    onActivated,
    onDeactivated,
    onBeforeUnmount
  } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import type { FormInstance, FormRules } from 'element-plus'
  import {
    fetchJobList,
    fetchJobCronPreview,
    type JobCronPreview,
    fetchJobProcessors,
    fetchSaveJob,
    fetchRunJob,
    fetchEnableJob,
    fetchDisableJob,
    fetchDeleteJob,
    fetchJobInstances,
    fetchJobServerOptions
  } from '@/api/system-manage'
  import { formatTableTime } from '@/utils/date'
  import { hasPerm } from '@/utils/permission'
  import ArtButtonMore, {
    type ButtonMoreItem
  } from '@/components/core/forms/art-button-more/index.vue'
  import { ElMessageBox } from 'element-plus'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'Job' })

  const { t } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const narrow = computed(() => viewportWidth.value <= 768)

  interface JobRow {
    id: string | number
    status: number
    jobName: string
    jobDescription?: string
    processorInfo?: string
    jobParams?: string
    timeExpression?: string
  }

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
  type JobTarget = ReturnType<typeof snapshot>
  let editing: JobTarget | undefined
  const isCurrent = (target: JobTarget) =>
    active &&
    target.generation === generation &&
    target.serverId === (serverId.value || undefined) &&
    (!target.row ||
      (target.id != null && target.row.id === target.id && tableData.value.includes(target.row)))
  const loading = ref(false)
  const loadError = ref('')
  const dialogVisible = ref(false)
  const logsVisible = ref(false)
  const logs = ref<any[]>([])
  const formRef = ref<FormInstance>()
  const processorOptions = ref<Array<{ label: string; value: string }>>([])
  const servers = ref<Array<{ id: string; serverName: string; serverUrl: string }>>([])
  const serverId = ref('')
  const keyword = ref('')
  const saving = ref(false)

  const form = reactive<Record<string, any>>({
    id: undefined,
    jobName: '',
    jobDescription: '',
    processorInfo: '',
    jobParams: '',
    timeExpressionType: 'API',
    timeExpression: ''
  })

  const cronPresets = [
    { label: 'cronMinute', expression: '0 * * * * ?' },
    { label: 'cronHour', expression: '0 0 * * * ?' },
    { label: 'cronDay', expression: '0 0 2 * * ?' },
    { label: 'cronWeek', expression: '0 0 8 ? * MON' },
    { label: 'cronMonth', expression: '0 0 0 1 * ?' }
  ]
  const expression = computed(() =>
    dialogVisible.value && form.timeExpressionType === 'CRON'
      ? String(form.timeExpression ?? '').trim()
      : ''
  )
  const cronTouched = ref(false)
  const preview = ref<JobCronPreview>()
  const previewFailed = ref(false)
  let previewGeneration = 0
  let previewTimer: ReturnType<typeof setTimeout> | undefined
  let previewRequest: Promise<void> | undefined

  // 输入防抖和保存共用同一请求。旧请求完成时不能覆盖新预览或清空新请求。
  function ensurePreview() {
    const value = expression.value
    if (!value || preview.value) return
    if (previewRequest) return previewRequest
    clearTimeout(previewTimer)
    const generation = previewGeneration
    previewFailed.value = false
    previewRequest = fetchJobCronPreview(value)
      .then((result) => {
        if (generation === previewGeneration) preview.value = result
      })
      .catch(() => {
        if (generation === previewGeneration) previewFailed.value = true
      })
      .finally(() => {
        if (generation === previewGeneration) previewRequest = undefined
      })
    return previewRequest
  }

  watch(
    expression,
    (value, _, onCleanup) => {
      preview.value = undefined
      previewFailed.value = false
      formRef.value?.clearValidate('timeExpression')
      if (!value) return
      previewTimer = setTimeout(ensurePreview, 350)
      onCleanup(() => {
        previewGeneration++
        clearTimeout(previewTimer)
        previewRequest = undefined
      })
    },
    { flush: 'sync' }
  )

  const rules = computed<FormRules>(() => ({
    jobName: [
      { required: true, message: t('pages.system.job.jobNamePlaceholder'), trigger: 'blur' }
    ],
    processorInfo: [
      { required: true, message: t('pages.system.job.processorPlaceholder'), trigger: 'change' }
    ],
    timeExpression: [
      {
        validator: (_rule, value, callback) => {
          if (form.timeExpressionType === 'CRON' && (!value || !String(value).trim())) {
            callback(new Error(t('pages.system.job.cronRequired')))
          } else if (form.timeExpressionType === 'CRON' && preview.value?.valid === false) {
            callback(new Error(preview.value?.error || t('pages.system.job.cronInvalid')))
          } else {
            callback()
          }
        },
        trigger: 'blur'
      }
    ]
  }))

  /** 全限定类名 → 简单类名展示 */
  const simpleName = (className: string): string =>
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
      if (isCurrent(target)) tableData.value = rows.map((row: JobRow) => ({ ...row }))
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

  const closeDialogs = (): void => {
    logSeq++
    editing = undefined
    saving.value = false
    dialogVisible.value = false
    logsVisible.value = false
  }

  const showDialog = (row?: JobRow): void => {
    const target = snapshot(row)
    if (!serversReady.value || !isCurrent(target)) return
    closeDialogs()
    editing = target
    cronTouched.value = false
    // 注册表没拉到（首屏竞态或上次失败）时补拉，避免处理器下拉打开却是空的
    if (!processorOptions.value.length) void loadProcessors()
    formRef.value?.clearValidate()
    Object.assign(form, {
      id: undefined,
      jobName: '',
      jobDescription: '',
      processorInfo: '',
      jobParams: '',
      timeExpressionType: 'API',
      timeExpression: ''
    })
    if (row) {
      form.id = row.id
      form.jobName = row.jobName
      form.jobDescription = row.jobDescription
      form.processorInfo = row.processorInfo || ''
      form.jobParams = row.jobParams || ''
      form.timeExpressionType = row.timeExpression ? 'CRON' : 'API'
      form.timeExpression = row.timeExpression || ''
    }
    dialogVisible.value = true
  }

  const resetSearch = (): void => {
    keyword.value = ''
    loadData()
  }

  const submit = async (): Promise<void> => {
    const target = editing
    const editor = formRef.value
    if (!target || !editor || !dialogVisible.value || saving.value || !isCurrent(target)) return
    const generation = previewGeneration
    const trigger = form.timeExpressionType
    if (trigger === 'CRON') cronTouched.value = true
    const value = expression.value
    const stillEditing = () =>
      dialogVisible.value &&
      editing === target &&
      isCurrent(target) &&
      generation === previewGeneration &&
      trigger === form.timeExpressionType &&
      value === expression.value

    saving.value = true
    try {
      if (value && !preview.value) {
        await ensurePreview()
        if (!stillEditing() || previewFailed.value) return
      }
      const valid = await editor.validate().catch(() => false)
      if (!valid || !stillEditing()) return
      if (trigger === 'CRON' && preview.value?.valid !== true) return
      await fetchSaveJob({
        ...form,
        timeExpression: value,
        id: target.id,
        serverId: target.serverId
      })
      if (editing === target && isCurrent(target)) await loadData()
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      if (editing === target) saving.value = false
    }
  }

  const run = async (row: JobRow): Promise<void> => {
    const target = snapshot(row)
    if (target.id == null || !isCurrent(target)) return
    try {
      await ElMessageBox.confirm(
        t('pages.system.job.runConfirm', { name: row.jobName, id: target.id }),
        t('pages.system.job.runNow'),
        {
          type: 'warning',
          confirmButtonText: t('pages.system.job.runNow'),
          cancelButtonText: t('common.cancel')
        }
      )
    } catch {
      return
    }
    if (!isCurrent(target)) return
    try {
      await fetchRunJob(target.id, target.serverId)
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const changeJob = async (row: JobRow, action: 'enable' | 'disable' | 'remove') => {
    const target = snapshot(row)
    if (target.id == null || !isCurrent(target)) return
    const api = { enable: fetchEnableJob, disable: fetchDisableJob, remove: fetchDeleteJob }[action]
    try {
      if (action !== 'enable') {
        await ElMessageBox.confirm(
          t(
            action === 'remove'
              ? 'pages.system.job.removeConfirm'
              : 'pages.system.job.disableConfirm',
            { name: row.jobName }
          ),
          t(action === 'remove' ? 'pages.system.job.removeTitle' : 'pages.system.job.disableTitle'),
          {
            confirmButtonText: t('common.confirm'),
            cancelButtonText: t('common.cancel'),
            type: 'warning'
          }
        )
      }
      if (!isCurrent(target)) return
      await api(target.id, target.serverId)
      if (isCurrent(target)) await loadData()
    } catch {
      /* 取消或接口失败，保留当前列表 */
    }
  }

  const showLogs = async (row: JobRow): Promise<void> => {
    const target = snapshot(row)
    if (target.id == null || !isCurrent(target)) return
    closeDialogs()
    const seq = logSeq
    try {
      const rows = await fetchJobInstances(target.id, target.serverId)
      if (seq !== logSeq || !isCurrent(target)) return
      logs.value = rows || []
      logsVisible.value = true
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const getJobMoreItems = (row: JobRow): ButtonMoreItem[] => {
    const items: ButtonMoreItem[] = []
    if (hasPerm('sys:job:edit')) {
      items.push({
        key: 'toggle',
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
        label: t('pages.system.job.remove'),
        icon: 'ri:delete-bin-line',
        color: 'var(--el-color-danger)'
      })
    }
    return items
  }

  const handleJobMore = (item: ButtonMoreItem, row: JobRow): void => {
    if (item.key === 'toggle') void changeJob(row, row.status === 1 ? 'disable' : 'enable')
    else if (item.key === 'logs') void showLogs(row)
    else if (item.key === 'remove') void changeJob(row, 'remove')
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

  const instStatus = (s: number): string => {
    const map: Record<number, string> = {
      1: t('pages.system.job.instWaitingDispatch'),
      2: t('pages.system.job.instWaitingReceive'),
      3: t('pages.system.job.instRunning'),
      4: t('pages.system.job.instFailed'),
      5: t('pages.system.job.instSuccess'),
      9: t('pages.system.job.instCanceled'),
      10: t('pages.system.job.instStopped')
    }
    return map[s] || String(s)
  }

  const instTagType = (s: number): 'success' | 'danger' | 'warning' | 'info' => {
    if (s === 5) return 'success'
    if (s === 4) return 'danger'
    if (s === 3) return 'warning'
    return 'info'
  }

  const fmt = (ts: number): string => {
    if (!ts) return '—'
    const formatted = formatTableTime(new Date(ts).toISOString())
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
    flex-wrap: nowrap;
    gap: 6px;
    align-items: center;
    white-space: nowrap;
  }

  .job-row-ops :deep(.el-button + .el-button) {
    margin-left: 0;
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

  .cron-panel {
    width: 100%;
    min-width: 0;
    margin-top: 8px;
    line-height: 1.6;
    overflow-wrap: anywhere;
  }

  .cron-presets {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .cron-presets .el-button {
    margin-left: 0;
  }

  .cron-result {
    margin-top: 8px;
  }

  .cron-valid {
    color: var(--el-color-success-dark-2);
  }

  .cron-invalid {
    color: var(--el-color-danger-dark-2);
  }

  .cron-result ol {
    padding-left: 20px;
    margin: 4px 0 0;
  }
</style>
