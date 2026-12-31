import { computed, onScopeDispose, ref, type Ref } from 'vue'
import { fetchAiDatasourceTables } from '../../api'

interface Draft {
  tables: string[]
  bizDesc: string
}
type Table = string | { name?: string; tableName?: string; comment?: string }

export function useDatasetSchema(source: Ref<string>) {
  const selectedTables = ref<string[]>([])
  const tableOptions = ref<{ key: string; label: string }[]>([])
  const bizDesc = ref('')
  const drafts = new Map<string, Draft>()
  const loaded = ref('')
  const loadingSchema = ref(false)
  const schemaFailed = ref(false)
  let generation = 0
  let disposed = false
  function resetSchema() {
    generation++
    drafts.clear()
    selectedTables.value = []
    tableOptions.value = []
    bizDesc.value = loaded.value = ''
    loadingSchema.value = schemaFailed.value = false
  }
  onScopeDispose(() => {
    disposed = true
    resetSchema()
  })
  const canSave = computed(
    () =>
      !!loaded.value &&
      loaded.value === source.value &&
      selectedTables.value.every((name) => tableOptions.value.some((option) => option.key === name))
  )

  async function loadSchema(initial?: Draft) {
    if (disposed) return
    if (loaded.value)
      drafts.set(loaded.value, { tables: [...selectedTables.value], bizDesc: bizDesc.value })
    const id = source.value
    const seq = ++generation
    if (initial && id) drafts.set(id, initial)
    loaded.value = ''
    selectedTables.value = []
    tableOptions.value = []
    bizDesc.value = ''
    schemaFailed.value = false
    loadingSchema.value = !!id
    if (!id) return
    try {
      const schema: unknown = await fetchAiDatasourceTables(id)
      if (seq !== generation || source.value !== id) return
      const tables = Array.isArray(schema) ? schema : (schema as { tables?: Table[] })?.tables
      if (!Array.isArray(tables)) {
        schemaFailed.value = true
        return
      }
      tableOptions.value = tables.flatMap((table: Table) => {
        const key = typeof table === 'string' ? table : table.name || table.tableName
        const comment = typeof table === 'string' ? '' : table.comment
        return key ? [{ key, label: comment ? key + ' (' + comment + ')' : key }] : []
      })
      const draft = drafts.get(id)
      selectedTables.value = (draft?.tables || []).filter((name) =>
        tableOptions.value.some((t) => t.key === name)
      )
      bizDesc.value = draft?.bizDesc || ''
      loaded.value = id
    } catch {
      if (seq === generation && source.value === id) schemaFailed.value = true
    } finally {
      if (seq === generation) loadingSchema.value = false
    }
  }
  return {
    selectedTables,
    tableOptions,
    bizDesc,
    canSave,
    loadingSchema,
    schemaFailed,
    loadSchema,
    resetSchema
  }
}
