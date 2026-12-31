<template>
  <div class="art-card-page art-full-height">
    <ElCard class="art-table-card" shadow="never">
      <div class="art-page-toolbar">
        <div class="art-page-toolbar__left">
          <ElInput
            v-model="keyword"
            clearable
            :placeholder="$t('aiVector.searchPlaceholder')"
            style="width: 220px"
            @keyup.enter="onSearch"
            @clear="onSearch"
          />
          <ElButton data-gate-action="query" @click="onSearch"
            ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
              $t('aiVector.search')
            }}</ElButton
          >
          <ElButton data-gate-action="query" @click="onReset"
            ><ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{
              $t('common.reset')
            }}</ElButton
          >
        </div>
        <div class="art-page-toolbar__right">
          <ElButton data-gate-action="edit" type="primary" @click="openEdit()"
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{ $t('aiVector.create') }}</ElButton
          >
        </div>
      </div>
      <AiLoadError v-if="failed" :loading="loading" @retry="reload" />
      <div v-else v-loading="loading" class="art-card-grid">
        <div v-for="{ row, outcome } in cards" :key="row.id" class="art-resource-card">
          <div class="art-resource-card__head">
            <div class="art-resource-card__icon">
              <ArtSvgIcon icon="ri:database-2-line" />
            </div>
            <div class="art-resource-card__title-wrap">
              <div class="art-resource-card__title" :title="row.name">{{ row.name }}</div>
              <div class="art-resource-card__tags">
                <ElTag v-if="row.builtinFlag === 1" size="small" type="primary" effect="light">{{
                  $t('aiVector.builtin')
                }}</ElTag>
                <ElTag size="small" type="info" effect="light">{{
                  typeLabel(row.storeType || row.type)
                }}</ElTag>
              </div>
            </div>
          </div>
          <div v-if="row.remark" class="art-resource-card__desc" :title="row.remark">
            {{ row.remark }}
          </div>
          <div class="art-resource-card__meta">
            <span
              v-if="endpointOf(row)"
              class="art-resource-card__meta-item font-mono-code"
              :title="endpointOf(row)"
            >
              <ArtSvgIcon icon="ri:database-2-line" />
              <span>{{ endpointOf(row) }}</span>
            </span>
            <span class="art-resource-card__meta-item tabular-nums">
              <ArtSvgIcon icon="ri:table-line" />
              <span>{{ $t('aiVector.dimensions') }} {{ row.dimensions || '-' }}</span>
            </span>
          </div>
          <div class="diagnostic" aria-live="polite">
            <template v-if="outcome">
              <ElTag :type="outcome.success ? 'success' : 'danger'" size="small">{{
                statusText(outcome)
              }}</ElTag>
              <span>{{ diagnostic(outcome) }}</span>
            </template>
            <span v-else>{{ t('c5AiRagOps.connection.untested') }}</span>
          </div>
          <div class="art-resource-card__footer">
            <ElButton
              data-gate-action="edit"
              link
              type="primary"
              :disabled="busy(row.id)"
              @click="openEdit(row)"
              ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                $t('aiVector.edit')
              }}</ElButton
            >
            <ElButton
              data-gate-action="query"
              link
              :loading="testingIds.has(row.id)"
              :disabled="busy(row.id)"
              @click="test(row)"
              ><ArtSvgIcon icon="ri:flashlight-line" class="btn-icon" />{{
                $t('aiVector.testConnection')
              }}</ElButton
            >
            <ElButton
              data-gate-action="delete"
              class="card-action-danger"
              link
              type="danger"
              :loading="removingIds.has(row.id)"
              :disabled="row.builtinFlag === 1 || busy(row.id)"
              @click="remove(row)"
              ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                $t('aiVector.delete')
              }}</ElButton
            >
          </div>
        </div>
        <ArtEmptyState scene="empty-ai" v-if="!loading && !records.length" :description="emptyText">
          <template v-if="!searched" #actions>
            <ElButton data-gate-action="edit" type="primary" @click="openEdit()"
              ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
                $t('aiVector.create')
              }}</ElButton
            >
          </template>
        </ArtEmptyState>
      </div>
      <div v-if="!failed && total > 0" class="art-card-page__pager">
        <ElPagination
          v-model:current-page="pageNum"
          :page-size="pageSize"
          :total="total"
          layout="total, prev, pager, next"
          @current-change="reload"
        />
      </div>
    </ElCard>
    <ElDialog
      v-model="visible"
      :before-close="beforeClose"
      :show-close="!saving"
      :close-on-press-escape="!saving"
      class="ai-vector-dialog"
      :title="form.id ? $t('aiForm.editVector') : $t('aiForm.newVector')"
      width="min(560px, 94vw)"
      :close-on-click-modal="false"
    >
      <ElTag v-if="dirty" type="warning" class="dirty-tag">{{ t('c5AiRagOps.unsaved') }}</ElTag>
      <ElForm :disabled="saving" ref="formRef" :model="form" label-width="auto">
        <ElFormItem :label="$t('aiForm.name')" prop="name" :rules="requiredRule($t('aiForm.name'))">
          <ElInput v-model="form.name" maxlength="64" :placeholder="$t('aiForm.phListName')" />
        </ElFormItem>
        <ElFormItem
          :label="$t('aiForm.type')"
          prop="storeType"
          :rules="requiredRule($t('aiForm.type'), true)"
        >
          <ElSelect v-model="form.storeType" style="width: 100%">
            <ElOption label="PgVector" value="pgvector" />
            <ElOption label="Milvus" value="milvus" />
            <ElOption :label="$t('aiForm.optCustom')" value="custom" />
          </ElSelect>
        </ElFormItem>
        <ElFormItem
          :label="$t('aiForm.connUrl')"
          prop="url"
          :rules="requiredRule($t('aiForm.connUrl'))"
        >
          <ElInput v-model="form.url" :placeholder="$t('aiForm.phJdbc')" />
        </ElFormItem>
        <ElFormItem :label="$t('aiForm.dim')"
          ><ElInputNumber
            v-model="form.dimensions"
            :min="1"
            controls-position="right"
            class="w-full"
            style="width: 100%"
        /></ElFormItem>
        <ElFormItem :label="$t('aiForm.remark')"><ElInput v-model="form.remark" /></ElFormItem>
      </ElForm>
      <template #footer>
        <ElButton data-gate-ignore="shell" :disabled="saving" @click="cancel">{{
          $t('aiForm.cancel')
        }}</ElButton>
        <ElButton data-gate-action="edit" type="primary" :loading="saving" @click="save">{{
          $t('aiForm.save')
        }}</ElButton>
      </template>
    </ElDialog>
  </div>
