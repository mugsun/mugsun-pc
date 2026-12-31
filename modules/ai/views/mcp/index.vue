<template>
  <div class="art-card-page ai-mcp-page art-full-height">
    <ElCard class="art-table-card" shadow="never">
      <ElTabs v-model="category" @tab-change="reload">
        <ElTabPane :label="$t('aiMcpList.tabAll')" name="" />
        <ElTabPane :label="$t('aiMcpList.tabMap')" name="map" />
        <ElTabPane :label="$t('aiMcpList.tabChat')" name="chat" />
        <ElTabPane :label="$t('aiMcpList.tabBrowser')" name="browser" />
        <ElTabPane :label="$t('aiMcpList.tabFile')" name="file" />
        <ElTabPane :label="$t('aiMcpList.tabCustom')" name="custom" />
        <ElTabPane :label="$t('aiMcpList.tabServer')" name="server" />
      </ElTabs>
      <template v-if="category !== 'server'">
        <div class="art-page-toolbar">
          <div class="art-page-toolbar__left">
            <ElInput
              v-model="keyword"
              clearable
              :placeholder="$t('aiMcpList.searchPlaceholder')"
              style="width: 220px"
              @keyup.enter="reload"
              @clear="reload"
            />
            <ElButton data-gate-action="query" @click="reload"
              ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
                $t('aiMcpList.search')
              }}</ElButton
            >
            <ElButton data-gate-action="query" @click="onReset"
              ><ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{
                $t('common.reset')
              }}</ElButton
            >
          </div>
          <div class="art-page-toolbar__right">
            <ElButton data-gate-action="edit" type="primary" @click="openEdit()">
              <ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{ $t('aiMcpList.add') }}
            </ElButton>
          </div>
        </div>
        <div v-loading="loading && !loadError" class="art-card-grid">
          <div v-for="row in records" :key="row.id" class="art-resource-card" data-test="mcp-card">
            <div class="art-resource-card__head">
              <div class="art-resource-card__icon">
                <ArtSvgIcon icon="ri:plug-line" />
              </div>
              <div class="art-resource-card__title-wrap">
                <div class="art-resource-card__title" :title="row.name">{{ row.name }}</div>
                <div class="art-resource-card__tags">
                  <ElTag size="small" type="info" effect="light">{{ row.protocolType }}</ElTag>
                  <ElTag v-if="row.defaultFlag === 1" size="small" type="success" effect="light">{{
                    $t('aiMcpList.default')
                  }}</ElTag>
                  <ElTag v-if="row.lockFlag === 1" size="small" type="warning" effect="light">{{
                    $t('aiMcpList.locked')
                  }}</ElTag>
                </div>
              </div>
            </div>
            <div v-if="cardMetaOf(row, t)" class="meta" data-test="mcp-card-meta">
              <span class="art-resource-card__meta-item">
                <ArtSvgIcon icon="ri:tools-line" />
                <span>{{ cardMetaOf(row, t) }}</span>
              </span>
            </div>
            <div v-if="row.lockFlag === 1" class="locked-hint" data-test="mcp-locked-hint">
              <ArtSvgIcon icon="ri:lock-line" class="locked-hint__icon" />
              <span>{{ $t('aiMcpList.lockedHint') }}</span>
            </div>
            <div class="art-resource-card__footer">
              <ElButton
                data-gate-action="edit"
                v-if="row.lockFlag !== 1"
                link
                type="primary"
                @click="openEdit(row)"
              >
                <ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{ $t('aiMcpList.edit') }}
              </ElButton>
              <ElButton data-gate-action="edit" link @click="debug(row)">
                <ArtSvgIcon icon="ri:bug-line" class="btn-icon" />{{ $t('aiMcpList.debug') }}
              </ElButton>
              <ElPopover
                trigger="click"
                placement="bottom-end"
                :width="156"
                popper-class="mcp-card-more-popper"
              >
                <template #reference>
                  <button
                    type="button"
                    class="mcp-card-more-trigger"
                    :aria-label="$t('common.more')"
                    :title="$t('common.more')"
                  >
                    <ArtSvgIcon icon="ri:more-2-fill" />
                  </button>
                </template>
                <div class="mcp-card-more-menu">
                  <ElButton data-gate-action="edit" link @click="setDefault(row)">
                    <ArtSvgIcon icon="ri:star-line" class="btn-icon" />{{
                      $t('aiMcpList.setDefault')
                    }}
                  </ElButton>
                  <ElButton data-gate-action="toggle" link @click="toggleLock(row)">
                    <ArtSvgIcon
                      :icon="row.lockFlag === 1 ? 'ri:key-2-line' : 'ri:lock-line'"
                      class="btn-icon"
                    />{{ row.lockFlag === 1 ? $t('aiMcpList.unlock') : $t('aiMcpList.lock') }}
                  </ElButton>
                  <ElButton
                    data-gate-action="delete"
                    class="card-action-danger"
                    v-if="row.lockFlag !== 1"
                    link
                    type="danger"
                    @click="remove(row)"
                  >
                    <ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                      $t('aiMcpList.delete')
                    }}
                  </ElButton>
                </div>
              </ElPopover>
            </div>
          </div>
          <!-- 加载失败：沿用空态的位置和尺寸，切换错误态定制双色插画；后端原文只进 console -->
          <ArtEmptyState v-if="loadError" error class="mcp-load-error" data-test="mcp-load-error">
            <template #description>
              <p data-test="mcp-load-error-text">
                {{ loadErrorLead
                }}<span class="mcp-load-error__id" data-test="mcp-load-error-id">{{
                  loadErrorIdPart
                }}</span>
              </p>
            </template>
            <template #actions>
              <ElButton
                data-gate-action="query"
                :loading="loading"
                data-test="mcp-retry"
                @click="reload"
                ><ArtSvgIcon v-if="!loading" icon="ri:refresh-line" class="btn-icon" />{{
                  $t('aiMcpList.retry')
                }}</ElButton
              >
            </template>
          </ArtEmptyState>
          <ArtEmptyState
            scene="empty-ai"
            v-else-if="!loading && !records.length"
            :description="filtered ? $t('aiMcpList.emptySearched') : $t('aiMcpList.empty')"
          >
            <template v-if="!filtered" #actions>
              <ElButton data-gate-action="edit" type="primary" @click="openEdit()">
                <ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{ $t('aiMcpList.add') }}
              </ElButton>
            </template>
          </ArtEmptyState>
        </div>
        <!-- 读屏：错误出现时 polite 读一次（不用 role=alert） -->
        <div class="visually-hidden" aria-live="polite" data-test="mcp-live">{{ liveText }}</div>
      </template>
      <template v-else>
        <ArtTable
          v-if="serverLoading || servers.length"
          :loading="serverLoading"
          :data="servers"
          :columns="serverColumns"
        />
        <div v-else class="mcp-server-empty">
          <ArtEmptyState scene="empty-ai" :description="$t('aiMcpList.emptyServer')" />
        </div>
      </template>
    </ElCard>

    <ElDialog
      v-model="visible"
      class="ai-mcp-dialog"
      :title="form.id ? $t('aiForm.editMcp') : $t('aiForm.addMcp')"
      width="min(680px, 94vw)"
      :top="narrowDialog ? '12px' : '15vh'"
      :close-on-click-modal="false"
    >
      <!-- 768 以下标签放上面，输入框占满宽度；≤640 时弹窗宽度由全局样式改为 100% - 24px -->
      <ElForm
        ref="formRef"
        :model="form"
        :label-position="narrowForm ? 'top' : 'right'"
        :label-width="narrowForm ? 'auto' : formLabelWidth"
        autocomplete="off"
      >
        <ElRow :gutter="16">
          <ElCol :xs="24" :sm="12">
            <ElFormItem
              :label="$t('aiForm.protocolName')"
              prop="name"
              :rules="mcpRequired('aiMcpList.requiredName')"
            >
              <ElInput
                v-model="form.name"
                maxlength="64"
                show-word-limit
                :placeholder="$t('aiForm.phListName')"
              />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem
              :label="$t('aiForm.category')"
              prop="category"
              :rules="requiredRule($t('aiForm.category'), true)"
            >
              <ElSelect v-model="form.category" style="width: 100%">
                <ElOption :label="$t('aiForm.optMapTool')" value="map" /><ElOption
                  :label="$t('aiForm.optChatTool')"
                  value="chat"
                />
                <ElOption :label="$t('aiForm.optBrowserTool')" value="browser" /><ElOption
                  :label="$t('aiForm.optFileTool')"
                  value="file"
                />
                <ElOption :label="$t('aiForm.optCustom')" value="custom" />
              </ElSelect>
            </ElFormItem>
          </ElCol>
          <ElCol :span="24">
            <ElFormItem
              :label="$t('aiForm.protocolDesc')"
              prop="description"
              :rules="mcpRequired('aiMcpList.requiredDesc')"
            >
              <ElInput
                v-model="form.description"
                maxlength="255"
                show-word-limit
                :placeholder="$t('aiForm.phProtocolDesc')"
              />
            </ElFormItem>
          </ElCol>
          <ElCol :span="24">
            <ElFormItem
              :label="$t('aiForm.protocolType')"
              prop="protocolType"
              :rules="requiredRule($t('aiForm.protocolType'), true)"
            >
              <ElRadioGroup v-model="form.protocolType">
                <ElRadio label="SSE">SSE</ElRadio>
                <ElRadio label="STDIO">STDIO</ElRadio>
                <ElRadio label="HTTP">Streamable HTTP</ElRadio>
              </ElRadioGroup>
            </ElFormItem>
          </ElCol>
          <ElCol v-if="form.protocolType !== 'STDIO'" :span="24">
            <ElFormItem
              :label="form.protocolType === 'HTTP' ? $t('aiForm.httpUrl') : $t('aiForm.sseUrl')"
              :label-width="
                !narrowForm && form.protocolType === 'HTTP' ? httpUrlLabelWidth : undefined
              "
              prop="sseUrl"
              :rules="mcpRequired('aiMcpList.requiredSseUrl')"
            >
              <ElInput v-model="form.sseUrl" placeholder="https://" />
            </ElFormItem>
          </ElCol>
          <ElCol v-if="form.protocolType === 'STDIO'" :span="24">
            <ElFormItem
              :label="$t('aiForm.command')"
              prop="command"
              :rules="mcpRequired('aiMcpList.requiredCommand')"
            >
              <ElInput v-model="form.command" type="textarea" :rows="3" />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="14">
            <ElFormItem label="API Key"
              ><ElInput
                v-model="form.apiKey"
                type="password"
                autocomplete="new-password"
                show-password
                :placeholder="form.id ? $t('aiForm.phKeepUnchanged') : ''"
            /></ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="10">
            <ElFormItem :label="$t('aiForm.status')"
              ><ElSwitch v-model="form.status" :active-value="1" :inactive-value="0"
            /></ElFormItem>
          </ElCol>
          <ElCol :span="24">
            <ElFormItem :label="$t('aiForm.envVars')"
              ><ElInput
                v-model="form.envJson"
                type="textarea"
                :rows="2"
                :placeholder="$t('aiForm.phEnvVars')"
            /></ElFormItem>
          </ElCol>
          <ElCol :span="24">
            <ElFormItem>
              <ElButton data-gate-action="edit" @click="parseTools">{{
                $t('aiForm.parseTools')
              }}</ElButton>
            </ElFormItem>
          </ElCol>
          <ElCol v-if="parsedTools.length" :span="24">
            <ElFormItem :label="$t('aiForm.toolList')">
              <ElTable :data="parsedTools" size="small" max-height="200">
                <ElTableColumn prop="name" :label="$t('aiForm.name')" />
                <ElTableColumn prop="description" :label="$t('aiForm.description')" />
              </ElTable>
            </ElFormItem>
          </ElCol>
        </ElRow>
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
      v-model="debugVisible"
      :title="$t('aiForm.mcpDebug')"
      width="min(640px, 94vw)"
      :close-on-click-modal="false"
      destroy-on-close
      @close="closeDebug"
    >
      <div class="debug-bar">
        <ElSelect
          v-if="tools.length"
          :model-value="toolIndex"
          :disabled="debugging"
          :aria-label="t('c5AiStudio.mcp.tool')"
          @change="selectTool"
        >
          <ElOption v-for="(tool, index) in tools" :key="index" :label="tool.name" :value="index" />
        </ElSelect>
        <template v-else>
          <span>{{ t('c5AiStudio.mcp.noTools') }}</span>
          <ElButton
            data-gate-action="query"
            :loading="pulling"
            :disabled="debugging"
            @click="pullTools"
          >
            {{ t('c5AiStudio.mcp.pull') }}
          </ElButton>
        </template>
      </div>
      <ElAlert
        v-if="pullFailed"
        type="warning"
        :closable="false"
        :title="t('c5AiStudio.mcp.pullFailed')"
      />
      <p v-if="activeTool?.description" class="field-hint">{{ activeTool.description }}</p>
      <div class="debug-bar">
        <ElButton
          data-gate-ignore="shell"
          :type="rawMode ? 'default' : 'primary'"
          :disabled="!fields.length || debugging"
          @click="switchMode(false)"
        >
          {{ t('c5AiStudio.mcp.form') }}
        </ElButton>
        <ElButton
          data-gate-ignore="shell"
          :type="rawMode ? 'primary' : 'default'"
          :disabled="debugging"
          @click="switchMode(true)"
        >
          {{ t('c5AiStudio.mcp.raw') }}
        </ElButton>
        <ElButton
          v-if="rawMode"
          data-gate-ignore="shell"
          link
          :disabled="debugging"
          @click="formatRaw"
        >
          {{ t('c5AiStudio.mcp.format') }}
        </ElButton>
      </div>
      <div v-if="rawMode">
        <ElInput
          v-model="rawJson"
          class="raw-editor"
          type="textarea"
          :rows="9"
          :disabled="debugging"
          :aria-label="t('c5AiStudio.mcp.raw')"
          spellcheck="false"
        />
        <ElAlert
          v-if="!rawValues"
          type="error"
          :closable="false"
          :title="t('c5AiStudio.mcp.invalid')"
        />
        <p v-for="(message, name) in fieldErrors" :key="name" class="debug-error">
          {{ name }} · {{ t(message) }}
        </p>
      </div>
      <ElForm
        v-else
        label-position="top"
        :disabled="debugging"
        class="debug-fields"
        @submit.prevent="runDebug"
      >
        <ElFormItem
          v-for="field in fields"
          :key="field.name"
          :label="field.name"
          :required="field.required"
          :error="fieldErrors[field.name] ? t(fieldErrors[field.name]) : ''"
        >
          <ElSelect
            v-if="field.type === 'enum'"
            :model-value="selectedOption(field)"
            clearable
            @update:model-value="setField(field.name, field.enum?.[$event])"
          >
            <ElOption
              v-for="(option, index) in field.enum"
              :key="index"
              :value="index"
              :label="String(option)"
            />
          </ElSelect>
          <ElSwitch
            v-else-if="field.type === 'boolean'"
            :model-value="values[field.name] === true"
            @update:model-value="setField(field.name, $event)"
          />
          <ElInputNumber
            v-else-if="field.type === 'number' || field.type === 'integer'"
            :model-value="numericValue(field.name)"
            :min="field.minimum"
            :max="field.maximum"
            @update:model-value="setField(field.name, $event)"
          />
          <ElInput
            v-else
            :model-value="String(values[field.name] ?? '')"
            :type="field.type === 'json' ? 'textarea' : 'text'"
            :rows="4"
            :class="{ 'raw-editor': field.type === 'json' }"
            @update:model-value="setField(field.name, $event)"
          />
          <span v-if="field.description" class="field-hint">{{ field.description }}</span>
        </ElFormItem>
      </ElForm>
      <div v-if="debugResult" role="status">
        <div class="debug-bar">
          <ElTag :type="debugResult.ok ? 'success' : 'danger'">
            {{ debugResult.ok ? t('c5AiStudio.mcp.success') : t('c5AiStudio.mcp.failed') }}
          </ElTag>
          <span class="tabular-nums">{{ debugResult.durationMs }} ms</span>
          <ElTag v-if="debugResult.isJson" type="info">JSON</ElTag>
          <ElButton data-gate-ignore="shell" link @click="copyResult">{{
            t('c5AiStudio.mcp.copy')
          }}</ElButton>
        </div>
        <pre class="art-code-pre debug-out">{{ debugResult.text }}</pre>
      </div>
      <template #footer>
        <ElButton
          data-gate-action="edit"
          type="primary"
          :loading="debugging"
          :disabled="pulling"
          @click="runDebug"
          >{{ t('aiForm.debug') }}</ElButton
        >
      </template>
    </ElDialog>
  </div>
