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
            <ElButton data-gate-action="query" link @click="openDiff(row)">
              {{ t('c5AiStudio.prompt.compare') }}
            </ElButton>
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
        <section class="workbench">
          <div class="workbench-bar" aria-live="polite">
            <ElTag>{{ t('c5AiStudio.prompt.tokens', { count: metrics.total }) }}</ElTag>
            <span>{{ t('c5AiStudio.prompt.chars', { count: metrics.chars }) }}</span>
            <span>{{ t('c5AiStudio.prompt.composition', metrics) }}</span>
            <span>{{ t('c5AiStudio.prompt.variables', { count: variables.length }) }}</span>
          </div>
          <div v-if="variables.length" class="variable-grid">
            <label v-for="name in variables" :key="name">
              {{ name }}
              <ElInput
                v-model="testValues[name]"
                :aria-label="name"
                clearable
                :placeholder="t('c5AiStudio.prompt.value')"
              />
            </label>
          </div>
          <div class="workbench-bar">
            <strong>{{ t('c5AiStudio.prompt.preview') }}</strong>
            <ElButton
              data-gate-ignore="shell"
              link
              type="primary"
              :disabled="!preview"
              @click="copyContent({ content: preview })"
              >{{ t('c5AiStudio.prompt.copy') }}</ElButton
            >
            <ElButton
              data-gate-ignore="shell"
              link
              :disabled="!variables.length"
              @click="clearValues"
              >{{ t('c5AiStudio.prompt.clear') }}</ElButton
            >
            <ElButton data-gate-action="query" link @click="openDiff()">
              {{ t('c5AiStudio.prompt.compare') }}
            </ElButton>
          </div>
          <pre class="preview">{{ preview || t('c5AiStudio.prompt.empty') }}</pre>
        </section>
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

    <ElDrawer
      v-model="diffOpen"
      :title="t('c5AiStudio.prompt.title')"
      size="min(960px, 96vw)"
      append-to-body
    >
      <div class="workbench-bar">
        <ElSelect v-model="baseline" class="baseline" :aria-label="t('c5AiStudio.prompt.baseline')">
          <ElOption
            v-for="(entry, index) in versions"
            :key="index"
            :value="index"
            :label="entry.label"
          />
        </ElSelect>
        <span
          >→ {{ draftDiff ? t('c5AiStudio.prompt.draft') : t('c5AiStudio.prompt.current') }}</span
        >
        <ElRadioGroup v-model="diffMode" size="small">
          <ElRadioButton value="split">{{ t('c5AiStudio.prompt.split') }}</ElRadioButton>
          <ElRadioButton value="unified">{{ t('c5AiStudio.prompt.unified') }}</ElRadioButton>
        </ElRadioGroup>
      </div>
      <div class="workbench-bar stats">
        <ElTag type="success">+{{ diff.added }}</ElTag>
        <ElTag type="danger">−{{ diff.removed }}</ElTag>
        <span>{{ t('c5AiStudio.prompt.unchanged', { count: diff.unchanged }) }}</span>
      </div>
      <ElAlert v-if="historyHint" type="info" :closable="false" :title="historyHint" />
      <div v-loading="loadingVersions" class="line-diff">
        <template v-if="diffMode === 'split'">
          <div v-for="(pair, index) in diff.sideBySide" :key="index" class="diff-pair">
            <div class="diff-line" :class="pair.left?.type ?? 'empty-line'">
              <small>{{ pair.left?.oldLine }}</small><code>{{ pair.left?.text }}</code>
            </div>
            <div class="diff-line" :class="pair.right?.type ?? 'empty-line'">
              <small>{{ pair.right?.newLine }}</small><code>{{ pair.right?.text }}</code>
            </div>
          </div>
        </template>
        <template v-else>
          <div
            v-for="(line, index) in diff.unified"
            :key="index"
            class="diff-line"
            :class="line.type"
          >
            <small>{{ line.oldLine }}</small><small>{{ line.newLine }}</small>
            <code
              >{{ line.type === 'added' ? '+' : line.type === 'removed' ? '−' : ' ' }}
              {{ line.text }}</code
            >
          </div>
        </template>
        <p v-if="!loadingVersions && !diff.unified.length">{{ t('c5AiStudio.prompt.empty') }}</p>
      </div>
    </ElDrawer>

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
  import {
    buildPromptDiff,
    estimatePromptTokens,
    extractPromptVariables,
    renderPromptPreview
  } from './promptWorkbench'
  import { fetchAiPromptVersions, type AiId } from '../../api'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { useI18n } from 'vue-i18n'
  import type { FormInstance } from 'element-plus'
  import { requiredRule } from '../shared/formRules'
  import { computed, onMounted, ref, nextTick } from 'vue'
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
  type PromptForm = Parameters<typeof fetchSaveAiPrompt>[0]
  type PromptRow = PromptForm & { id: AiId }
  const records = ref<PromptRow[]>([])
  let reloadSeq = 0
  const pageNum = ref(1)
  const pageSize = ref(12)
  const total = ref(0)
  const visible = ref(false)
  const saving = ref(false)
  const form = ref<PromptForm>({})
  const content = computed<string>(() => form.value.content ?? '')
  const metrics = computed(() => estimatePromptTokens(content.value))
  const variables = computed(() => extractPromptVariables(content.value))
  const testValues = ref<Record<string, string>>(Object.create(null))
  const preview = computed(() => renderPromptPreview(content.value, testValues.value))
  function clearValues() {
    testValues.value = Object.create(null)
  }

  const diffOpen = ref(false)
  const diffMode = ref<'split' | 'unified'>('split')
  const draftDiff = ref(false)
  const loadingVersions = ref(false)
  const historyHint = ref('')
  const baseline = ref(0)
  const versions = ref<{ label: string; content: string }[]>([])
  const comparison = ref('')
  const diff = computed(() =>
    buildPromptDiff(versions.value[baseline.value]?.content ?? '', comparison.value)
  )
  let savedContent = ''
  let historyRequest = 0
  async function openDiff(row?: { id: AiId; content?: string; version?: AiId }) {
    const request = ++historyRequest
    const id: AiId | undefined = row ? row.id : form.value.id
    draftDiff.value = !row
    comparison.value = row ? (row.content ?? '') : content.value
    versions.value = [
      {
        label: t(!row && id != null ? 'c5AiStudio.prompt.saved' : 'c5AiStudio.prompt.blank'),
        content: row ? '' : savedContent
      }
    ]
    baseline.value = 0
    historyHint.value = ''
    loadingVersions.value = id != null
    diffOpen.value = true
    if (id == null) {
      historyHint.value = t('c5AiStudio.prompt.noHistory')
      return
    }
    try {
      const history = row
        ? await fetchAiPromptVersions({ id: row.id, promptId: row.id })
        : await fetchAiPromptVersions({ id, promptId: id })
      if (request !== historyRequest) return
      const current = row ? row.version : form.value.version
      const previous = (Array.isArray(history) ? history : [])
        .filter(
          (entry) =>
            typeof entry?.content === 'string' &&
            (current != null && entry.version != null
              ? Number(entry.version) < Number(current)
              : entry.content !== (row ? comparison.value : savedContent))
        )
        .sort((a, b) => Number(b.version ?? 0) - Number(a.version ?? 0))
        .map((entry, index) => ({
          label: 'v' + (entry.version ?? index + 1),
          content: String(entry.content)
        }))
      versions.value.push(...previous)
      if (row && previous.length) baseline.value = 1
      if (!previous.length && row) historyHint.value = t('c5AiStudio.prompt.noHistory')
    } catch {
      if (request === historyRequest) {
        historyHint.value = t(row ? 'c5AiStudio.prompt.noHistory' : 'c5AiStudio.prompt.savedOnly')
      }
    } finally {
      if (request === historyRequest) loadingVersions.value = false
    }
  }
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
  function categoryLabel(value = '') {
    const labels: Record<string, string> = {
      chat: t('aiPromptList.catChat'),
      content: t('aiPromptList.catContent'),
      analyze: t('aiPromptList.catAnalyze'),
      creative: t('aiPromptList.catCreative')
    }
    return Object.hasOwn(labels, value) ? labels[value] : value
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
    const seq = ++reloadSeq
    loading.value = true
    searching.value = !!keyword.value.trim()
    try {
      const res = await fetchAiPromptPage(pageParams())
      if (seq !== reloadSeq) return
      records.value = res?.records ?? []
      total.value = res?.totalRow ?? res?.total ?? 0
    } finally {
      if (seq === reloadSeq) loading.value = false
    }
  }
  function openEdit(row?: PromptRow) {
    clearValues()
    savedContent = row?.content ?? ''
    form.value = row ? { ...row } : { category: category.value || 'chat', status: 1 }
    visible.value = true
    nextTick(() => formRef.value?.clearValidate())
  }
  async function save() {
    if (!(await formRef.value?.validate().catch(() => false))) return
    saving.value = true
    try {
      await fetchSaveAiPrompt({ ...form.value })
      visible.value = false
      await reload()
    } catch {
      /* 失败提示由请求层展示，弹窗留着方便改完再存 */
    } finally {
      saving.value = false
    }
  }
  const { copy: writeClipboard } = useClipboard({ legacy: true })
  async function copyContent(row: Pick<PromptRow, 'content'>) {
    try {
      await writeClipboard(row.content || '')
      ElMessage.success(t('aiPromptList.copied'))
    } catch {
      ElMessage.error(t('common.copyFailed'))
    }
  }
  async function remove(row: PromptRow) {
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
  .art-resource-card__footer,
  .workbench-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 12px;
    align-items: center;
  }

  .workbench-bar .el-button,
  .art-resource-card__footer .el-button {
    margin-left: 0;
  }

  .workbench {
    padding: 12px;
    margin-bottom: 16px;
    background: var(--el-fill-color-extra-light);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: var(--el-border-radius-base);
  }

  .workbench-bar {
    font-size: 13px;
    color: var(--el-text-color-regular);
  }

  .variable-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(180px, 100%), 1fr));
    gap: 8px;
    max-height: 200px;
    margin: 12px 0;
    overflow: auto;
    font-size: 13px;
    overflow-wrap: anywhere;
  }

  .preview,
  .line-diff {
    min-height: 48px;
    margin: 8px 0 0;
    overflow: auto;
    font-size: 13px;
    line-height: 1.6;
    color: var(--el-text-color-primary);
    overflow-wrap: anywhere;
    white-space: pre-wrap;
    background: var(--el-bg-color);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: var(--el-border-radius-base);
  }

  .preview {
    max-height: 200px;
    padding: 8px;
  }

  .stats {
    margin: 12px 0;
  }

  .baseline {
    width: min(100%, 180px);
  }

  .diff-pair {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .diff-line {
    display: flex;
    gap: 8px;
    padding: 2px 8px;
    border-inline-start: 2px solid var(--el-border-color-lighter);
  }

  .diff-line small {
    min-width: 3ch;
    color: var(--el-text-color-regular);
    text-align: right;
    user-select: none;
  }

  .added {
    background: color-mix(in srgb, var(--el-color-success) 15%, var(--el-bg-color));
    border-color: var(--el-color-success);
  }

  .removed {
    background: color-mix(in srgb, var(--el-color-danger) 15%, var(--el-bg-color));
    border-color: var(--el-color-danger);
  }

  .art-resource-card .art-resource-card__footer .card-action-danger.el-button {
    margin-left: auto;
  }

  .opt-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
  }

  @media (width <= 640px) {
    .diff-pair {
      grid-template-columns: minmax(0, 1fr);
    }

    .diff-pair .empty-line,
    .diff-pair .unchanged + .unchanged {
      display: none;
    }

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
