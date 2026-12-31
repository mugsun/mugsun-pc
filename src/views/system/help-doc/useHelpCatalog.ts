import { nextTick, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { useDeleteConfirmation } from '../shared/useDeleteConfirmation'
import type { ButtonMoreItem } from '@/components/core/forms/art-button-more/index.vue'
import { hasPerm } from '@/utils/permission'
import {
  fetchHelpCatalogTree,
  fetchHelpDocPage,
  fetchRemoveHelpCatalog,
  fetchRemoveHelpDoc,
  type fetchHelpDocDetail
} from '@/api/help-doc'

export type RecordId = string | number
export type Catalog = {
  id: RecordId
  name: string
  children?: Catalog[]
  sort?: number
  parentId?: RecordId
}
export type DocumentRow = Awaited<ReturnType<typeof fetchHelpDocDetail>> & { id: RecordId }

export function findCatalog(rows: Catalog[], id?: string | number): Catalog | undefined {
  if (id == null) return
  for (const row of rows) {
    if (String(row.id) === String(id)) return row
    const child = row.children && findCatalog(row.children, id)
    if (child) return child
  }
}

interface Actions {
  clearSelection: () => void
  resetSearch: () => Promise<unknown>
  refreshRemove: () => Promise<unknown>
  showCatalogDialog: (mode: 'add', row: Catalog) => Promise<void>
  showBindingDialog: (row: DocumentRow) => Promise<void>
}

export function useHelpCatalog(actions: Actions) {
  const { t } = useI18n()
  const catalogTableRef = ref<{ setCurrentRow: (row: Catalog) => void }>()
  const catalogTree = ref<Catalog[]>([])
  const catalogLoading = ref(true)
  const selectedCatalog = ref<Catalog | null>(null)

  let sequence = 0
  let disposed = false
  onBeforeUnmount(() => {
    disposed = true
    sequence++
  })

  const loadCatalogTree = async () => {
    if (disposed) return false
    const request = ++sequence
    catalogLoading.value = true
    try {
      const rows = await fetchHelpCatalogTree()
      if (request !== sequence) return false
      catalogTree.value = rows ?? []
      const current = findCatalog(catalogTree.value, selectedCatalog.value?.id)
      selectedCatalog.value = current ?? null
      if (current) {
        void nextTick(() => {
          if (request === sequence && selectedCatalog.value === current)
            catalogTableRef.value?.setCurrentRow(current)
        })
      }
      return true
    } finally {
      if (request === sequence) catalogLoading.value = false
    }
  }

  const listDocuments = async ({
    pageNum,
    pageSize,
    title,
    catalogId
  }: {
    pageNum: number
    pageSize: number
    title?: string
    catalogId?: number | string
  }) => {
    if (!catalogTree.value.length && !(await loadCatalogTree()))
      return { records: [], totalRow: 0, pageNumber: 1 }
    const catalog = findCatalog(catalogTree.value, catalogId) ?? catalogTree.value[0]
    if (!catalog) return { records: [], totalRow: 0, pageNumber: 1 }
    if (selectedCatalog.value?.id !== catalog.id) {
      selectedCatalog.value = catalog
      void nextTick(() => {
        if (!disposed && selectedCatalog.value === catalog)
          catalogTableRef.value?.setCurrentRow(catalog)
      })
    }
    const page = await fetchHelpDocPage({ pageNum, pageSize, title, catalogId: catalog.id })
    return { pageNumber: pageNum, ...page }
  }

  const confirmRemoval = useDeleteConfirmation('pages.system.helpDoc.removeTitle')
  const removeCatalog = ({ id, name }: Catalog) =>
    confirmRemoval(
      t('pages.system.helpDoc.removeCatalogConfirm', { name }),
      () => fetchRemoveHelpCatalog(id),
      async () => {
        if (selectedCatalog.value?.id === id) {
          selectedCatalog.value = null
          actions.clearSelection()
        }
        if ((await loadCatalogTree()) && !selectedCatalog.value) await actions.resetSearch()
      }
    )

  const deleteSelected = async (ids: RecordId[]) => {
    if (!ids.length) {
      ElMessage.warning(t('pages.system.helpDoc.deleteEmpty'))
      return
    }
    const targets = [...ids]
    await confirmRemoval(
      t('pages.system.helpDoc.deleteBatchConfirm', { count: targets.length }),
      () => fetchRemoveHelpDoc(targets),
      actions.refreshRemove
    )
  }

  const removeDoc = ({ id, title }: DocumentRow) =>
    confirmRemoval(
      t('pages.system.helpDoc.removeDocConfirm', { title }),
      () => fetchRemoveHelpDoc([id]),
      actions.refreshRemove
    )

  const getCatalogMoreItems = (): ButtonMoreItem[] => {
    if (!hasPerm('sys:help:manage')) return []
    return [
      {
        key: 'addChild',
        label: t('pages.system.helpDoc.addChild'),
        icon: 'ri:add-line'
      },
      {
        key: 'remove',
        label: t('pages.system.helpDoc.remove'),
        icon: 'ri:delete-bin-line',
        color: 'var(--el-color-danger)'
      }
    ]
  }

  const handleCatalogMore = (item: ButtonMoreItem, row: Catalog) => {
    if (item.key === 'addChild') actions.showCatalogDialog('add', row)
    else if (item.key === 'remove') removeCatalog(row)
  }

  const getDocMoreItems = (): ButtonMoreItem[] => {
    if (!hasPerm('sys:help:manage')) return []
    return [
      {
        key: 'bind',
        label: t('pages.system.helpDoc.bindPage'),
        icon: 'ri:shield-keyhole-line'
      },
      {
        key: 'remove',
        label: t('pages.system.helpDoc.remove'),
        icon: 'ri:delete-bin-line',
        color: 'var(--el-color-danger)'
      }
    ]
  }

  const handleDocMore = (item: ButtonMoreItem, row: DocumentRow) => {
    if (item.key === 'bind') void actions.showBindingDialog(row)
    else if (item.key === 'remove') removeDoc(row)
  }

  return {
    listDocuments,
    catalogTableRef,
    catalogTree,
    catalogLoading,
    selectedCatalog,
    loadCatalogTree,
    deleteSelected,
    getCatalogMoreItems,
    getDocMoreItems,
    handleCatalogMore,
    handleDocMore
  }
}
