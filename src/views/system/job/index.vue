<!-- 定时任务管理页（对接后端 /system/job，代理 PowerJob） -->
<template>
  <div class="job-page art-full-height">
    <ElCard class="art-table-card">
      <div class="job-toolbar">
        <div class="job-filters">
          <ElSelect
            v-if="servers.length"
            v-model="serverId"
            class="job-server-select"
            @change="loadData"
          >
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
            <span>{{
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
                  @click="run(row)"
                  ><ArtSvgIcon icon="ri:play-circle-line" class="btn-icon" />{{
                    $t('pages.system.job.runNow')
                  }}</ElButton
                >
                <ElButton
                  data-gate-action="edit"
                  v-perm="'sys:job:save'"
                  link
                  type="primary"
                  @click="showDialog(row)"
                  ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                    $t('pages.system.job.edit')
                  }}</ElButton
                >
                <ArtButtonMore
                  :list="getJobMoreItems(row)"
                  @click="(item) => handleJobMore(item, row)"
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
      <ElForm ref="formRef" :model="form" :rules="rules" label-width="auto">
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
        <ElFormItem v-if="form.timeExpressionType === 'CRON'" label="CRON" prop="timeExpression">
          <ElInput
            v-model="form.timeExpression"
            :placeholder="$t('pages.system.job.cronPlaceholder')"
          />
        </ElFormItem>
      </ElForm>
      <template #footer>
        <ElButton data-gate-ignore="shell" @click="dialogVisible = false">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton data-gate-action="edit" type="primary" :loading="saving" @click="submit">{{
          $t('table.form.submit')
        }}</ElButton>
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
  import { computed, ref, reactive, onMounted, onDeactivated } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import type { FormInstance, FormRules } from 'element-plus'
  import {
    fetchJobList,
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

  const tableData = ref<any[]>([])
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
    loading.value = true
    loadError.value = ''
    try {
      tableData.value =
        (await fetchJobList(serverId.value || undefined, keyword.value.trim() || undefined)) || []
    } catch (e: any) {
      tableData.value = []
      loadError.value = e?.message || t('pages.system.jobServer.defaultHint')
    } finally {
      loading.value = false
    }
  }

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
    loadData()
    loadProcessors()
  })

  const closeDialogs = (): void => {
    dialogVisible.value = false
    logsVisible.value = false
  }

  const showDialog = (row?: any): void => {
    closeDialogs()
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
    if (!formRef.value || saving.value) return
    await formRef.value.validate(async (valid) => {
      if (!valid) return
      saving.value = true
      try {
        await fetchSaveJob({ ...form, serverId: serverId.value || undefined })
        dialogVisible.value = false
        loadData()
      } catch {
        /* http 拦截器已弹错 */
      } finally {
        saving.value = false
      }
    })
  }

  const run = async (row: any): Promise<void> => {
    try {
      await fetchRunJob(row.id, serverId.value || undefined)
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const toggle = async (row: any): Promise<void> => {
    if (row.status === 1) {
      try {
        await ElMessageBox.confirm(
          t('pages.system.job.disableConfirm', { name: row.jobName }),
          t('pages.system.job.disableTitle'),
          { type: 'warning' }
        )
      } catch {
        return
      }
      try {
        await fetchDisableJob(row.id, serverId.value || undefined)
      } catch {
        return
      }
    } else {
      try {
        await fetchEnableJob(row.id, serverId.value || undefined)
      } catch {
        return
      }
    }
    loadData()
  }

  const remove = (row: any): void => {
    ElMessageBox.confirm(
      t('pages.system.job.removeConfirm', { name: row.jobName }),
      t('pages.system.job.removeTitle'),
      {
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel'),
        type: 'warning'
      }
    )
      .then(async () => {
        await fetchDeleteJob(row.id, serverId.value || undefined)
        loadData()
      })
      .catch(() => {})
  }

  const showLogs = async (row: any): Promise<void> => {
    dialogVisible.value = false
    try {
      logs.value = (await fetchJobInstances(row.id, serverId.value || undefined)) || []
      logsVisible.value = true
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const getJobMoreItems = (row: any): ButtonMoreItem[] => {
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

  const handleJobMore = (item: ButtonMoreItem, row: any): void => {
    if (item.key === 'toggle') void toggle(row)
    else if (item.key === 'logs') void showLogs(row)
    else if (item.key === 'remove') remove(row)
  }

  onDeactivated(closeDialogs)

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
    width: 280px;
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
