<template>
  <div class="art-card-page ai-model-page art-full-height">
    <ElCard class="art-table-card" shadow="never">
      <ElTabs v-model="modelType" @tab-change="onTabChange">
        <ElTabPane :label="$t('aiModelList.tabChat')" name="chat" />
        <ElTabPane :label="$t('aiModelList.tabEmbedding')" name="embedding" />
        <ElTabPane :label="$t('aiModelList.tabImage')" name="image" />
        <ElTabPane :label="$t('aiModelList.tabAudio')" name="audio" />
      </ElTabs>

      <div class="art-page-toolbar">
        <div class="art-page-toolbar__left">
          <ElInput
            v-model="keyword"
            clearable
            :placeholder="$t('aiModelList.searchPlaceholder')"
            style="width: 220px"
            @keyup.enter="onSearch"
            @clear="onSearch"
          />
          <ElButton data-gate-action="query" @click="onSearch"
            ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
              $t('aiModelList.search')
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
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{ $t('aiModelList.add') }}</ElButton
          >
        </div>
      </div>

      <AiCheckStatus v-if="latest && hasPerm('ai:model:test')" v-bind="latest" />
      <ProbeDiagnostics v-if="diagnostic && hasPerm('ai:model:test')" :result="diagnostic" />
      <div v-loading="loading" class="art-card-grid">
        <div v-for="row in records" :key="row.id" class="art-resource-card">
          <div class="art-resource-card__head">
            <div class="art-resource-card__icon">
              <img v-if="isImageIcon(row.icon)" :src="row.icon" alt="" />
              <ArtSvgIcon
                v-else
                :icon="row.icon && isSvgIconName(row.icon) ? row.icon : 'ri:cpu-line'"
              />
            </div>
            <div class="art-resource-card__title-wrap">
              <div class="art-resource-card__title" :title="row.modelName">{{ row.modelName }}</div>
              <div v-if="row.modelCode" class="art-resource-card__sub font-mono-code">
                {{ row.modelCode }}
              </div>
              <div class="art-resource-card__tags">
                <ElTag
                  :type="row.activateFlag === 1 ? 'success' : 'info'"
                  size="small"
                  effect="light"
                >
                  {{
                    row.activateFlag === 1
                      ? $t('aiModelList.activated')
                      : $t('aiModelList.inactive')
                  }}
                </ElTag>
                <ElTag v-if="row.defaultFlag === 1" size="small" type="success" effect="light">{{
                  $t('aiModelList.default')
                }}</ElTag>
                <ElTag v-if="row.builtinFlag === 1" size="small" type="primary" effect="light">{{
                  $t('aiModelList.builtin')
                }}</ElTag>
              </div>
            </div>
          </div>
          <div class="art-resource-card__meta">
            <span v-if="row.provider" class="art-resource-card__meta-item">
              <ArtSvgIcon icon="ri:server-line" />
              <span>{{ row.provider }}</span>
            </span>
            <span class="art-resource-card__meta-item tabular-nums">
              <ArtSvgIcon icon="ri:wallet-line" />
              <span>{{
                t('c6AiGen.model.price', {
                  input: formatPrice(row.priceInput),
                  output: formatPrice(row.priceOutput)
                })
              }}</span>
            </span>
          </div>
          <div class="model-badges">
            <ElTag size="small" type="info">
              {{
                t('c6AiGen.model.context', {
                  size: formatContextWindow(
                    row.contextWindow ??
                      row.contextLength ??
                      row.contextSize ??
                      row.maxContextTokens
                  )
                })
              }}
            </ElTag>
            <ElTag v-for="cap in parseCapabilities(row)" :key="cap" size="small" effect="plain">
              {{ t(capabilityLabel[cap]) }}
            </ElTag>
          </div>
          <div class="art-resource-card__footer">
            <ElButton data-gate-action="edit" link type="primary" @click="openEdit(row)"
              ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                $t('aiModelList.edit')
              }}</ElButton
            >
            <ElButton data-gate-action="edit" link @click="setDefault(row)"
              ><ArtSvgIcon icon="ri:star-line" class="btn-icon" />{{
                $t('aiModelList.setDefault')
              }}</ElButton
            >
            <ElButton
              v-if="hasPerm('ai:model:test')"
              :loading="checking.has(row.id)"
              data-gate-action="query"
              link
              @click="testModel(row)"
              ><ArtSvgIcon icon="ri:flashlight-line" class="btn-icon" />{{
                $t('aiModelList.test')
              }}</ElButton
            >
            <ElButton
              data-gate-action="delete"
              class="card-action-danger"
              link
              type="danger"
              :disabled="row.builtinFlag === 1"
              @click="remove(row)"
            >
              <ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                $t('aiModelList.delete')
              }}
            </ElButton>
          </div>
        </div>
        <ArtEmptyState scene="empty-ai" v-if="!loading && !records.length" :description="emptyText">
          <template v-if="!searching" #actions>
            <ElButton data-gate-action="edit" type="primary" @click="openEdit()"
              ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
                $t('aiModelList.add')
              }}</ElButton
            >
          </template>
        </ArtEmptyState>
      </div>

      <div v-if="total > 0" class="art-card-page__pager">
        <ElPagination
          v-model:current-page="pageNum"
          v-model:page-size="pageSize"
          layout="total, prev, pager, next"
          :total="total"
          @current-change="reload"
          @size-change="reload"
        />
      </div>
    </ElCard>

    <ElDialog
      v-model="dialogVisible"
      class="ai-model-dialog"
      :title="form.id ? $t('aiForm.editModel') : $t('aiForm.addModel')"
      width="min(680px, 94vw)"
      destroy-on-close
      :close-on-click-modal="false"
    >
      <ElForm ref="formRef" :model="form" :label-width="formLabelWidth" autocomplete="off">
        <ElRow :gutter="16">
          <ElCol :xs="24" :sm="12">
            <ElFormItem
              :label="$t('aiForm.modelName')"
              prop="modelName"
              :rules="requiredRule($t('aiForm.modelName'))"
            >
              <ElInput v-model="form.modelName" :placeholder="$t('aiForm.phModelName')" />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem
              :label="$t('aiForm.modelType')"
              prop="modelType"
              :rules="requiredRule($t('aiForm.modelType'), true)"
            >
              <ElSelect v-model="form.modelType" style="width: 100%">
                <ElOption :label="$t('aiForm.optChat')" value="chat" />
                <ElOption :label="$t('aiForm.optEmbedding')" value="embedding" />
                <ElOption :label="$t('aiForm.optImage')" value="image" />
                <ElOption :label="$t('aiForm.optAudio')" value="audio" />
              </ElSelect>
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem
              :label="$t('aiForm.provider')"
              prop="provider"
              :rules="requiredRule($t('aiForm.provider'), true)"
            >
              <ElSelect v-model="form.provider" style="width: 100%" @change="onProvider">
                <ElOption
                  v-for="p in providers"
                  :key="p.value"
                  :label="providerLabel(p, locale)"
                  :value="p.value"
                />
              </ElSelect>
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem
              :label="$t('aiForm.modelCode')"
              prop="modelCode"
              :rules="requiredRule($t('aiForm.modelCode'))"
            >
              <ElInput v-model="form.modelCode" :placeholder="$t('aiForm.phModelCode')" />
            </ElFormItem>
          </ElCol>
          <ElCol :span="24">
            <ElFormItem label="Base URL" prop="baseUrl" :rules="requiredRule('Base URL')">
              <ElInput v-model="form.baseUrl" />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem
              label="API Key"
              prop="apiKey"
              :rules="form.id || isKeylessProvider(form.provider) ? [] : requiredRule('API Key')"
            >
              <ElInput
                v-model="form.apiKey"
                type="password"
                autocomplete="new-password"
                show-password
                :placeholder="form.id ? $t('aiForm.phKeepUnchanged') : $t('aiForm.phApiKey')"
              />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem label="Secret Key">
              <ElInput
                v-model="form.secretKey"
                type="password"
                autocomplete="new-password"
                show-password
                :placeholder="form.id ? $t('aiForm.phKeepUnchanged') : ''"
              />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem :label="$t('aiForm.priceInput')">
              <ElInputNumber
                v-model="form.priceInput"
                :min="0"
                :step="0.001"
                :precision="6"
                controls-position="right"
                style="width: 100%"
              />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem :label="$t('aiForm.priceOutput')">
              <ElInputNumber
                v-model="form.priceOutput"
                :min="0"
                :step="0.001"
                :precision="6"
                controls-position="right"
                style="width: 100%"
              />
            </ElFormItem>
          </ElCol>
          <ElCol v-if="form.modelType === 'embedding'" :xs="24" :sm="12">
            <ElFormItem
              :label="$t('aiForm.dimensions')"
              prop="dimensions"
              :rules="requiredRule($t('aiForm.dimensions'))"
            >
              <ElInputNumber
                v-model="form.dimensions"
                :min="1"
                :max="8192"
                controls-position="right"
                style="width: 100%"
              />
            </ElFormItem>
          </ElCol>
          <ElCol v-if="form.modelType === 'chat'" :xs="24" :sm="12">
            <ElFormItem :label="$t('aiForm.vision')">
              <ElSwitch v-model="form.visionFlag" :active-value="1" :inactive-value="0" />
            </ElFormItem>
          </ElCol>
          <ElCol :span="24">
            <ElFormItem :label="$t('aiForm.remark')">
              <ElInput v-model="form.remark" />
            </ElFormItem>
          </ElCol>
        </ElRow>
      </ElForm>
      <template #footer>
        <ElButton data-gate-ignore="shell" @click="dialogVisible = false">{{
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
  import { hasPerm } from '@/utils/permission'
  import AiCheckStatus from '../shared/AiCheckStatus.vue'
  import { useAiCheck } from '../shared/useAiCheck'
  import ProbeDiagnostics from './ProbeDiagnostics.vue'
  import {
    formatPrice,
    formatContextWindow,
    parseCapabilities,
    withDiagnostics,
    type Capability,
    type ProbeDiagnostic
  } from './modelDiagnostics'
  import type { AiId } from '../../api'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { useI18n } from 'vue-i18n'
  import type { FormInstance } from 'element-plus'
  import { requiredRule } from '../shared/formRules'
  import { computed, nextTick, onMounted, reactive, ref } from 'vue'
  import { ElMessageBox } from 'element-plus'
  import {
    fetchAiModelPage,
    fetchDefaultAiModel,
    fetchRemoveAiModel,
    fetchSaveAiModel,
    fetchTestAiModel
  } from '../../api'
  import {
    AI_MODEL_PROVIDERS,
    defaultProviderForLocale,
    isKeylessProvider,
    providerLabel,
    resolveProviderBaseUrl
  } from './modelProviders'

  defineOptions({ name: 'AiModel' })
  const { t, locale } = useI18n()
  const formLabelWidth = computed(() => (locale.value === 'en' ? '140px' : '90px'))
  const formRef = ref<FormInstance>()

  const providers = AI_MODEL_PROVIDERS
  const capabilityLabel: Record<Capability, string> = {
    vision: 'c6AiGen.model.vision',
    tools: 'c6AiGen.model.tools',
    reasoning: 'c6AiGen.model.reasoning',
    structured: 'c6AiGen.model.structured',
    streaming: 'c6AiGen.model.streaming'
  }

  const modelType = ref('chat')
  const keyword = ref('')
  interface ModelRow extends Record<string, unknown> {
    id: AiId
    modelName: string
    modelCode?: string
    modelType?: string
    provider?: string
    icon?: string
    activateFlag?: number
    defaultFlag?: number
    builtinFlag?: number
    baseUrl?: string
    priceInput?: number
    priceOutput?: number
    dimensions?: number
    visionFlag?: number
    remark?: string
  }
  const diagnostic = ref<ProbeDiagnostic>()
  const { checking, latest, runCheck } = useAiCheck(
    withDiagnostics(fetchTestAiModel, (result) => {
      diagnostic.value = result
    })
  )
  const loading = ref(false)
  const records = ref<ModelRow[]>([])
  const pageNum = ref(1)
  const pageSize = ref(12)
  const total = ref(0)
  const dialogVisible = ref(false)
  const saving = ref(false)
  const searching = ref(false)
  const form = reactive<Partial<ModelRow> & { apiKey?: string; secretKey?: string }>({})
  const emptyText = computed(() =>
    searching.value ? t('aiModelList.emptySearched') : t('aiModelList.empty')
  )

  const isImageIcon = (icon?: string | null): boolean =>
    /^(https?:\/\/|data:image\/|\/)/i.test((icon || '').trim())

  const isSvgIconName = (icon?: string | null): boolean =>
    /^[a-z0-9-]+:[a-z0-9-]+$/i.test((icon || '').trim())

  async function reload() {
    loading.value = true
    searching.value = !!keyword.value.trim()
    try {
      const res = await fetchAiModelPage({
        pageNum: pageNum.value,
        pageSize: pageSize.value,
        modelType: modelType.value,
        name: keyword.value || undefined
      })
      records.value = res?.records ?? []
      total.value = res?.totalRow ?? res?.total ?? 0
    } finally {
      loading.value = false
    }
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

  function onTabChange() {
    pageNum.value = 1
    void reload()
  }

  function openEdit(row?: ModelRow) {
    Object.keys(form).forEach((k) => delete form[k])
    const def = defaultProviderForLocale(locale.value)
    Object.assign(
      form,
      row
        ? { ...row, apiKey: '', secretKey: '' }
        : {
            modelType: modelType.value,
            provider: def.value,
            baseUrl: def.url,
            visionFlag: 0,
            priceInput: 0,
            priceOutput: 0
          }
    )
    dialogVisible.value = true
    nextTick(() => formRef.value?.clearValidate())
  }

  function onProvider(v: string) {
    const url = resolveProviderBaseUrl(v)
    if (url !== undefined) form.baseUrl = url
    if (isKeylessProvider(v)) {
      nextTick(() => formRef.value?.clearValidate('apiKey'))
    }
  }

  async function save() {
    if (!(await formRef.value?.validate().catch(() => false))) return
    saving.value = true
    try {
      const payload = { ...form }
      if (!payload.apiKey) delete payload.apiKey
      if (!payload.secretKey) delete payload.secretKey
      await fetchSaveAiModel(payload)
      dialogVisible.value = false
      await reload()
    } catch {
      /* 失败文案由请求层弹出，弹窗留着方便改 */
    } finally {
      saving.value = false
    }
  }

  async function setDefault(row: ModelRow) {
    try {
      await fetchDefaultAiModel(row.id)
      await reload()
    } catch {
      /* 未激活时保留当前默认标记 */
    }
  }

  async function testModel(row: ModelRow) {
    await runCheck(row.id, row.modelName, (check) => {
      row.activateFlag = check.activateFlag
    })
  }
  async function remove(row: ModelRow) {
    try {
      await ElMessageBox.confirm(
        t('aiModelList.removeConfirm', { name: row.modelName }),
        t('aiModelList.confirmTitle')
      )
    } catch {
      return
    }
    try {
      await fetchRemoveAiModel(row.id)
      await reload()
    } catch {
      /* 失败文案由请求层弹出 */
    }
  }

  onMounted(reload)
</script>

<style scoped>
  .model-badges {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-block: 8px;
  }

  .art-resource-card__meta {
    flex-wrap: wrap;
  }

  :global(.ai-model-dialog) {
    margin: 16px auto 0 !important;
  }

  :global(.ai-model-dialog .el-dialog__body) {
    padding-top: 8px;
    padding-bottom: 4px;
  }

  :global(.ai-model-dialog .el-form-item) {
    margin-bottom: 18px;
  }

  .art-resource-card .art-resource-card__footer .card-action-danger.el-button {
    margin-left: auto;
  }
</style>
