<template>
  <div class="art-card-page ai-prompt-page art-full-height">
    <ElCard class="art-table-card" shadow="never">
      <ElTabs v-model="category" @tab-change="onSearch">
        <ElTabPane :label="$t('aiPromptList.tabAll')" name="" />
        <ElTabPane :label="$t('aiPromptList.catChat')" name="chat" />
        <ElTabPane :label="$t('aiPromptList.catContent')" name="content" />
        <ElTabPane :label="$t('aiPromptList.catAnalyze')" name="analyze" />
        <ElTabPane :label="$t('aiPromptList.catCreative')" name="creative" />
      </ElTabs>
      <div class="art-page-toolbar">
        <div class="art-page-toolbar__left">
          <ElInput
            v-model="keyword"
            clearable
            :placeholder="$t('aiPromptList.searchPlaceholder')"
            style="width: 220px"
            @keyup.enter="onSearch"
            @clear="onSearch"
          />
          <ElButton data-gate-action="query" @click="onSearch"
            ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
              $t('aiPromptList.search')
            }}</ElButton
          >
          <ElButton data-gate-action="query" @click="onReset"
            ><ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{
              $t('common.reset')
            }}</ElButton
          >
        </div>
        <div class="art-page-toolbar__right">
          <ElButton data-gate-action="create" type="primary" @click="openEdit()"
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
              $t('aiPromptList.add')
            }}</ElButton
          >
        </div>
      </div>
      <div v-loading="loading" class="art-card-grid">
        <div v-for="row in records" :key="row.id" class="art-resource-card">
          <div class="art-resource-card__head">
            <div class="art-resource-card__icon">
              <ArtSvgIcon icon="ri:quill-pen-line" />
            </div>
            <div class="art-resource-card__title-wrap">
              <div class="art-resource-card__title" :title="row.name">{{ row.name }}</div>
              <div v-if="row.scene" class="art-resource-card__sub" :title="row.scene">
                {{ row.scene }}
              </div>
              <div class="art-resource-card__tags">
                <ElTag size="small" type="primary" effect="light">{{
                  categoryLabel(row.category)
                }}</ElTag>
                <ElTag size="small" type="info" effect="light" class="tabular-nums"
                  >v{{ row.version || 1 }}</ElTag
                >
              </div>
            </div>
          </div>
          <div class="art-resource-card__desc">
            {{ (row.content || '').slice(0, 100) }}{{ (row.content || '').length > 100 ? '…' : '' }}
          </div>
          <div class="art-resource-card__footer">
            <ElButton data-gate-action="edit" link type="primary" @click="openEdit(row)"
              ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                $t('aiPromptList.edit')
              }}</ElButton
            >
            <ElButton data-gate-action="edit" link @click="optimize(row)"
              ><ArtSvgIcon icon="ri:magic-line" class="btn-icon" />{{
                $t('aiPromptList.optimize')
              }}</ElButton
            >
            <ElButton data-gate-action="query" link @click="copyContent(row)"
              ><ArtSvgIcon icon="ri:file-copy-line" class="btn-icon" />{{
                $t('aiPromptList.copyContent')
              }}</ElButton
            >
            <ElButton
              data-gate-action="delete"
              class="card-action-danger"
              link
              type="danger"
              @click="remove(row)"
              ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                $t('aiPromptList.delete')
              }}</ElButton
            >
          </div>
        </div>
        <ArtEmptyState scene="empty-ai" v-if="!loading && !records.length" :description="emptyText">
          <template v-if="!searching" #actions>
            <ElButton data-gate-action="create" type="primary" @click="openEdit()"
              ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
                $t('aiPromptList.add')
              }}</ElButton
            >
          </template>
        </ArtEmptyState>
      </div>
      <div v-if="total > 0" class="art-card-page__pager">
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
      :title="form.id ? $t('aiForm.editPrompt') : $t('aiForm.addPrompt')"
      width="min(720px, 94vw)"
      destroy-on-close
      :close-on-click-modal="false"
    >
      <ElForm ref="formRef" :model="form" label-width="auto">
        <ElFormItem :label="$t('aiForm.name')" prop="name" :rules="requiredRule($t('aiForm.name'))"
          ><ElInput v-model="form.name"
        /></ElFormItem>
        <ElFormItem
          :label="$t('aiForm.category')"
          prop="category"
          :rules="requiredRule($t('aiForm.category'), true)"
        >
          <ElSelect v-model="form.category" style="width: 100%">
            <ElOption :label="$t('aiForm.optCatChat')" value="chat" />
            <ElOption :label="$t('aiForm.optCatContent')" value="content" />
            <ElOption :label="$t('aiForm.optCatAnalyze')" value="analyze" />
            <ElOption :label="$t('aiForm.optCatCreative')" value="creative" />
          </ElSelect>
        </ElFormItem>
        <ElFormItem :label="$t('aiForm.scene')"><ElInput v-model="form.scene" /></ElFormItem>
        <ElFormItem
          :label="$t('aiForm.content')"
          prop="content"
          :rules="requiredRule($t('aiForm.content'))"
        >
          <ElInput
            v-model="form.content"
            type="textarea"
            :rows="6"
            maxlength="8000"
            show-word-limit
          />
        </ElFormItem>
        <ElFormItem :label="$t('aiForm.status')"
          ><ElSwitch v-model="form.status" :active-value="1" :inactive-value="0"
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

    <ElDialog
      v-model="optVisible"
      :title="$t('aiForm.optimizePrompt')"
      width="min(800px, 94vw)"
      :close-on-click-modal="false"
    >
      <div v-loading="!ready" class="opt-grid">
        <div
          ><div class="lab">{{ $t('aiForm.original') }}</div
          ><ElInput :model-value="optOrigin" type="textarea" :rows="12" readonly
        /></div>
        <div
          ><div class="lab">{{ $t('aiForm.optimized') }}</div
          ><ElInput
            :disabled="!ready || adopting || conflict"
            v-model="optResult"
            type="textarea"
            :rows="12"
        /></div>
      </div>
      <ElAlert
        v-if="conflict"
        type="warning"
        :closable="false"
        :title="$t('reliability.promptConflict')"
      />
      <details v-if="changes?.length">
        <summary>{{ $t('reliability.diff') }}</summary>
        <div class="prompt-diff"
          ><template v-for="(part, index) in changes" :key="index"
            ><del v-if="part.removed">{{ part.value }}</del
            ><ins v-else-if="part.added">{{ part.value }}</ins
            ><span v-else>{{ part.value }}</span></template
          ></div
        >
      </details>
      <template #footer>
        <ElButton data-gate-ignore="shell" @click="optVisible = false">{{
          $t('aiForm.close')
        }}</ElButton>
        <ElButton
          data-gate-action="edit"
          type="primary"
          :loading="adopting"
          :disabled="!ready || !optResult.trim() || conflict"
          @click="adoptOptimize"
          >{{ $t('aiForm.adoptAndSave') }}</ElButton
        >
      </template>
    </ElDialog>
  </div>
