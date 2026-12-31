import { computed, ref, watch, onBeforeUnmount } from 'vue'
import { ElMessage } from 'element-plus'
import { useI18n } from 'vue-i18n'
import { useAsyncSession } from '@/hooks/core/useAsyncSession'
import { copyText } from '@/utils/clipboard'
import { fetchGenPreviewMeta } from '@/api/system-manage'
import {
  codeLines,
  fileLayer,
  fileTree,
  filterFiles,
  layers,
  type Layer,
  type Naming,
  type FileNode
} from './codePreviewHelper'

export interface TableTarget extends Naming {
  id: string | number
  tableName: string
}

export function useGenPreview(closeConfig: () => void) {
  const { t } = useI18n()
  interface CodePreview extends TableTarget {
    code: Record<string, string>
    activeTab: string
  }
  const previewSession = useAsyncSession<CodePreview, TableTarget['id']>()
  const {
    data: preview,
    targetKey: previewId,
    status: previewStatus,
    reset: resetPreview
  } = previewSession

  const previewQuery = ref('')
  const previewLayer = ref<Layer>('all')
  const copied = ref(false)
  let copyTimer: ReturnType<typeof setTimeout> | undefined
  let copyVersion = 0
  const clearCopy = () => {
    copyVersion++
    clearTimeout(copyTimer)
    copyTimer = undefined
    copied.value = false
  }
  const codeTabs = computed(() => {
    const labels: Record<string, string> = {
      entity: 'Entity',
      mapper: 'Mapper',
      childEntity: 'ChildEntity',
      childMapper: 'ChildMapper',
      service: 'Service',
      controller: 'Controller',
      vue: t('pages.system.gen.tabVue'),
      api: 'api.ts',
      type: 'type.ts',
      menu: t('pages.system.gen.tabMenu')
    }
    return Object.keys(preview.value?.code ?? {}).map((key) => ({
      key,
      label: Object.hasOwn(labels, key) ? labels[key] : key,
      layer: fileLayer(key)
    }))
  })

  const layerCounts = computed(() =>
    layers.map((layer) => ({
      layer,
      count: filterFiles(codeTabs.value, previewQuery.value, layer).length
    }))
  )
  const visibleFiles = computed(() =>
    filterFiles(codeTabs.value, previewQuery.value, previewLayer.value)
  )
  const tree = computed(() => fileTree(visibleFiles.value))
  const lines = computed(() => codeLines(preview.value?.code[preview.value.activeTab] ?? ''))
  const selectFile = (file: FileNode) => {
    if (preview.value && file.key) preview.value.activeTab = file.key
  }
  watch(
    preview,
    () => {
      previewQuery.value = ''
      previewLayer.value = 'all'
      clearCopy()
    },
    { flush: 'sync' }
  )
  watch(visibleFiles, (files) => {
    if (preview.value) preview.value.activeTab = files[0]?.key ?? ''
  })
  watch(() => preview.value?.activeTab, clearCopy, { flush: 'sync' })
  onBeforeUnmount(clearCopy)
  const previewNames = ref<Naming>({})

  const openPreview = async (row: TableTarget): Promise<void> => {
    const { id, tableName } = row
    if (previewStatus.value === 'loading' && previewId.value === id) return
    closeConfig()
    previewNames.value = { ...row }
    await previewSession.run(id, async () => {
      const code = await fetchGenPreviewMeta(id)
      const [activeTab] = Object.keys(code ?? {})
      if (
        typeof code !== 'object' ||
        !activeTab ||
        Array.isArray(code) ||
        !Object.values(code).every((text) => typeof text === 'string')
      ) {
        throw new TypeError(t('pages.system.gen.retryPreview'))
      }
      return { id, tableName, code, activeTab }
    })
  }

  const copyActiveCode = async (): Promise<void> => {
    const current = preview.value
    const content = current?.code[current.activeTab]
    if (!content) return
    clearCopy()
    const version = copyVersion
    try {
      const ok = await copyText(content)
      if (version !== copyVersion) return
      if (!ok) {
        ElMessage.warning(t('common.copyFailed'))
        return
      }
      copied.value = true
      copyTimer = setTimeout(clearCopy, 2000)
      ElMessage.success(t('common.copied'))
    } catch {
      if (version === copyVersion) ElMessage.warning(t('common.copyFailed'))
    }
  }

  return {
    preview,
    previewId,
    previewStatus,
    resetPreview,
    previewQuery,
    previewLayer,
    copied,
    layerCounts,
    visibleFiles,
    tree,
    lines,
    selectFile,
    previewNames,
    openPreview,
    copyActiveCode
  }
}
