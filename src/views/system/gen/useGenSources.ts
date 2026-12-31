import { computed, reactive, ref, onBeforeUnmount, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  fetchGenDatasource,
  fetchGenDatasourceOptions,
  fetchEnabledGenScheme,
  fetchGenTables,
  type GenScheme,
  type GenDatasource
} from '@/api/system-manage'

export function useGenSources() {
  const { t } = useI18n()
  type TableOption = Awaited<ReturnType<typeof fetchGenTables>>[number]
  const datasource = ref<GenDatasource>({})
  const sources = ref<Array<{ id: string; dsName: string }>>([])
  const sourceId = ref('primary')
  const scheme = ref<GenScheme | null>(null)
  const selectedSource = computed(
    () => sources.value.find((item) => String(item.id) === sourceId.value) || null
  )
  const tables = ref<TableOption[]>([])
  const defaults = {
    tableName: '',
    moduleName: 'system',
    basePackage: 'com.mugsun.boot',
    tablePrefix: '',
    author: 'mugsun'
  }
  const importForm = reactive({ ...defaults })

  const tableLabel = (tb: TableOption): string =>
    tb.comment
      ? t('pages.system.gen.tableLabelFmt', { name: tb.name || tb.tableName, comment: tb.comment })
      : tb.name || tb.tableName

  let tableSeq = 0
  const loadSourceTables = async () => {
    const seq = ++tableSeq
    const id = sourceId.value
    importForm.tableName = ''
    tables.value = []
    try {
      const result = await fetchGenTables(id === 'primary' ? undefined : id)
      if (seq === tableSeq && id === sourceId.value) tables.value = result ?? []
    } catch {
      // The new source stays empty on failure. Never erase a newer selection.
    }
  }

  let disposed = false
  onBeforeUnmount(() => {
    disposed = true
    tableSeq++
  })
  onMounted(async () => {
    void loadSourceTables()
    const [ds, opts, enabled] = await Promise.allSettled([
      fetchGenDatasource(),
      fetchGenDatasourceOptions(),
      fetchEnabledGenScheme()
    ])
    if (disposed) return
    if (ds.status === 'fulfilled') datasource.value = ds.value || {}
    if (opts.status === 'fulfilled') sources.value = opts.value || []
    if (enabled.status === 'fulfilled' && enabled.value) {
      scheme.value = enabled.value
      // Metadata may arrive after editing has started. Fill only untouched defaults.
      for (const key of ['moduleName', 'basePackage', 'tablePrefix', 'author'] as const) {
        const value = enabled.value[key]
        if (value && importForm[key] === defaults[key]) importForm[key] = value
      }
    }
  })

  return {
    datasource,
    sources,
    sourceId,
    scheme,
    selectedSource,
    tables,
    importForm,
    tableLabel,
    loadSourceTables
  }
}