</template>
<script setup lang="ts">
  import { usePromptOptimization } from './usePromptOptimization'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { useI18n } from 'vue-i18n'
  import type { FormInstance } from 'element-plus'
  import { requiredRule } from '../shared/formRules'
  import { computed, onMounted, reactive, ref, nextTick } from 'vue'
  import { useClipboard } from '@vueuse/core'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import { fetchAiPromptPage, fetchRemoveAiPrompt, fetchSaveAiPrompt } from '../../api'
  defineOptions({ name: 'AiPrompt' })
  const { t } = useI18n()
  const formRef = ref<FormInstance>()
  const category = ref('')
  const keyword = ref('')
  const searching = ref(false)
  const loading = ref(false)
  const records = ref<any[]>([])
  const pageNum = ref(1)
  const pageSize = ref(12)
  const total = ref(0)
  const visible = ref(false)
  const saving = ref(false)
  const form = reactive<Record<string, any>>({})
  const {
    optVisible,
    optOrigin,
    optResult,
    changes,
    conflict,
    ready,
    adopting,
    optimize,
    adoptOptimize
  } = usePromptOptimization(() => pageParams(), reload)

  const emptyText = computed(() =>
    searching.value ? t('aiPromptList.emptySearched') : t('aiPromptList.empty')
  )
  function categoryLabel(value: string) {
    return (
      (
        {
          chat: t('aiPromptList.catChat'),
          content: t('aiPromptList.catContent'),
          analyze: t('aiPromptList.catAnalyze'),
          creative: t('aiPromptList.catCreative')
        } as any
      )[value] || value
    )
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
  const pageParams = () => ({
    pageNum: pageNum.value,
    pageSize: pageSize.value,
    name: keyword.value.trim() || undefined,
    category: category.value || undefined
  })
  async function reload() {
    loading.value = true
    searching.value = !!keyword.value.trim()
    try {
      const res = await fetchAiPromptPage(pageParams())
      records.value = res?.records ?? []
      total.value = res?.totalRow ?? res?.total ?? 0
    } finally {
      loading.value = false
    }
  }
  function openEdit(row?: any) {
    Object.keys(form).forEach((k) => delete form[k])
    Object.assign(form, row ? { ...row } : { category: category.value || 'chat', status: 1 })
    visible.value = true
    nextTick(() => formRef.value?.clearValidate())
  }
  async function save() {
    if (!(await formRef.value?.validate().catch(() => false))) return
    saving.value = true
    try {
      await fetchSaveAiPrompt({ ...form })
      visible.value = false
      await reload()
    } catch {
      /* 失败提示由请求层展示，弹窗留着方便改完再存 */
    } finally {
      saving.value = false
    }
  }
  const { copy: writeClipboard } = useClipboard({ legacy: true })
  async function copyContent(row: any) {
    try {
      await writeClipboard(row.content || '')
      ElMessage.success(t('aiPromptList.copied'))
    } catch {
      ElMessage.error(t('common.copyFailed'))
    }
  }
  async function remove(row: any) {
    try {
      await ElMessageBox.confirm(
        t('aiPromptList.removeConfirm', { name: row.name }),
        t('aiPromptList.confirmTitle')
      )
    } catch {
      return
    }
    try {
      await fetchRemoveAiPrompt(row.id)
      await reload()
    } catch {
      /* 失败提示由请求层展示 */
    }
  }
  onMounted(reload)
</script>
<style scoped>
  .art-resource-card .art-resource-card__footer .card-action-danger.el-button {
    margin-left: auto;
  }

  .opt-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
  }

  @media (width <= 640px) {
    .opt-grid {
      grid-template-columns: minmax(0, 1fr);
    }

    .opt-grid :deep(textarea) {
      max-height: 23vh;
    }
  }

  .lab {
    margin-bottom: 6px;
    font-size: 13px;
    font-weight: 600;
  }

  .prompt-diff {
    max-height: 30vh;
    overflow: auto;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }

  .prompt-diff del {
    background: var(--el-color-danger-light-8);
  }

  .prompt-diff ins {
    background: var(--el-color-success-light-8);
  }
</style>
