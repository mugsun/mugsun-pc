import { computed, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { useI18n } from 'vue-i18n'
import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
import { cloneFormValue } from '@/utils/form/deepClone'
import { fetchGenMeta, fetchSaveGenMeta, type GenMeta } from '@/api/system-manage'
import {
  namingKey,
  setNamingValue,
  validateNaming,
  type Naming,
  type NamingField
} from './codePreviewHelper'
import type { TableTarget } from './useGenPreview'

export function useGenConfig() {
  const { t } = useI18n()
  type Config = GenMeta['table'] & Naming
  const configSaving = ref(false)
  // 字段配置
  const configVisible = ref(false)
  const configTable = ref<Config | null>(null)
  const configColumns = ref<GenMeta['columns']>([])
  let configSeq = 0
  let configId: TableTarget['id'] | null = null
  const updateName = (key: NamingField, value: string) => {
    if (configTable.value) setNamingValue(configTable.value, key, value)
  }
  const namingErrors = computed(() => validateNaming(configTable.value ?? {}))
  const validNames = (data: Naming) => {
    const errors = validateNaming(data)
    if (!errors.length) return true
    ElMessage.warning(errors.map((key) => t('c5LowcodeGen.validation.' + key)).join(' '))
    return false
  }

  const guard = useFormDirtyGuard(
    () => ({ table: configTable.value, columns: configColumns.value }),
    {
      enabled: configVisible,
      watchRouteLeave: true
    }
  )
  const beforeConfigClose = async (done: () => void) => {
    const seq = configSeq
    if (configSaving.value || !(await guard.confirmDiscard())) return
    if (seq === configSeq && !configSaving.value) done()
  }
  const closeConfig = () => {
    configSeq++
    configId = null
    configVisible.value = false
    configSaving.value = false
  }

  const openConfig = async ({ id }: Pick<TableTarget, 'id'>): Promise<void> => {
    closeConfig()
    const seq = configSeq
    try {
      const meta = await fetchGenMeta(id)
      if (seq !== configSeq || !meta?.table) return
      configId = id
      configTable.value = meta.table
      configColumns.value = (meta.columns ?? []).map((col) => ({
        ...col,
        isList: col.isList === 1 ? 1 : 0,
        isEdit: col.isEdit === 1 ? 1 : 0,
        isQuery: col.isQuery === 1 ? 1 : 0
      }))
      guard.markClean()
      configVisible.value = true
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const saveConfig = async (): Promise<void> => {
    if (!configVisible.value || configSaving.value || configId === null) return
    if (!configTable.value || !validNames(configTable.value)) return
    const seq = configSeq
    const id = configId
    const isCurrent = () => seq === configSeq && configId === id && configVisible.value
    configSaving.value = true
    try {
      const snapshot = cloneFormValue({ table: configTable.value, columns: configColumns.value })
      // 仅在请求副本上同步别名，基线保留提交时的表单结构。
      const payload = { ...snapshot, table: { ...snapshot.table } }
      for (const key of ['packageName', 'className'] as const) {
        const value = payload.table[namingKey(payload.table, key)]
        if (value != null) setNamingValue(payload.table, key, value)
      }
      await fetchSaveGenMeta(payload)
      if (!isCurrent()) return
      guard.markClean(snapshot)
      if (guard.isDirty.value) {
        ElMessage.warning(t('common.dirtyGuard.changedDuringSave'))
        return
      }
      closeConfig()
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      if (isCurrent()) configSaving.value = false
    }
  }

  return {
    configSaving,
    configVisible,
    configTable,
    configColumns,
    namingErrors,
    updateName,
    validNames,
    beforeConfigClose,
    closeConfig,
    openConfig,
    saveConfig
  }
}
