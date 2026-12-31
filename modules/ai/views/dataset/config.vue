<template>
  <div class="art-full-height">
    <AiNotFound
      v-if="notFound"
      :what="$t('aiDatasetConfig.what')"
      :id="datasetId"
      back-path="/ai/dataset"
      :back-text="$t('aiDatasetConfig.backToList')"
    />
    <ElCard v-else class="art-table-card" shadow="never">
      <div class="hd">
        <ElButton
          data-gate-ignore="shell"
          :disabled="saving || termSaving"
          @click="$router.back()"
          >{{ $t('aiDatasetConfig.back') }}</ElButton
        >
        <h3 :title="headerTitle">{{ headerTitle }}</h3>
        <ElTag type="info">{{
          t('c5AiRagOps.dataset.selected', { n: selectedTables.length })
        }}</ElTag>
        <ElTag v-if="tablesDirty" type="warning">{{ t('c5AiRagOps.unsaved') }}</ElTag>
        <ElButton
          v-if="tab === 'tables'"
          data-gate-action="edit"
          type="primary"
          :loading="saving"
          :disabled="initializing || loadingSchema || schemaFailed"
          @click="saveTables"
          >{{ $t('aiDatasetConfig.saveTables') }}</ElButton
        >
      </div>
      <ElAlert
        v-if="initFailed"
        :closable="false"
        type="error"
        :title="$t('common.session.loadFailed')"
      >
        <ElButton data-gate-action="query" link @click="initializeTables">{{
          $t('common.session.retry')
        }}</ElButton>
      </ElAlert>
      <ElTabs v-model="tab">
        <ElTabPane :label="$t('aiDatasetConfig.tabTables')" name="tables">
          <ElForm ref="tableFormRef" :model="tableForm" label-width="auto">
            <ElFormItem
              :label="$t('aiDatasetConfig.datasource')"
              prop="datasourceId"
              required
              :error="
                sourceRequired && !tableForm.datasourceId
                  ? t('aiDatasetConfig.datasourceRequired')
                  : ''
              "
            >
              <ElSelect
                v-model="tableForm.datasourceId"
                filterable
                clearable
                :placeholder="$t('aiDatasetConfig.tablePlaceholder')"
                style="width: min(360px, 100%)"
                :disabled="initializing || saving"
                :validate-event="false"
                @change="changeSource"
              >
                <ElOption
                  v-for="item in datasources"
                  :key="item.id"
                  :label="item.name"
                  :value="String(item.id)"
                />
              </ElSelect>
            </ElFormItem>
          </ElForm>
          <ElAlert
            v-if="schemaFailed"
            type="error"
            :closable="false"
            :title="$t('common.session.loadFailed')"
          >
            <ElButton data-gate-action="query" link @click="retrySchema">{{
              $t('common.session.retry')
            }}</ElButton>
          </ElAlert>
          <ElTransfer
            v-loading="loadingSchema || saving"
            :key="tableForm.datasourceId"
            v-model="selectedTables"
            class="ai-dataset-transfer"
            :data="tableOptions"
            filterable
            :titles="[$t('aiDatasetConfig.available'), $t('aiDatasetConfig.selected')]"
          />
          <ElForm style="margin-top: 16px" label-width="auto">
            <ElFormItem :label="$t('aiDatasetConfig.semantics')">
              <ElInput
                v-model="bizDesc"
                :disabled="saving || initializing || loadingSchema || schemaFailed"
                type="textarea"
                :rows="4"
                :placeholder="$t('aiDatasetConfig.semanticsPlaceholder')"
              />
            </ElFormItem>
          </ElForm>
        </ElTabPane>
        <ElTabPane :label="$t('aiDatasetConfig.tabTerms')" name="terms">
          <div class="toolbar">
            <ElButton data-gate-action="edit" type="primary" @click="openTerm()"
              ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
                $t('aiDatasetConfig.addTerm')
              }}</ElButton
            >
            <ElButton data-gate-action="query" @click="loadTerms"
              ><ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{
                $t('aiDatasetConfig.refresh')
              }}</ElButton
            >
          </div>
          <ArtTable :loading="termLoading" :data="terms" :columns="termCols" />
        </ElTabPane>
      </ElTabs>
    </ElCard>
    <ElDialog
      v-model="termVisible"
      :before-close="beforeTermClose"
      :show-close="!termSaving"
      :close-on-press-escape="!termSaving"
      :title="$t('aiDatasetConfig.term')"
      width="min(480px, 94vw)"
      :close-on-click-modal="false"
    >
      <ElTag v-if="termDirty" type="warning">{{ t('c5AiRagOps.unsaved') }}</ElTag>
      <ElForm :disabled="termSaving" :model="termForm" label-width="auto">
        <ElFormItem :label="$t('aiDatasetConfig.term')" required
          ><ElInput v-model="termForm.name"
        /></ElFormItem>
        <ElFormItem :label="$t('aiDatasetConfig.definition')" required
          ><ElInput v-model="termForm.content" type="textarea" :rows="3"
        /></ElFormItem>
      </ElForm>
      <template #footer>
        <ElButton data-gate-ignore="shell" :disabled="termSaving" @click="cancelTerm">{{
          $t('aiDatasetConfig.cancel')
        }}</ElButton>
        <ElButton data-gate-action="edit" type="primary" :loading="termSaving" @click="saveTerm">{{
          $t('aiDatasetConfig.save')
        }}</ElButton>
      </template>
    </ElDialog>
  </div>
