<template>
  <div class="art-card-page art-full-height">
    <ElCard class="art-table-card" shadow="never">
      <div class="art-page-toolbar">
        <div class="art-page-toolbar__left">
          <ElInput
            v-model="keyword"
            clearable
            :placeholder="$t('aiKbList.searchPlaceholder')"
            style="width: 220px"
            @keyup.enter="reload"
            @clear="reload"
          />
          <ElButton data-gate-action="query" @click="reload"
            ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
              $t('aiKbList.search')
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
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{ $t('aiKbList.add') }}</ElButton
          >
        </div>
      </div>
      <AiLoadError v-if="failed" :loading="loading" @retry="reload" />
      <div v-else v-loading="loading" class="art-card-grid">
        <div
          v-for="row in records"
          :key="row.id"
          class="art-resource-card is-clickable"
          @click="goDetail(row)"
        >
          <div class="art-resource-card__head">
            <div class="art-resource-card__icon">
              <ArtSvgIcon icon="ri:book-2-line" />
            </div>
            <div class="art-resource-card__title-wrap">
              <div class="art-resource-card__title" :title="row.name">{{ row.name }}</div>
              <div class="art-resource-card__tags">
                <ElTag :type="row.status === 1 ? 'success' : 'info'" size="small" effect="light">{{
                  row.status === 1 ? $t('aiKbList.enabled') : $t('aiKbList.disabled')
                }}</ElTag>
              </div>
            </div>
          </div>
          <div class="art-resource-card__desc" :title="row.description || ''">
            {{ row.description || $t('aiKbList.noDescription') }}
          </div>
          <div class="art-resource-card__meta">
            <span class="art-resource-card__meta-item tabular-nums">
              <ArtSvgIcon icon="ri:file-list-3-line" />
              <span
                >{{ $t('aiKbList.meta', { docs: row.docCount ?? 0, segs: row.segmentCount ?? 0 }) }}
                {{ modeLabel(row.retrievalMode) }}</span
              >
            </span>
          </div>
          <div class="art-resource-card__footer" @click.stop>
            <ElButton data-gate-action="edit" link type="primary" @click="openEdit(row)"
              ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                $t('aiKbList.edit')
              }}</ElButton
            >
            <ElButton data-gate-action="query" link @click="copy(row)"
              ><ArtSvgIcon icon="ri:file-copy-line" class="btn-icon" />{{
                $t('aiKbList.copy')
              }}</ElButton
            >
            <ElButton data-gate-action="query" link @click="test(row)"
              ><ArtSvgIcon icon="ri:flashlight-line" class="btn-icon" />{{
                $t('aiKbList.test')
              }}</ElButton
            >
            <ElButton
              data-gate-action="delete"
              class="card-action-danger"
              link
              type="danger"
              @click="remove(row)"
              ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                $t('aiKbList.delete')
              }}</ElButton
            >
          </div>
        </div>
        <ArtEmptyState scene="empty-ai" v-if="!loading && !records.length" :description="emptyText">
          <template v-if="!searching" #actions>
            <ElButton data-gate-action="edit" type="primary" @click="openEdit()"
              ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{ $t('aiKbList.add') }}</ElButton
            >
          </template>
        </ArtEmptyState>
      </div>
    </ElCard>

    <ElDialog
      v-model="visible"
      :before-close="beforeClose"
      :show-close="!saving"
      :close-on-press-escape="!saving"
      :title="form.id ? $t('aiForm.editKnowledge') : $t('aiForm.newKnowledge')"
      width="min(560px, 94vw)"
      :close-on-click-modal="false"
    >
      <ElForm :disabled="saving" ref="formRef" :model="form" label-width="auto">
        <ElFormItem :label="$t('aiForm.name')" prop="name" :rules="requiredRule($t('aiForm.name'))"
          ><ElInput v-model="form.name" :placeholder="$t('aiForm.phKnowledgeName')"
        /></ElFormItem>
        <ElFormItem :label="$t('aiForm.description')"
          ><ElInput
            v-model="form.description"
            type="textarea"
            :rows="3"
            :placeholder="$t('aiForm.phKnowledgeDesc')"
        /></ElFormItem>
        <ElFormItem label="Embedding">
          <AiLoadError
            v-if="modelRequest.failed.value"
            :loading="modelRequest.loading.value"
            @retry="loadEmbedModels"
          />
          <ElSelect
            v-model="form.embeddingModelId"
            clearable
            filterable
            :placeholder="$t('aiForm.phEmbeddingModel')"
            style="width: 100%"
          >
            <ElOption
              v-for="m in embedModels"
              :key="m.id"
              :label="m.modelName || m.name"
              :value="m.id"
            />
          </ElSelect>
        </ElFormItem>
        <ElFormItem :label="$t('aiForm.retrievalMode')">
          <ElSelect v-model="form.retrievalMode" style="width: 100%">
            <ElOption :label="$t('aiForm.optHybrid')" value="hybrid" />
            <ElOption :label="$t('aiForm.optVector')" value="vector" />
            <ElOption :label="$t('aiForm.optKeyword')" value="keyword" />
          </ElSelect>
        </ElFormItem>
        <ElFormItem label="TopK"
          ><ElInputNumber
            v-model="form.topK"
            :min="1"
            :max="20"
            controls-position="right"
            class="w-full"
            style="width: 100%"
        /></ElFormItem>
        <ElFormItem :label="$t('aiForm.minScore')"
          ><ElInputNumber
            v-model="form.minScore"
            :min="0"
            :max="1"
            :step="0.05"
            :precision="2"
            controls-position="right"
            class="w-full"
            style="width: 100%"
        /></ElFormItem>
        <ElFormItem :label="$t('aiForm.status')"
          ><ElSwitch v-model="form.status" :active-value="1" :inactive-value="0"
        /></ElFormItem>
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

    <ElDialog
      v-model="testVisible"
      :title="$t('aiForm.knowledgeHitTest')"
      width="min(720px, 94vw)"
      :close-on-click-modal="false"
    >
      <div class="test-q">{{ $t('aiForm.questionPrefix') }}{{ testQuery }}</div>
      <ElTable :data="testHits" max-height="400" :empty-text="$t('aiForm.noHits')">
        <ElTableColumn :label="$t('aiForm.score')" width="100">
          <template #default="{ row }">{{ Number(row.score ?? 0).toFixed(3) }}</template>
        </ElTableColumn>
        <ElTableColumn
          prop="source"
          :label="$t('aiForm.source')"
          width="140"
          show-overflow-tooltip
        />
        <ElTableColumn
          prop="content"
          :label="$t('aiForm.content')"
          min-width="360"
          show-overflow-tooltip
        />
      </ElTable>
    </ElDialog>
  </div>
