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
        <ElButton data-gate-action="edit" type="primary" :loading="saving" @click="stop">{{
          $t('common.confirm')
        }}</ElButton>
      </template>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import type { FlowTask } from '@/api/system-manage'
  import { computed, onDeactivated, onMounted, reactive, ref } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import type { FormInstance, FormRules } from 'element-plus'
  import { ElMessage, ElMessageBox } from 'element-plus'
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
  const loading = ref(false)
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

  async function load() {
    const cleanId = instanceId.value.trim()
    if (cleanId && !/^\d{1,20}$/.test(cleanId)) {
      ElMessage.warning(t('pages.system.flowRunning.instancePlaceholder'))
      return
    }
    loading.value = true
    try {
      rows.value =
        (await fetchFlowRunning({
          instanceId: cleanId || undefined,
          flowCode: flowCode.value.trim() || undefined
        })) || []
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      loading.value = false
    }
  }

  function reset() {
    instanceId.value = ''
    flowCode.value = ''
    load()
  }

  async function suspend(row: FlowTask) {
    try {
      await fetchSuspendRunningFlow(String(row.instanceId))
      ElMessage.success(t('pages.system.flowRunning.suspendedOk'))
      await load()
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  async function resume(row: FlowTask) {
    try {
      await fetchResumeRunningFlow(String(row.instanceId))
      ElMessage.success(t('pages.system.flowRunning.resumed'))
      await load()
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  function openStop(row: FlowTask) {
    currentId.value = String(row.instanceId)
    form.reason = ''
    visible.value = true
  }

  async function stop() {
    if (!formRef.value || saving.value) return
    await formRef.value.validate(async (valid) => {
      if (!valid) return
      saving.value = true
      try {
        await fetchStopRunningFlow(currentId.value, form.reason)
        visible.value = false
        ElMessage.success(t('pages.system.flowRunning.terminated'))
        await load()
      } catch {
        /* http 拦截器已弹错 */
      } finally {
        saving.value = false
      }
    })
  }

  onMounted(load)
  onDeactivated(() => {
    visible.value = false
    ElMessageBox.close()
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