</template>
<script setup lang="ts">
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import { useI18n } from 'vue-i18n'
  import type { ColumnOption } from '@/types/component'
  import { useDatasetSchema } from './useDatasetSchema'
  import { computed, h, onMounted, reactive, ref, toRef } from 'vue'
  import AiNotFound from '../shared/AiNotFound.vue'
  import { onBeforeRouteLeave, useRoute } from 'vue-router'
  import { ElButton, ElMessage, ElMessageBox, type FormInstance } from 'element-plus'
  import {
    fetchAiDatasetDetail,
    fetchAiDatasourcePage,
    fetchAiTerminologyPage,
    fetchDatasetTables,
    fetchRemoveAiTerminology,
    fetchSaveAiTerminology,
    fetchSaveDatasetTables
  } from '../../api'
  defineOptions({ name: 'AiDatasetConfig' })
  const { t } = useI18n()
  /** id 不存在或已删除时只显示占位与返回入口 */
  const notFound = ref(false)
  const datasetName = ref('')
  const route = useRoute()
  const datasetId = computed(() => route.params.id as string)
  const headerTitle = computed(() =>
    datasetName.value
      ? t('aiDatasetConfig.titleNamed', { name: datasetName.value })
      : t('aiDatasetConfig.title', { id: datasetId.value })
  )
  const tab = ref('tables')
  const saving = ref(false)
  const initializing = ref(true)
  const initFailed = ref(false)
  const datasources = ref<{ id: string | number; name?: string }[]>([])
  const tableFormRef = ref<FormInstance>()
  const tableForm = reactive({ datasourceId: '' })
  const sourceRequired = ref(false)
  function changeSource() {
    initialSchemaPending = false
    sourceRequired.value = !tableForm.datasourceId
    tableFormRef.value?.clearValidate('datasourceId')
    void loadSchema()
  }
  const {
    selectedTables,
    tableOptions,
    bizDesc,
    loadingSchema,
    schemaFailed,
    canSave,
    loadSchema
  } = useDatasetSchema(toRef(tableForm, 'datasourceId'))
  const termLoading = ref(false)
  function tableSnapshot() {
    return JSON.stringify([
      tableForm.datasourceId || '',
      [...selectedTables.value].sort(),
      bizDesc.value
    ])
  }
  const baseline = ref('')
  let initialSchemaPending = false
  async function retrySchema() {
    await loadSchema()
    if (initialSchemaPending && !schemaFailed.value && !loadingSchema.value) {
      baseline.value = tableSnapshot()
      initialSchemaPending = false
    }
  }
  const tablesDirty = computed(() => !!baseline.value && baseline.value !== tableSnapshot())
  type Term = { id?: string | number; datasetId?: string; name?: string; content?: string }
  const terms = ref<Term[]>([])
  const termVisible = ref(false)
  const termForm = reactive<Term & Record<string, unknown>>({})
  const termSaving = ref(false)
  const termBaseline = ref('')
  const termSnapshot = () => JSON.stringify([termForm.name ?? '', termForm.content ?? ''])
  const termDirty = computed(() => termVisible.value && termBaseline.value !== termSnapshot())
  let confirming = false
  async function confirmDiscard() {
    if (confirming) return false
    confirming = true
    try {
      await ElMessageBox.confirm(t('c5AiRagOps.discard'), t('c5AiRagOps.unsaved'), {
        type: 'warning'
      })
      return true
    } catch {
      return false
    } finally {
      confirming = false
    }
  }
  onBeforeRouteLeave(async () => {
    if (saving.value || termSaving.value) return false
    return (!tablesDirty.value && !termDirty.value) || (await confirmDiscard())
  })
  async function beforeTermClose(done: () => void) {
    if (termSaving.value) return
    if (!termDirty.value || (await confirmDiscard())) done()
  }
  function cancelTerm() {
    void beforeTermClose(() => {
      termVisible.value = false
    })
  }
  const termCols = computed<ColumnOption[]>(() => [
    { prop: 'name', label: t('aiDatasetConfig.term'), minWidth: 140, fixed: 'left' },
    { prop: 'content', label: t('aiDatasetConfig.definition'), minWidth: 200 },
    {
      prop: 'operation',
      label: t('aiDatasetConfig.colActions'),
      width: 172,
      fixed: 'right',
      formatter: (row: Term) =>
        h('div', { class: 'ops' }, [
          h(
            ElButton,
            {
              'data-gate-action': 'edit',
              link: true,
              type: 'primary',
              size: 'small',
              onClick: () => openTerm(row)
            },
            () => [
              h(ArtSvgIcon, { icon: 'ri:edit-line', class: 'btn-icon' }),
              t('aiDatasetConfig.edit')
            ]
          ),
          h(
            ElButton,
            {
              'data-gate-action': 'delete',
              link: true,
              type: 'danger',
              size: 'small',
              onClick: () => rmTerm(row)
            },
            () => [
              h(ArtSvgIcon, { icon: 'ri:delete-bin-line', class: 'btn-icon' }),
              t('aiDatasetConfig.delete')
            ]
          )
        ])
    }
  ])
  async function loadDatasources() {
    const res = await fetchAiDatasourcePage({ pageNum: 1, pageSize: 100 })
    datasources.value = res?.records ?? []
  }
  async function load() {
    const cfg = await fetchDatasetTables(datasetId.value)
    tableForm.datasourceId = cfg?.datasourceId != null ? String(cfg.datasourceId) : ''
    await loadSchema({ tables: cfg?.tables || cfg?.selected || [], bizDesc: cfg?.bizDesc || '' })
    initialSchemaPending = schemaFailed.value
    baseline.value = tableSnapshot()
    initializing.value = false
  }
  async function saveTables() {
    sourceRequired.value = !tableForm.datasourceId
    if (sourceRequired.value) return
    if (!canSave.value || saving.value || initializing.value) return
    saving.value = true
    try {
      const snapshot = tableSnapshot()
      await fetchSaveDatasetTables({
        id: datasetId.value,
        datasourceId: tableForm.datasourceId,
        tables: [...selectedTables.value],
        bizDesc: bizDesc.value
      })
      baseline.value = snapshot
    } finally {
      saving.value = false
    }
  }
  async function loadTerms() {
    termLoading.value = true
    try {
      const res = await fetchAiTerminologyPage({ datasetId: datasetId.value })
      terms.value = Array.isArray(res) ? res : []
    } finally {
      termLoading.value = false
    }
  }
  function openTerm(row?: Term) {
    if (termSaving.value) return
    for (const key of Object.keys(termForm)) delete termForm[key]
    Object.assign(termForm, row ?? { datasetId: datasetId.value })
    termBaseline.value = termSnapshot()
    termVisible.value = true
  }
  async function saveTerm() {
    if (termSaving.value || confirming) return
    if (!termForm.name?.trim() || !termForm.content?.trim()) {
      ElMessage.warning(t('c5AiRagOps.dataset.termRequired'))
      return
    }
    termSaving.value = true
    try {
      await fetchSaveAiTerminology({ ...termForm, datasetId: datasetId.value })
    } catch {
      return
    } finally {
      termSaving.value = false
    }
    termVisible.value = false
    await loadTerms()
  }
  async function rmTerm(row: Term) {
    if (row.id == null) return
    try {
      await ElMessageBox.confirm(
        t('aiDatasetConfig.removeConfirm', { name: row.name || '' }),
        t('aiDatasetConfig.confirmTitle')
      )
    } catch {
      return
    }
    try {
      await fetchRemoveAiTerminology(datasetId.value, row.id)
    } catch {
      return
    }
    await loadTerms()
  }
  onMounted(async () => {
    if (!/^\d{1,19}$/.test(String(datasetId.value || ''))) {
      notFound.value = true
      return
    }
    try {
      const detail = await fetchAiDatasetDetail(datasetId.value, { showErrorMessage: false })
      if (!detail?.id) {
        notFound.value = true
        return
      }
      datasetName.value = detail.name || ''
    } catch {
      notFound.value = true
      return
    }
    await initializeTables()
  })
  async function initializeTables() {
    initializing.value = true
    initFailed.value = false
    try {
      await loadDatasources()
      await load()
    } catch {
      initFailed.value = true
      return
    }
    await loadTerms().catch(() => {
      /* 请求层提示术语加载失败 */
    })
  }