</template>
<script setup lang="ts">
  import AiLoadError from '../datasource/AiLoadError.vue'
  import { useLatestRequest } from '../datasource/useLatestRequest'
  import { useEditDialog } from '../datasource/useEditDialog'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { useI18n } from 'vue-i18n'
  import type { FormInstance } from 'element-plus'
  import { requiredRule } from '../shared/formRules'
  import { computed, onBeforeMount, reactive, ref, nextTick } from 'vue'
  import { useRouter } from 'vue-router'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import {
    fetchAiKnowledgePage,
    fetchAiModelPage,
    fetchCopyAiKnowledge,
    fetchRemoveAiKnowledge,
    fetchSaveAiKnowledge,
    fetchTestAiKnowledge
  } from '../../api'
  defineOptions({ name: 'AiKnowledge' })
  const { t } = useI18n()
  const formRef = ref<FormInstance>()
  const router = useRouter()
  const keyword = ref('')
  const list = useLatestRequest()
  const { loading, failed } = list
  type Row = {
    id: string | number
    name?: string
    description?: string
    embeddingModelId?: string | number
    topK?: number
    minScore?: number
    status?: number
    retrievalMode?: string
    docCount?: number
    segmentCount?: number
  }
  const records = ref<Row[]>([])
  const visible = ref(false)
  const form = reactive<Partial<Row>>({})
  const { beforeClose, saving, confirming, resetForm, submit } = useEditDialog(form, [
    'name',
    'description',
    'embeddingModelId',
    'topK',
    'minScore',
    'status',
    'retrievalMode'
  ])
  function cancel() {
    void beforeClose(() => {
      visible.value = false
    })
  }
  const searching = ref(false)
  const emptyText = computed(() =>
    searching.value ? t('aiKbList.emptySearched') : t('aiKbList.empty')
  )
  function modeLabel(mode?: string) {
    if (mode === 'vector') return t('aiKbList.modeVector')
    if (mode === 'keyword') return t('aiKbList.modeKeyword')
    return t('aiKbList.modeHybrid')
  }
  const embedModels = ref<{ id: string | number; modelName?: string; name?: string }[]>([])
  const modelRequest = useLatestRequest()
  const testRequest = useLatestRequest()
  const testVisible = ref(false)
  const testQuery = ref('')
  const testHits = ref<{ score?: number; source?: string; content?: string }[]>([])

  async function loadEmbedModels() {
    return modelRequest.load(
      () => fetchAiModelPage({ pageNum: 1, pageSize: 50, modelType: 'embedding' }),
      (res) => {
        embedModels.value = res?.records ?? []
      }
    )
  }
  function onReset() {
    keyword.value = ''
    void reload()
  }
  async function reload() {
    testRequest.invalidate()
    searching.value = !!keyword.value.trim()
    return list.load(
      () =>
        fetchAiKnowledgePage({
          pageNum: 1,
          pageSize: 50,
          name: keyword.value || undefined
        }),
      (res) => {
        records.value = res?.records ?? []
      }
    )
  }
  function goDetail(row: Row) {
    // 雪花 ID 必须按字符串传，避免 Number 精度丢失；用 name 导航绕开 keepAlive 列表页抢路由
    router.push({ name: 'AiKnowledgeDetail', params: { id: String(row.id) } })
  }
  function openEdit(row?: Row) {
    if (visible.value || saving.value || confirming.value) return
    resetForm(
      row
        ? { ...row }
        : {
            status: 1,
            retrievalMode: 'hybrid',
            topK: 6,
            minScore: 0.35,
            embeddingModelId: embedModels.value[0]?.id
          }
    )
    visible.value = true
    nextTick(() => formRef.value?.clearValidate())
  }
  function save() {
    if (!visible.value) return
    return submit(
      () => formRef.value?.validate(),
      () => fetchSaveAiKnowledge({ ...form }),
      () => {
        visible.value = false
        void reload()
      }
    )
  }
  async function copy(row: Row) {
    try {
      await fetchCopyAiKnowledge(row.id)
      await reload()
    } catch {
      /* 失败文案由请求层弹出 */
    }
  }
  async function test(row: Row) {
    const current = testRequest.begin()
    const { value } = await ElMessageBox.prompt(
      t('aiKbList.testPrompt'),
      t('aiKbList.testTitle', { name: row.name }),
      {
        inputValue: t('aiKbList.testDefault'),
        confirmButtonText: t('aiKbList.test')
      }
    ).catch(() => ({ value: '' }))
    if (!current() || !value?.trim()) return
    try {
      const r = await fetchTestAiKnowledge({ id: row.id, query: value })
      if (!current()) return
      testQuery.value = value
      testHits.value = Array.isArray(r?.hits) ? r.hits : []
      testVisible.value = true
      const message =
        r?.message ||
        (testHits.value.length ? t('aiKbList.hits', { n: testHits.value.length }) : '')
      if (testHits.value.length) ElMessage.success(message)
      else ElMessage.warning(message || t('aiKbList.noHits'))
    } catch {
      /* 失败文案由请求层弹出 */
    }
  }
  async function remove(row: Row) {
    try {
      await ElMessageBox.confirm(
        t('aiKbList.removeConfirm', { name: row.name }),
        t('aiKbList.confirmTitle')
      )
    } catch {
      return
    }
    if (!list.active()) return
    try {
      await fetchRemoveAiKnowledge(row.id)
      await reload()
    } catch {
      /* 失败文案由请求层弹出 */
    }
  }
  onBeforeMount(async () => {
    await Promise.all([loadEmbedModels(), reload()])
  })
</script>
<style scoped>
  .art-resource-card .art-resource-card__footer .card-action-danger.el-button {
    margin-left: auto;
  }

  .test-q {
    margin-bottom: 10px;
    font-size: 13px;
    color: var(--el-text-color-regular);
  }
</style>
