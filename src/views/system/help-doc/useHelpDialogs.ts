import {
  nextTick,
  onBeforeUnmount,
  onDeactivated,
  reactive,
  ref,
  shallowRef,
  watch,
  type Ref
} from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessageBox, type FormInstance } from 'element-plus'
import { fetchSaveHelpCatalog, fetchSaveHelpDoc, type fetchHelpDocDetail } from '@/api/help-doc'
import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
import { sanitizeSafeHtml } from '@/directives/business/safeHtml'
import { buildDocOutline } from './docOutlineHelper'
import type { Catalog, DocumentRow } from './useHelpCatalog'

interface DialogOptions {
  selectedCatalog: Ref<Catalog | null>
  bindingDialog: Ref<boolean>
  discardBinding: () => Promise<boolean>
  detail: typeof fetchHelpDocDetail
  reloadCatalogs: () => Promise<void>
  saved: (created: boolean) => void
}

export function useHelpDialogs(options: DialogOptions) {
  const { selectedCatalog, bindingDialog, discardBinding, detail: fetchHelpDocDetail } = options
  const { t } = useI18n()
  /** 三弹窗互斥，共用一个提交态防重复提交 */
  const submitting = ref(false)
  const catalogDialog = ref(false)
  const catalogFormRef = ref<FormInstance>()
  const docFormRef = ref<FormInstance>()
  const catalogForm = reactive<Parameters<typeof fetchSaveHelpCatalog>[0]>({
    id: undefined,
    parentId: 0,
    name: '',
    sort: 0
  })

  const {
    markClean: markCatalogClean,
    beforeClose: beforeCatalogClose,
    isDirty: catalogDirty,
    confirmDiscard: discardCatalog
  } = useFormDirtyGuard(() => catalogForm, {
    enabled: catalogDialog,
    watchRouteLeave: true
  })
  const cancelCatalog = () =>
    beforeCatalogClose(() => {
      dialogSeq++
      catalogDialog.value = false
    })

  let dialogSeq = 0
  const allowSwitch = async () => {
    if (submitting.value) return false
    if (docDialog.value) return discardDoc()
    if (catalogDialog.value) return discardCatalog()
    if (bindingDialog.value) return discardBinding()
    return true
  }
  const closeDialogs = (): void => {
    dialogSeq++
    viewVisible.value = false
    catalogDialog.value = false
    docDialog.value = false
    bindingDialog.value = false
  }

  // 同一条记录关窗再打开也属于新会话，不能只比较记录 ID。
  const isCurrent = (seq: number) => seq === dialogSeq
  let switchSeq = 0
  const beginDialog = async (stillWanted: () => boolean = () => true) => {
    const pending = ++switchSeq
    if (!(await allowSwitch()) || pending !== switchSeq || !stillWanted()) return
    closeDialogs()
    return dialogSeq
  }
  const editorKey = ref(0)
  const invalidate = () => {
    switchSeq++
    closeDialogs()
  }
  onDeactivated(() => {
    ElMessageBox.close()
    invalidate()
  })
  onBeforeUnmount(invalidate)

  const showCatalogDialog = async (type: 'add' | 'edit', row?: Catalog) => {
    if (type === 'edit' && !row) return
    const session = await beginDialog()
    if (session == null || !isCurrent(session)) return
    if (type === 'add' || !row) {
      Object.assign(catalogForm, { id: undefined, parentId: row?.id ?? 0, name: '', sort: 0 })
    } else {
      Object.assign(catalogForm, {
        id: row.id,
        parentId: row.parentId,
        name: row.name,
        sort: row.sort
      })
    }
    markCatalogClean()
    catalogDialog.value = true
    nextTick(() => catalogFormRef.value?.clearValidate())
  }

  const submitCatalog = async () => {
    const seq = dialogSeq
    if (
      submitting.value ||
      !(await catalogFormRef.value?.validate().catch(() => false)) ||
      seq !== dialogSeq ||
      submitting.value ||
      !catalogDialog.value
    )
      return
    submitting.value = true
    try {
      const snapshot = { ...catalogForm }
      await fetchSaveHelpCatalog(snapshot)
      if (seq !== dialogSeq) return
      markCatalogClean(snapshot)
      if (catalogDirty.value) return
      catalogDialog.value = false
      await options.reloadCatalogs()
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      if (isCurrent(seq)) submitting.value = false
    }
  }

  // ---------------- 文档 ----------------
  const viewVisible = ref(false)
  const viewTitle = ref('')
  const viewLoading = ref(false)
  const viewFailed = ref(false)
  const viewRow = shallowRef<DocumentRow>()
  const outline = shallowRef<ReturnType<typeof buildDocOutline>>()
  const activeHeading = ref('')
  const openDocument = async (row: DocumentRow) => {
    const seq = await beginDialog()
    if (seq == null || !isCurrent(seq)) return
    viewRow.value = row
    viewTitle.value = row.title || t('pages.system.helpDoc.title')
    viewLoading.value = true
    viewFailed.value = false
    viewVisible.value = true
    outline.value = undefined
    try {
      const doc = await fetchHelpDocDetail(row.id)
      if (seq !== dialogSeq || !viewVisible.value) return
      if (doc.id != null && String(doc.id) !== String(row.id)) throw new Error()
      viewTitle.value = doc.title || viewTitle.value
      outline.value = buildDocOutline(doc.content || '')
      activeHeading.value = outline.value.headings[0]?.id ?? ''
    } catch {
      if (isCurrent(seq) && viewVisible.value) viewFailed.value = true
    } finally {
      if (seq === dialogSeq) viewLoading.value = false
    }
  }
  const retryView = () => viewRow.value && openDocument(viewRow.value)

  const docDialog = ref(false)
  const docForm = reactive<Parameters<typeof fetchSaveHelpDoc>[0] & { content: string }>({
    id: undefined,
    catalogId: undefined,
    title: '',
    content: '',
    sort: 0
  })

  const {
    markClean: markDocClean,
    beforeClose: beforeDocClose,
    isDirty: docDirty,
    confirmDiscard: discardDoc
  } = useFormDirtyGuard(() => docForm, {
    enabled: docDialog,
    watchRouteLeave: true
  })
  const cancelDoc = () =>
    beforeDocClose(() => {
      dialogSeq++
      docDialog.value = false
    })

  const showDocDialog = async (type: 'add' | 'edit', row?: DocumentRow) => {
    if (type === 'edit' && !row) return
    const seq = await beginDialog()
    if (seq == null || !isCurrent(seq)) return
    if (type === 'add' || !row) {
      Object.assign(docForm, {
        id: undefined,
        catalogId: selectedCatalog.value?.id,
        title: '',
        content: '',
        sort: 0
      })
    } else {
      // 列表不含 content，编辑需拉详情
      try {
        const detail = await fetchHelpDocDetail(row.id)
        if (seq !== dialogSeq || (detail.id != null && String(detail.id) !== String(row.id))) return
        Object.assign(docForm, {
          id: detail.id ?? row.id,
          catalogId: detail.catalogId,
          title: detail.title,
          content: sanitizeSafeHtml(detail.content),
          sort: detail.sort
        })
      } catch {
        return
      }
    }
    markDocClean()
    editorKey.value++
    docDialog.value = true
    nextTick(() => docFormRef.value?.clearValidate())
  }

  const submitDoc = async () => {
    const seq = dialogSeq
    if (
      submitting.value ||
      !(await docFormRef.value?.validate().catch(() => false)) ||
      seq !== dialogSeq ||
      submitting.value ||
      !docDialog.value
    )
      return
    submitting.value = true
    try {
      const snapshot = { ...docForm }
      await fetchSaveHelpDoc(snapshot)
      if (seq !== dialogSeq) return
      markDocClean(snapshot)
      if (docDirty.value) return
      docDialog.value = false
      options.saved(snapshot.id == null)
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      if (isCurrent(seq)) submitting.value = false
    }
  }

  watch(
    [docDialog, catalogDialog, bindingDialog],
    (open, previous) => {
      if (previous.some((visible, i) => visible && !open[i])) {
        dialogSeq++
        submitting.value = false
      }
    },
    { flush: 'sync' }
  )

  return {
    beginDialog,
    isCurrent,
    submitting,
    editorKey,
    catalogDialog,
    catalogFormRef,
    catalogForm,
    catalogDirty,
    beforeCatalogClose,
    cancelCatalog,
    showCatalogDialog,
    submitCatalog,
    viewVisible,
    viewTitle,
    viewLoading,
    viewFailed,
    outline,
    activeHeading,
    openDocument,
    retryView,
    docDialog,
    docFormRef,
    docForm,
    docDirty,
    beforeDocClose,
    cancelDoc,
    showDocDialog,
    submitDoc
  }
}