</template>
<script setup lang="ts">
  import AiLoadError from '../datasource/AiLoadError.vue'
  import { useLatestRequest } from '../datasource/useLatestRequest'
  import { useConnectionOps } from '../datasource/useConnectionOps'
  import type { VectorRow } from './vectorOps'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { useI18n } from 'vue-i18n'
  import type { FormInstance } from 'element-plus'
  import { requiredRule } from '../shared/formRules'
  import { computed, onBeforeMount, reactive, ref, nextTick } from 'vue'
  import {
    fetchAiVectorPage,
    fetchRemoveAiVector,
    fetchSaveAiVector,
    fetchTestAiVector
  } from '../../api'
  defineOptions({ name: 'AiVector' })
  const { t } = useI18n()
  const formRef = ref<FormInstance>()
  const TYPE_LABEL: Record<string, string> = {
    pgvector: 'PgVector',
    milvus: 'Milvus',
    custom: ''
  }
  const keyword = ref('')
  const searched = ref(false)
  const list = useLatestRequest()
  const { loading, failed } = list
  const records = ref<VectorRow[]>([])
  const pageNum = ref(1)
  const pageSize = ref(12)
  const total = ref(0)
  const visible = ref(false)
  const form = reactive<Partial<VectorRow>>({})
  const {
    testingIds,
    removingIds,
    outcomes,
    saving,
    dirty,
    confirming,
    submit,
    busy,
    resetForm,
    beforeClose,
    clearOutcome,
    invalidateTests,
    runTest,
    runRemove,
    statusText,
    diagnostic
  } = useConnectionOps(form, ['name', 'storeType', 'url', 'dimensions', 'remark'])
  function cancel() {
    void beforeClose(() => {
      visible.value = false
    })
  }
  const cards = computed(() => records.value.map((row) => ({ row, outcome: outcomes.get(row.id) })))
  const emptyText = computed(() =>
    searched.value ? t('aiVector.emptySearched') : t('aiVector.empty')
  )
  function endpointOf(row: VectorRow) {
    return String(row.host || row.url || '').trim()
  }
  function typeLabel(type?: string) {
    if (type === 'custom') return t('aiVector.typeCustom')
    return TYPE_LABEL[type || ''] || type || ''
  }
  function onSearch() {
    pageNum.value = 1
    void reload()
  }
  function onReset() {
    keyword.value = ''
    pageNum.value = 1
    void reload()
  }
  let lastQuery = ''
  async function reload() {
    const name = keyword.value.trim()
    const query = JSON.stringify([name, pageNum.value, pageSize.value])
    if (query !== lastQuery) invalidateTests()
    lastQuery = query
    searched.value = name.length > 0
    return list.load(
      () =>
        fetchAiVectorPage({
          pageNum: pageNum.value,
          pageSize: pageSize.value,
          name: name || undefined
        }),
      (res) => {
        records.value = (res?.records ?? []).map((row) => ({
          ...row,
          name: row.name || String(row.id)
        }))
        total.value = res?.totalRow ?? res?.total ?? 0
      }
    )
  }
  function openEdit(row?: VectorRow) {
    if (visible.value || confirming.value || saving.value || (row && busy(row.id))) return
    resetForm(row ? { ...row } : { storeType: 'pgvector', dimensions: 1536 })
    visible.value = true
    nextTick(() => formRef.value?.clearValidate())
  }
  function save() {
    if (!visible.value) return
    return submit(
      () => formRef.value?.validate(),
      () =>
        fetchSaveAiVector({
          id: form.id,
          name: form.name,
          storeType: form.storeType,
          url: form.url,
          dimensions: form.dimensions,
          remark: form.remark
        }),
      () => {
        clearOutcome(form.id)
        visible.value = false
        void reload()
      }
    )
  }
  function test(row: VectorRow) {
    return runTest(row, () => fetchTestAiVector(row.id))
  }
  function remove(row: VectorRow) {
    if (row.builtinFlag === 1) return
    return runRemove(
      row.id,
      t('aiVector.removeConfirm', { name: row.name || t('aiVector.thisStore') }),
      t('aiVector.confirmTitle'),
      () => fetchRemoveAiVector(row.id),
      reload
    )
  }
  onBeforeMount(reload)
</script>
<style scoped>
  .dirty-tag {
    margin-bottom: 12px;
  }

  .diagnostic {
    display: grid;
    gap: 4px;
    justify-items: start;
    font-size: 12px;
    color: var(--el-text-color-regular);
    overflow-wrap: anywhere;
  }

  .art-resource-card .art-resource-card__footer .card-action-danger.el-button {
    margin-left: auto;
  }

  @media (width <= 640px) {
    .art-page-toolbar,
    .art-page-toolbar__left,
    .art-resource-card__footer {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      min-width: 0;
    }

    .art-page-toolbar__left :deep(.el-input) {
      max-width: 100%;
    }

    .art-page-toolbar :deep(.el-button) {
      margin-left: 0;
    }
  }
</style>
