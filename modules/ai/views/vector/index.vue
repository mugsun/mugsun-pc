<template>
  <div class="ai-crud-page art-full-height">
    <ElCard class="art-table-card" shadow="never">
      <div class="toolbar">
        <ElInput
          v-model="keyword"
          clearable
          :placeholder="$t('aiVector.searchPlaceholder')"
          style="width: 200px"
          @keyup.enter="onSearch"
          @clear="onSearch"
        />
        <ElButton data-gate-action="query" @click="onSearch">{{ $t('aiVector.search') }}</ElButton>
        <ElButton data-gate-action="query" @click="onReset">{{ $t('common.reset') }}</ElButton>
        <ElButton data-gate-action="edit" type="primary" @click="openEdit()"
          ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{ $t('aiVector.create') }}</ElButton
        >
      </div>
      <div v-loading="loading" class="card-grid">
        <ElCard v-for="row in records" :key="row.id" shadow="hover">
          <div class="title"
            >{{ row.name }}
            <ElTag v-if="row.builtinFlag === 1" size="small">{{ $t('aiVector.builtin') }}</ElTag>
            <ElTag size="small" effect="plain">{{ typeLabel(row.storeType || row.type) }}</ElTag>
          </div>
          <div class="meta"
            >{{ row.host || row.url || '-' }} · {{ $t('aiVector.dimensions') }}
            {{ row.dimensions || '-' }}</div
          >
          <div class="ops">
            <ElButton data-gate-action="edit" link type="primary" @click="openEdit(row)">{{
              $t('aiVector.edit')
            }}</ElButton>
            <ElButton data-gate-action="query" link @click="test(row)">{{
              $t('aiVector.testConnection')
            }}</ElButton>
            <ElButton
              data-gate-action="delete"
              link
              type="danger"
              :disabled="row.builtinFlag === 1"
              @click="remove(row)"
              >{{ $t('aiVector.delete') }}</ElButton
            >
          </div>
        </ElCard>
        <ArtEmptyState
          scene="empty-ai"
          v-if="!loading && !records.length"
          :description="emptyText"
        />
      </div>
      <ElPagination
        class="pager"
        v-model:current-page="pageNum"
        :page-size="pageSize"
        :total="total"
        layout="total, prev, pager, next"
        @current-change="reload"
      />
    </ElCard>
    <ElDialog
      v-model="visible"
      class="ai-vector-dialog"
      :title="form.id ? $t('aiForm.editVector') : $t('aiForm.newVector')"
      width="min(560px, 94vw)"
      :close-on-click-modal="false"
    >
      <ElForm ref="formRef" :model="form" label-width="auto">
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
        <ElButton data-gate-ignore="shell" @click="visible = false">{{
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
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { useI18n } from 'vue-i18n'
  import type { FormInstance } from 'element-plus'
  import { requiredRule } from '../shared/formRules'
  import { computed, onMounted, reactive, ref, nextTick } from 'vue'
  import { ElMessageBox } from 'element-plus'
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
  const loading = ref(false)
  const records = ref<any[]>([])
  const pageNum = ref(1)
  const pageSize = ref(12)
  const total = ref(0)
  const visible = ref(false)
  const saving = ref(false)
  const form = reactive<Record<string, any>>({})
  const emptyText = computed(() =>
    searched.value ? t('aiVector.emptySearched') : t('aiVector.empty')
  )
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
  async function reload() {
    loading.value = true
    const name = keyword.value.trim()
    searched.value = name.length > 0
    try {
      const res = await fetchAiVectorPage({
        pageNum: pageNum.value,
        pageSize: pageSize.value,
        name: name || undefined
      })
      records.value = res?.records ?? []
      total.value = res?.totalRow ?? res?.total ?? 0
    } finally {
      loading.value = false
    }
  }
  function openEdit(row?: any) {
    Object.keys(form).forEach((k) => delete form[k])
    Object.assign(form, row ? { ...row } : { storeType: 'pgvector', dimensions: 1536 })
    visible.value = true
    nextTick(() => formRef.value?.clearValidate())
  }
  async function save() {
    if (!(await formRef.value?.validate().catch(() => false))) return
    saving.value = true
    try {
      await fetchSaveAiVector({
        id: form.id,
        name: form.name,
        storeType: form.storeType,
        url: form.url,
        dimensions: form.dimensions,
        remark: form.remark
      })
      visible.value = false
      await reload()
    } catch {
      /* 失败提示由请求层展示，弹窗留着方便改完再存 */
    } finally {
      saving.value = false
    }
  }
  async function test(row: any) {
    try {
      await fetchTestAiVector(row.id)
    } catch {
      /* 没连上时请求层会用服务器说明，不能再显示成成功 */
    }
  }
  async function remove(row: any) {
    try {
      await ElMessageBox.confirm(
        t('aiVector.removeConfirm', { name: row.name || t('aiVector.thisStore') }),
        t('aiVector.confirmTitle')
      )
    } catch {
      return
    }
    try {
      await fetchRemoveAiVector(row.id)
      await reload()
    } catch {
      /* 失败提示由请求层展示 */
    }
  }
  onMounted(reload)
</script>
<style scoped>
  .toolbar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 12px;
  }

  .toolbar :deep(.el-button + .el-button),
  .ops :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .card-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
    gap: 12px;
    min-height: 160px;
  }

  .card-grid :deep(.el-empty) {
    grid-column: 1 / -1;
  }

  .title {
    display: flex;
    gap: 6px;
    align-items: center;
    font-weight: 600;
  }

  .meta {
    margin-top: 8px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .ops {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin-top: 10px;
  }

  .pager {
    display: flex;
    justify-content: flex-end;
    margin-top: 12px;
  }
</style>