</template>
<script setup lang="ts">
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { useI18n } from 'vue-i18n'
  import type { FormInstance } from 'element-plus'
  import { requiredRule } from '../shared/formRules'
  import type { ColumnOption } from '@/types/component'
  import { computed, h, onMounted, reactive, ref, nextTick } from 'vue'
  import { ElButton, ElMessage, ElMessageBox, ElSwitch } from 'element-plus'
  import { useMcpList } from './useMcpList'
  import { cardMetaOf, mcpRequired } from './mcpCard'
  import { useClipboard, useWindowSize } from '@vueuse/core'
  import {
    parseMcpToolsPayload,
    extractSchemaFields,
    buildInitialFormValues,
    formValuesToJson,
    jsonToFormValues,
    validateSchemaValues,
    formatDebugResult,
    type McpToolDescriptor,
    type SchemaFieldDescriptor
  } from './mcpDebugger'
  import {
    type AiId,
    fetchAiMcpPage,
    fetchAiMcpServerList,
    fetchDebugAiMcp,
    fetchDefaultAiMcp,
    fetchLockAiMcp,
    fetchParseAiMcp,
    fetchRemoveAiMcp,
    fetchSaveAiMcp,
    fetchToggleAiMcpServer
  } from '../../api'
  defineOptions({ name: 'AiMcp' })
  const { t, locale } = useI18n()
  const formLabelWidth = computed(() => (locale.value === 'en' ? '156px' : '96px'))
  const httpUrlLabelWidth = computed(() => (locale.value === 'en' ? '176px' : '160px'))
  const formRef = ref<FormInstance>()
  const category = ref('')
  const keyword = ref('')
  const {
    records,
    loading,
    loadError,
    loadErrorLead,
    loadErrorIdPart,
    liveText,
    filtered,
    reload: reloadList,
    invalidate: invalidateList
  } = useMcpList({
    fetchPage: fetchAiMcpPage,
    category,
    keyword,
    t
  })

  const { width: viewportWidth } = useWindowSize()
  /** 768 以下添加 / 编辑弹窗的标签放到输入框上方 */
  const narrowForm = computed(() => viewportWidth.value < 768)
  /** ≤640：弹窗贴近顶部（12px），高度限制在视口内，只让弹窗内容区滚动 */
  const narrowDialog = computed(() => viewportWidth.value <= 640)
  const visible = ref(false)
  const saving = ref(false)
  const form = reactive<Record<string, any>>({})
  const parsedTools = ref<any[]>([])
  const debugVisible = ref(false)
  const debugging = ref(false)
  const debugId = ref<AiId>()
  const tools = ref<McpToolDescriptor[]>([])
  const toolIndex = ref(0)
  const activeTool = computed(() => tools.value[toolIndex.value])
  const fields = computed(() => extractSchemaFields(activeTool.value?.inputSchema))
  const values = ref<Record<string, unknown>>({})
  const rawJson = ref('{}')
  const rawMode = ref(false)
  const submitted = ref(false)
  const pulling = ref(false)
  const pullFailed = ref(false)
  const debugResult = ref<{ ok: boolean; durationMs: number; text: string; isJson: boolean }>()
  const { copy } = useClipboard({ legacy: true })
  let debugGeneration = 0
  const rawValues = computed(() => {
    try {
      return jsonToFormValues(fields.value, rawJson.value)
    } catch {
      return null
    }
  })
  const fieldErrors = computed<Record<string, string>>(() => {
    const source = rawMode.value ? rawValues.value : values.value
    return submitted.value && source
      ? validateSchemaValues(fields.value, source)
      : Object.create(null)
  })
  const serverLoading = ref(false)
  const servers = ref<any[]>([])
  const serverColumns = computed<ColumnOption[]>(() => [
    { prop: 'name', label: t('aiMcpList.colTool'), minWidth: 160 },
    { prop: 'description', label: t('aiMcpList.colDescription'), minWidth: 200 },
    {
      prop: 'enabled',
      label: t('aiMcpList.colEnabled'),
      width: 100,
      showOverflowTooltip: false,
      formatter: (row: any) =>
        h(ElSwitch, {
          modelValue: row.status === 1,
          'onUpdate:modelValue': async (v: string | number | boolean) => {
            try {
              await fetchToggleAiMcpServer({ id: row.id, status: v ? 1 : 0 })
              row.status = v ? 1 : 0
              await reload()
            } catch {
              /* 失败时开关保持原样 */
            }
          }
        })
    }
  ])

  function onReset() {
    keyword.value = ''
    void reload()
  }

  async function reload() {
    if (category.value === 'server') {
      invalidateList()
      serverLoading.value = true
      try {
        servers.value = (await fetchAiMcpServerList()) || []
      } finally {
        serverLoading.value = false
      }
      return
    }
    return reloadList()
  }
  function openEdit(row?: any) {
    Object.keys(form).forEach((k) => delete form[k])
    Object.assign(
      form,
      row ? { ...row, apiKey: '' } : { protocolType: 'SSE', category: 'custom', status: 1 }
    )
    parsedTools.value = []
    visible.value = true
    nextTick(() => formRef.value?.clearValidate())
  }
  async function parseTools() {
    if (!form.id) {
      ElMessage.error(t('aiMcpList.saveFirst'))
      return
    }
    try {
      const r = await fetchParseAiMcp({ id: form.id })
      const raw = r?.toolsJson
      parsedTools.value = Array.isArray(raw) ? raw : []
      if (typeof raw === 'string') {
        try {
          const parsed = JSON.parse(raw)
          parsedTools.value = Array.isArray(parsed) ? parsed : []
        } catch {
          parsedTools.value = []
        }
      }
    } catch {
      parsedTools.value = []
    }
  }
  async function save() {
    if (!(await formRef.value?.validate().catch(() => false))) return
    saving.value = true
    try {
      const payload: Record<string, any> = {
        id: form.id,
        name: form.name,
        description: form.description,
        category: form.category,
        protocolType: form.protocolType,
        // 显式带上库里字段 transport（小写）：只传 protocolType 时靠实体 setter 映射，
        // 若对象里还混着旧 transport（编辑回显整行），两个键谁先谁后就看序列化顺序了
        transport:
          form.protocolType === 'SSE'
            ? 'sse'
            : form.protocolType === 'STDIO'
              ? 'stdio'
              : form.protocolType === 'HTTP'
                ? 'http'
                : form.protocolType?.toLowerCase(),
        sseUrl: form.sseUrl,
        command: form.command,
        envJson: form.envJson,
        status: form.status
      }
      if (form.apiKey) payload.apiKey = form.apiKey
      await fetchSaveAiMcp(payload)
      visible.value = false
      await reload()
    } catch {
      /* 失败时弹窗留着，方便改完再保存 */
    } finally {
      saving.value = false
    }
  }
  function debug(row: { id: AiId; toolsJson?: unknown }) {
    debugId.value = row.id
    pulling.value = pullFailed.value = debugging.value = false
    tools.value = parseMcpToolsPayload(row.toolsJson)
    selectTool(0)
    debugVisible.value = true
  }

  function closeDebug() {
    debugGeneration++
    debugId.value = undefined
    pulling.value = false
    debugging.value = false
  }

  function selectTool(index: number) {
    debugGeneration++
    toolIndex.value = index
    values.value = buildInitialFormValues(fields.value)
    rawJson.value = formValuesToJson(fields.value, values.value)
    rawMode.value = !fields.value.length
    submitted.value = false
    debugResult.value = undefined
  }

  async function pullTools() {
    const id = debugId.value
    if (id == null || pulling.value) return
    const generation = debugGeneration
    pulling.value = true
    pullFailed.value = false
    try {
      const response = await fetchParseAiMcp({ id })
      if (generation !== debugGeneration) return
      tools.value = parseMcpToolsPayload(response?.toolsJson ?? response?.tools)
      if (tools.value.length) {
        pulling.value = false
        selectTool(0)
      } else pullFailed.value = true
    } catch {
      if (generation === debugGeneration) pullFailed.value = true
    } finally {
      if (generation === debugGeneration) pulling.value = false
    }
  }

  function setField(name: string, value: unknown) {
    values.value = { ...values.value, [name]: value }
  }

  function selectedOption(field: SchemaFieldDescriptor) {
    const index = field.enum?.indexOf(values.value[field.name]) ?? -1
    return index < 0 ? undefined : index
  }

  function numericValue(name: string) {
    const value = values.value[name]
    return typeof value === 'number' ? value : undefined
  }

  function switchMode(raw: boolean) {
    if (rawMode.value === raw) return
    if (raw) {
      try {
        rawJson.value = formValuesToJson(fields.value, values.value)
      } catch {
        submitted.value = true
        ElMessage.warning(t('c5AiStudio.mcp.invalid'))
        return
      }
    } else {
      if (!rawValues.value) {
        ElMessage.warning(t('c5AiStudio.mcp.invalid'))
        return
      }
      values.value = rawValues.value
    }
    rawMode.value = raw
  }

  function formatRaw() {
    if (!rawValues.value) {
      ElMessage.warning(t('c5AiStudio.mcp.invalid'))
      return
    }
    rawJson.value = formatDebugResult(rawJson.value).text
  }

  async function runDebug() {
    const id = debugId.value
    if (id == null || debugging.value || pulling.value) return
    debugResult.value = undefined
    submitted.value = true
    if ((rawMode.value && !rawValues.value) || Object.keys(fieldErrors.value).length) return
    const args = rawMode.value ? rawJson.value : formValuesToJson(fields.value, values.value)
    const prompt = activeTool.value
      ? JSON.stringify({ name: activeTool.value.name, arguments: JSON.parse(args) })
      : args
    const generation = debugGeneration
    debugging.value = true
    const started = performance.now()
    const elapsed = () => Math.round(performance.now() - started)
    try {
      const r = await fetchDebugAiMcp({ id, prompt })
      if (generation !== debugGeneration) return
      const ok = r?.ok !== false && r?.success !== false
      debugResult.value = {
        ok,
        durationMs: elapsed(),
        ...formatDebugResult(r?.result ?? r?.content ?? r?.errorSummary ?? r?.message ?? r)
      }
    } catch (error: unknown) {
      if (generation !== debugGeneration) return
      debugResult.value = {
        ok: false,
        durationMs: elapsed(),
        ...formatDebugResult(error instanceof Error ? error.message : t('aiMcpList.debugFailed'))
      }
    } finally {
      if (generation === debugGeneration) debugging.value = false
    }
  }

  async function copyResult() {
    if (!debugResult.value) return
    try {
      await copy(debugResult.value.text)
      ElMessage.success(t('c5AiStudio.mcp.copied'))
    } catch {
      ElMessage.error(t('common.copyFailed'))
    }
  }
  async function setDefault(row: any) {
    try {
      await fetchDefaultAiMcp(row.id)
      await reload()
    } catch {
      /* 失败提示由请求层展示 */
    }
  }
  async function toggleLock(row: any) {
    try {
      await fetchLockAiMcp({ id: row.id, lockFlag: row.lockFlag === 1 ? 0 : 1 })
      await reload()
    } catch {
      /* 失败提示由请求层展示 */
    }
  }
  async function remove(row: any) {
    try {
      await ElMessageBox.confirm(
        t('aiMcpList.removeConfirm', { name: row.name }),
        t('aiMcpList.confirmTitle')
      )
    } catch {
      return
    }
    try {
      await fetchRemoveAiMcp(row.id)
      await reload()
    } catch {
      /* 失败提示由请求层展示 */
    }
  }
  onMounted(reload)
