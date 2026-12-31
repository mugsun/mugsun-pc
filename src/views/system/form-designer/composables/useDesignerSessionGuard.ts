import { watch, type Ref } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
import type { useFormDraftPersistence } from './useFormDraftPersistence'

interface DesignerSession {
  visible: Ref<boolean>
  ready: Ref<boolean>
  saving: Ref<boolean>
  conflict: Ref<boolean>
  seq: Ref<number>
  drafts: ReturnType<typeof useFormDraftPersistence>
  save: () => Promise<void>
}

export function useDesignerSessionGuard({
  visible: designerVisible,
  ready: designReady,
  saving: designSaving,
  conflict: designConflict,
  seq: revision,
  drafts,
  save: saveDesign
}: DesignerSession) {
  const { state: draftState, pending: pendingDraft } = drafts
  // The designer exposes snapshots, not reactive fields. Read it synchronously
  // before leaving, even when the two-second draft timer has not fired yet.
  const designerGuard = useFormDirtyGuard(
    () => draftState.value === 'saved' || draftState.value === 'failed',
    { enabled: designerVisible, watchBeforeUnload: false }
  )
  const allowDesignerClose = async (done?: () => void) => {
    if (!designerVisible.value) return true
    if (designSaving.value) return false
    const seq = revision.value
    drafts.sync(true)
    if (!(await designerGuard.confirmDiscard())) return false
    // Commit the dismissal in the same turn as the last identity check.
    if (seq !== revision.value || !designerVisible.value || designSaving.value) return false
    done?.()
    return true
  }
  onBeforeRouteLeave(() => allowDesignerClose())
  const beforeDesignerClose = (done: () => void) => allowDesignerClose(done)
  const cancelDesigner = () =>
    beforeDesignerClose(() => {
      designerVisible.value = false
    })
  function checkDesignerUnload(event: BeforeUnloadEvent) {
    drafts.sync(true)
    if (!designerGuard.isDirty.value) return
    event.preventDefault()
    event.returnValue = ''
  }

  function handleSaveKey(event: KeyboardEvent) {
    if (
      !designerVisible.value ||
      !designReady.value ||
      !(event.ctrlKey || event.metaKey) ||
      event.altKey ||
      event.isComposing ||
      event.key.toLowerCase() !== 's'
    )
      return
    if (pendingDraft.value) {
      event.preventDefault()
      return
    }
    if (designSaving.value || designConflict.value) return
    event.preventDefault()
    if (!event.repeat) void saveDesign()
  }
  watch(
    designReady,
    (ready, _, cleanup) => {
      if (!ready) return
      window.addEventListener('keydown', handleSaveKey)
      cleanup(() => window.removeEventListener('keydown', handleSaveKey))
    },
    { flush: 'sync' }
  )
  watch(
    designerVisible,
    (visible, _, cleanup) => {
      if (!visible) return
      window.addEventListener('beforeunload', checkDesignerUnload)
      cleanup(() => window.removeEventListener('beforeunload', checkDesignerUnload))
    },
    { flush: 'sync' }
  )

  return { beforeDesignerClose, cancelDesigner }
}
