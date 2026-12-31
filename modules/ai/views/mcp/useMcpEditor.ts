import { ref, reactive, nextTick, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, type FormInstance } from 'element-plus'
import { fetchParseAiMcp, fetchSaveAiMcp } from '../../api'
import { parseMcpToolsPayload, type McpToolDescriptor } from './mcpDebugger'
import type { McpRow } from './useMcpList'
import { useEditDialog } from '../datasource/useEditDialog'
import { useLatestRequest } from '../datasource/useLatestRequest'

export function useMcpEditor(reload: () => Promise<void>) {
  const { t } = useI18n()
  const visible = ref(false)
  const form = reactive<Partial<McpRow> & { apiKey?: string }>({})
  const formRef = ref<FormInstance>()
  const parsedTools = ref<McpToolDescriptor[]>([])
  const parser = useLatestRequest()
  const { beforeClose, saving, confirming, resetForm, submit } = useEditDialog(form, [
    'name',
    'description',
    'category',
    'protocolType',
    'sseUrl',
    'command',
    'envJson',
    'apiKey',
    'status'
  ])

  function clearTools() {
    parser.invalidate()
    parsedTools.value = []
  }
  watch(
    visible,
    (open) => {
      if (!open) {
        clearTools()
        form.apiKey = ''
      }
    },
    { flush: 'sync' }
  )

  function openEdit(row?: McpRow) {
    if (saving.value || confirming.value || visible.value) return
    clearTools()
    resetForm(row ? { ...row, apiKey: '' } : { protocolType: 'SSE', category: 'custom', status: 1 })
    visible.value = true
    nextTick(() => formRef.value?.clearValidate())
  }
  function cancel() {
    void beforeClose(() => {
      visible.value = false
    })
  }
  function parseTools() {
    const id = form.id
    if (id == null) {
      ElMessage.error(t('aiMcpList.saveFirst'))
      return
    }
    if (!visible.value || saving.value || parser.loading.value) return
    parsedTools.value = []
    return parser.load(
      () => fetchParseAiMcp({ id }),
      (r) => {
        parsedTools.value = parseMcpToolsPayload(r?.toolsJson ?? r?.tools)
        if (!parsedTools.value.length) ElMessage.warning(t('c5AiStudio.mcp.noTools'))
      }
    )
  }
  function save() {
    if (!visible.value) return
    return submit(
      () => formRef.value?.validate(),
      () =>
        fetchSaveAiMcp({
          id: form.id,
          name: form.name,
          description: form.description,
          category: form.category,
          protocolType: form.protocolType,
          transport: form.protocolType?.toLowerCase(),
          sseUrl: form.sseUrl,
          command: form.command,
          envJson: form.envJson,
          status: form.status,
          ...(form.apiKey ? { apiKey: form.apiKey } : {})
        }),
      () => {
        visible.value = false
        void reload()
      }
    )
  }
  return {
    form,
    formRef,
    visible,
    parsedTools,
    parsing: parser.loading,
    parseFailed: parser.failed,
    openEdit,
    parseTools,
    save,
    saving,
    beforeClose,
    cancel
  }
}
