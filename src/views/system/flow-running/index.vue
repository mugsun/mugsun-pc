<!-- 运行中的流程：挂起、恢复，或填写原因后终止 -->
<template>
  <div class="flow-running-page art-full-height">
    <ElCard class="art-table-card">
      <div class="toolbar">
        <ElInput
          v-model="instanceId"
          clearable
          class="id-input"
          :placeholder="$t('pages.system.flowRunning.instancePlaceholder')"
          @keyup.enter="load"
        />
        <ElInput
          v-model="flowCode"
          clearable
          class="code-input"
          :placeholder="$t('pages.system.flowRunning.flowCodePlaceholder')"
          @keyup.enter="load"
        />
        <ElButton data-gate-action="query" @click="load"
          ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
            $t('pages.system.flowRunning.search')
          }}</ElButton
        >
        <ElButton data-gate-action="query" @click="reset">{{
          $t('pages.system.flowRunning.reset')
        }}</ElButton>
      </div>
      <ElAlert
        v-if="!loading && rows.length === 0"
        type="info"
        :closable="false"
        :title="$t('pages.system.flowRunning.empty')"
      />
      <div class="running-table-wrap">
        <ElTable v-loading="loading" :data="rows" height="100%">
          <template v-if="loading" #empty><span aria-hidden="true" /></template>
          <ElTableColumn
            type="index"
            :label="$t('table.column.index')"
            width="64"
            :fixed="fixedLeft"
          />
          <ElTableColumn
            prop="flowName"
            :label="$t('pages.system.flowRunning.flow')"
            min-width="140"
            show-overflow-tooltip
            :fixed="fixedLeft"
          />
          <ElTableColumn
            prop="businessId"
            :label="$t('pages.system.flowRunning.businessId')"
            min-width="150"
            class-name="font-mono-code"
            show-overflow-tooltip
          />
          <ElTableColumn
            prop="nodeName"
            :label="$t('pages.system.flowRunning.node')"
            min-width="120"
            show-overflow-tooltip
          />
          <ElTableColumn :label="$t('pages.system.flowRunning.activity')" width="100">
            <template #default="{ row }">
              <ElTag :type="row.activityStatus === 0 ? 'warning' : 'success'">
                {{
                  row.activityStatus === 0
                    ? $t('pages.system.flowRunning.suspended')
                    : $t('pages.system.flowRunning.active')
                }}
              </ElTag>
            </template>
          </ElTableColumn>
          <ElTableColumn
            prop="createTime"
            :label="$t('pages.system.flowRunning.time')"
            width="176"
            class-name="tabular-nums"
          >
            <template #default="{ row }">{{ formatTableTime(row.createTime) }}</template>
          </ElTableColumn>
          <ElTableColumn :label="$t('table.column.operation')" width="220" :fixed="fixedRight">
            <template #default="{ row }">
              <ElButton
                data-gate-action="edit"
                v-if="row.activityStatus !== 0"
                v-perm="'sys:flow:running:active'"
                link
                type="warning"
                @click="suspend(row as FlowTask)"
                ><ArtSvgIcon icon="ri:time-line" class="btn-icon" />{{
                  $t('pages.system.flowRunning.suspend')
                }}</ElButton
              >
              <ElButton
                data-gate-action="edit"
                v-else
                v-perm="'sys:flow:running:active'"
                link
                type="primary"
                @click="resume(row as FlowTask)"
                ><ArtSvgIcon icon="ri:play-circle-line" class="btn-icon" />{{
                  $t('pages.system.flowRunning.resume')
                }}</ElButton
              >
              <ElButton
                data-gate-action="delete"
                v-perm="'sys:flow:running:terminate'"
                link
                type="danger"
                @click="openStop(row as FlowTask)"
                ><ArtSvgIcon icon="ri:close-circle-line" class="btn-icon" />{{
                  $t('pages.system.flowRunning.terminate')
                }}</ElButton
              >
            </template>
          </ElTableColumn>
        </ElTable>
      </div>
    </ElCard>

    <ElDialog
      v-model="visible"
      :title="$t('pages.system.flowRunning.terminate')"
      width="min(420px, 94vw)"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
    >
      <ElForm ref="formRef" :model="form" :rules="rules" label-width="90px">
        <ElFormItem :label="$t('pages.system.flowRunning.reason')" prop="reason">
          <ElInput
            v-model="form.reason"
            type="textarea"
            :rows="3"
            :placeholder="$t('pages.system.flowRunning.reasonPlaceholder')"
          />
        </ElFormItem>
      </ElForm>
      <template #footer>
        <ElButton data-gate-ignore="shell" @click="visible = false">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton
          data-gate-action="delete"
          v-perm="'sys:flow:running:terminate'"
          type="primary"
          :loading="saving"
          @click="stop"
          >{{ $t('common.confirm') }}</ElButton
        >
      </template>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import type { FlowTask } from '@/api/system-manage'
  import {
    computed,
    onActivated,
    onBeforeUnmount,
    onDeactivated,
    onMounted,
    reactive,
    ref,
    watch
  } from 'vue'
  import { createFlowActionLock } from '../flow-center/composables/createFlowActionLock'
  import { useWindowSize } from '@vueuse/core'
  import type { FormInstance, FormRules } from 'element-plus'
  import { ElMessage } from 'element-plus'
  import { formatTableTime } from '@/utils/date'
  import {
    fetchFlowRunning,
    fetchResumeRunningFlow,
    fetchStopRunningFlow,
    fetchSuspendRunningFlow
  } from '@/api/system-manage'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'FlowRunning' })

  const { t } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const fixedLeft = computed(() => (viewportWidth.value >= 768 ? 'left' : false))
  const fixedRight = computed(() => (viewportWidth.value >= 768 ? 'right' : false))
  const instanceId = ref('')
  const flowCode = ref('')
  const rows = ref<FlowTask[]>([])
  const loading = ref(true)
  const visible = ref(false)
  const saving = ref(false)
  const currentId = ref('')
  const formRef = ref<FormInstance>()
  const form = reactive({ reason: '' })
  const rules = computed<FormRules>(() => ({
    reason: [
      { required: true, message: t('pages.system.flowRunning.reasonPlaceholder'), trigger: 'blur' }
    ]
  }))

  const lockInstance = createFlowActionLock()
  let active = true
  let pageSeq = 0
  let loadSeq = 0
  let stopSeq = 0
  watch(
    visible,
    () => {
      stopSeq++
      saving.value = false
    },
    { flush: 'sync' }
  )

  async function load() {
    if (!active) return
    const cleanId = instanceId.value.trim()
    if (cleanId && !/^\d{1,20}$/.test(cleanId)) {
      ElMessage.warning(t('pages.system.flowRunning.instancePlaceholder'))
      return
    }
    const seq = ++loadSeq
    loading.value = true
    try {
      const result = await fetchFlowRunning({
        instanceId: cleanId || undefined,
        flowCode: flowCode.value.trim() || undefined
      })
      if (seq === loadSeq) rows.value = result || []
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      if (seq === loadSeq) loading.value = false
    }
  }

  function reset() {
    instanceId.value = ''
    flowCode.value = ''
    load()
  }

  async function changeActivity(row: FlowTask, suspend: boolean) {
    if (!active) return
    const id = String(row.instanceId)
    const release = lockInstance(id)
    if (!release) return
    const seq = pageSeq
    try {
      if (suspend) await fetchSuspendRunningFlow(id)
      else await fetchResumeRunningFlow(id)
      if (seq !== pageSeq) return
      ElMessage.success(
        suspend ? t('pages.system.flowRunning.suspendedOk') : t('pages.system.flowRunning.resumed')
      )
      await load()
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      release()
    }
  }

  const suspend = (row: FlowTask) => changeActivity(row, true)
  const resume = (row: FlowTask) => changeActivity(row, false)

  function openStop(row: FlowTask) {
    if (!active || saving.value) return
    currentId.value = String(row.instanceId)
    form.reason = ''
    visible.value = true
  }

  async function stop() {
    if (!active || !visible.value || !formRef.value || saving.value) return
    const id = currentId.value
    const seq = stopSeq
    const ticket = lockInstance.prepare(id, () => seq === stopSeq)
    if (!ticket) return
    saving.value = true
    try {
      const valid = await formRef.value.validate()
      if (!valid || !ticket.begin()) return
      await fetchStopRunningFlow(id, form.reason)
      if (seq === stopSeq) {
        visible.value = false
        ElMessage.success(t('pages.system.flowRunning.terminated'))
      }
      await load()
    } catch {
      /* 表单或请求层已提供反馈 */
    } finally {
      ticket.release()
      if (seq === stopSeq) saving.value = false
    }
  }

  onMounted(load)
  function invalidate() {
    active = false
    pageSeq++
    loadSeq++
    stopSeq++
    loading.value = false
    visible.value = false
  }
  onBeforeUnmount(invalidate)
  onDeactivated(invalidate)
  onActivated(() => {
    if (active) return
    active = true
    void load()
  })
</script>

<style scoped>
  .art-table-card :deep(.el-card__body) {
    display: flex;
    flex-direction: column;
  }

  .toolbar {
    display: flex;
    flex-shrink: 0;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin-bottom: 12px;
  }

  .toolbar :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .id-input,
  .code-input {
    width: min(200px, 100%);
  }

  .running-table-wrap {
    flex: 1;
    min-height: 0;
  }

  .art-table-card :deep(.el-alert) {
    flex-shrink: 0;
    margin-bottom: 12px;
  }
</style>