</script>
<style scoped>
  .hd {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin-bottom: 12px;
  }

  .hd h3 {
    flex: 1;
    min-width: 0;
    margin: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: 16px;
    white-space: nowrap;
  }

  .hd :deep(.el-button) {
    flex-shrink: 0;
  }

  .hd :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .ai-dataset-transfer {
    width: 100%;
  }

  .toolbar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin-bottom: 12px;
  }

  .toolbar :deep(.el-button + .el-button),
  :deep(.ops .el-button + .el-button) {
    margin-left: 0;
  }

  :deep(.ops) {
    display: flex;
    flex-wrap: nowrap;
    gap: 4px;
    align-items: center;
  }

  @media (width <= 640px) {
    .hd h3 {
      flex: 1 1 calc(100% - 110px);
    }

    .hd :deep(.el-tag) {
      max-width: 100%;
    }

    .hd :deep(.el-button) {
      max-width: 100%;
    }

    .ai-dataset-transfer {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .ai-dataset-transfer :deep(.el-transfer-panel) {
      width: 100%;
    }

    .ai-dataset-transfer :deep(.el-transfer__buttons) {
      display: flex;
      gap: 12px;
      justify-content: center;
      padding: 0;
    }

    .ai-dataset-transfer :deep(.el-transfer__button) {
      margin-left: 0;
    }
  }
</style>