</script>
<style scoped>
  .meta {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 14px;
    align-items: center;
    padding: 8px 10px;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    line-height: 1.45;
    color: var(--art-gray-600);
    background: var(--art-surface-subtle);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: var(--art-radius-sm, 6px);
  }

  .locked-hint {
    display: flex;
    gap: 6px;
    align-items: center;
    font-size: 12px;
    color: var(--el-color-warning);
  }

  .locked-hint__icon {
    flex-shrink: 0;
    font-size: 13px;
  }

  .art-resource-card__footer {
    flex-wrap: nowrap;
    gap: 4px;
  }

  .mcp-card-more-trigger {
    box-sizing: border-box;
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: 26px;
    height: 26px;
    padding: 0;
    margin-left: auto;
    font-size: 14px;
    color: var(--art-gray-600);
    cursor: pointer;
    background: transparent;
    border: none;
    border-radius: 5px;
    transition:
      background-color 0.15s ease,
      color 0.15s ease;
  }

  .mcp-card-more-trigger:hover {
    color: var(--art-gray-900);
    background-color: var(--art-hover-color);
  }

  .mcp-card-more-trigger:focus-visible {
    outline: none;
    box-shadow: var(--art-focus-ring);
  }

  .mcp-server-empty {
    display: flex;
    flex: 1;
    align-items: center;
    justify-content: center;
    min-height: 320px;
  }

  /*
   * 编号段是一个 inline-block：在父行里不可拆，放不下就整段换到下一行；
   * 宽度按内容收缩（最多 100%），整段放得进一行时内部不断开。
   * 不用 white-space: nowrap：错误态在卡片网格的一列里，641–1440 宽时列宽可低到 280px 左右，
   * 32 位编号整段放不进时 nowrap 会横向溢出；这里放不进才在段内折行（overflow-wrap 兜底）。
   */
  .mcp-load-error__id {
    display: inline-block;
    max-width: 100%;
    overflow-wrap: anywhere;
  }

  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    white-space: nowrap;
    border: 0;
    clip-path: inset(50%);
  }

  .debug-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin: 12px 0;
  }

  .debug-bar .el-button {
    margin-left: 0;
  }

  .debug-fields :deep(.el-form-item__error) {
    position: static;
    width: 100%;
    line-height: 1.5;
  }

  .debug-fields :deep(.el-form-item__label),
  .field-hint,
  .debug-error {
    height: auto;
    overflow-wrap: anywhere;
  }

  .field-hint {
    width: 100%;
    font-size: 13px;
    line-height: 1.6;
    color: var(--el-text-color-regular);
  }

  .debug-error {
    color: var(--el-color-danger);
  }

  .raw-editor :deep(textarea),
  .debug-out {
    font-family: ui-monospace, monospace;
  }

  .debug-out {
    max-height: 240px;
    margin-top: 12px;
    overflow: auto;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
</style>
<style>
  .ai-mcp-dialog.el-dialog {
    display: flex;
    flex-direction: column;
    max-height: calc(100vh - 32px);
  }

  .ai-mcp-dialog .el-dialog__body {
    flex: 1;
    min-height: 0;
    overflow: auto;
  }

  .mcp-card-more-popper.el-popover {
    min-width: 140px;
    padding: 6px;
  }

  .mcp-card-more-menu {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .mcp-card-more-menu .el-button.is-link {
    justify-content: flex-start;
    width: 100%;
    height: 30px;
    padding: 0 8px;
    margin-left: 0;
    font-size: 13px;
    border-radius: 5px;
  }

  .mcp-card-more-menu .el-button.is-link:hover {
    background-color: var(--art-hover-color);
  }

  .mcp-card-more-menu .el-button.is-link .btn-icon {
    margin-right: 6px;
  }

  /*
   * 窄屏：默认 margin-top 15vh 加上 max-height，弹窗底部会超出视口，外层遮罩也跟着滚，变成双层滚动。
   * 这里配合 top="12px" 把弹窗限制在视口内（上下各 12px），头部和页脚固定，只有内容区一层滚动。
   */
  @media (width <= 640px) {
    .ai-mcp-dialog.el-dialog {
      max-height: calc(100vh - 24px);
      margin-bottom: 0;
    }
  }
</style>
