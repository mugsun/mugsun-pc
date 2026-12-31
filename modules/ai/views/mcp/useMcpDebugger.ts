import { computed, ref, onScopeDispose } from 'vue'
import { useI18n } from 'vue-i18n'
import { useClipboard } from '@vueuse/core'
import { ElMessage } from 'element-plus'
import { type AiId, fetchParseAiMcp, fetchDebugAiMcp } from '../../api'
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

export function useMcpDebugger() {
  const { t } = useI18n()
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
    debugResult.value = undefined
    tools.value = []
    values.value = {}
    rawJson.value = '{}'
    pulling.value = false
    debugging.value = false
  }

  function selectTool(index: number) {
    debugGeneration++
    pulling.value = debugging.value = false
    toolIndex.value = index
    values.value = buildInitialFormValues(fields.value)
    rawJson.value = formValuesToJson(fields.value, values.value)
    rawMode.value = !fields.value.length
    submitted.value = false
    debugResult.value = undefined
  }

  async function pullTools() {
    const id = debugId.value
    if (id == null || debugging.value || pulling.value) return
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
    const generation = debugGeneration
    try {
      await copy(debugResult.value.text)
      if (generation === debugGeneration) ElMessage.success(t('c5AiStudio.mcp.copied'))
    } catch {
      if (generation === debugGeneration) ElMessage.error(t('common.copyFailed'))
    }
  }

  onScopeDispose(closeDebug)
  return {
    debugVisible,
    debug,
    closeDebug,
    runDebug,
    debugging,
    pulling,
    rawJson,
    tools,
    pullFailed,
    debugResult,
    pullTools,
    controls: {
      toolIndex,
      activeTool,
      fields,
      values,
      rawMode,
      rawValues,
      fieldErrors,
      selectTool,
      switchMode,
      formatRaw,
      selectedOption,
      numericValue,
      setField,
      copyResult
    }
  }
}
