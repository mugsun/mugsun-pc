import { ref, type Ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useI18n } from 'vue-i18n'
import {
  fetchHelpBindingList,
  fetchRemoveHelpBinding,
  type fetchSaveHelpBinding
} from '@/api/help-doc'
import type { DocumentRow, RecordId } from './useHelpCatalog'

type Binding = Awaited<ReturnType<typeof fetchHelpBindingList>>[number]

interface BindingOptions {
  bindingDialog: Ref<boolean>
  newRoutePath: Ref<string>
  submitting: Ref<boolean>
  beginDialog: () => Promise<number | undefined>
  isCurrent: (seq: number) => boolean
  markBindingClean: () => void
  save: typeof fetchSaveHelpBinding
}

export function useHelpBindings(options: BindingOptions) {
  const { t } = useI18n()
  const { bindingDialog, newRoutePath, submitting, beginDialog, isCurrent, markBindingClean } =
    options
  const bindingDocId = ref<RecordId>()
  const bindingList = ref<Binding[]>([])
  const bindingLoading = ref(false)
  let bindingSeq = 0
  let requestSeq = 0
  const loadBindings = async () => {
    const request = ++requestSeq
    const seq = bindingSeq
    const id = bindingDocId.value
    if (id == null || !isCurrent(seq)) return
    bindingLoading.value = true
    try {
      const list = await fetchHelpBindingList(id)
      if (isCurrent(seq) && request === requestSeq) bindingList.value = list || []
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      if (isCurrent(seq) && request === requestSeq) bindingLoading.value = false
    }
  }

  async function showBindingDialog(row: DocumentRow) {
    const seq = await beginDialog()
    if (seq == null || !isCurrent(seq)) return
    bindingSeq = seq
    bindingList.value = []
    bindingDocId.value = row.id
    newRoutePath.value = ''
    markBindingClean()
    bindingDialog.value = true
    await loadBindings()
  }

  const addBinding = async () => {
    if (!bindingDialog.value || submitting.value) return
    const seq = bindingSeq
    const path = newRoutePath.value.trim()
    if (!path) return ElMessage.warning(t('pages.system.helpDoc.routePathRequired'))
    if (!path.startsWith('/')) return ElMessage.warning(t('pages.system.helpDoc.routeFormat'))
    submitting.value = true
    try {
      await options.save({ docId: bindingDocId.value, routePath: path, sort: 0 })
      if (!isCurrent(seq)) return
      if (newRoutePath.value.trim() === path) newRoutePath.value = ''
      markBindingClean()
      void loadBindings()
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      if (isCurrent(seq)) submitting.value = false
    }
  }

  const removeBinding = (row: Binding) => {
    const seq = bindingSeq
    const id = row.id
    if (id == null) return
    ElMessageBox.confirm(
      t('pages.system.helpDoc.unbindConfirm', { path: row.routePath }),
      t('pages.system.helpDoc.unbindTitle'),
      {
        type: 'warning'
      }
    )
      .then(async () => {
        if (!isCurrent(seq)) return
        await fetchRemoveHelpBinding(id)
        if (isCurrent(seq)) void loadBindings()
      })
      .catch(() => {})
  }

  return { bindingList, bindingLoading, showBindingDialog, addBinding, removeBinding }
}
