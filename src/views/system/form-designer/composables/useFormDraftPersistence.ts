import { computed, onBeforeUnmount, onDeactivated, ref, shallowRef, watch, type Ref } from 'vue'
import { diffFormSchema, snapshotKey, type FormSnapshot } from './useFormSchemaDiff'
import { isRecord } from './useFormSchemaValidation'

interface FormIdentity {
  formId: string | number
  formKey: string
}
export interface FormDraft extends FormIdentity, FormSnapshot {
  savedAt: number
}
const storageKey = (id: FormIdentity['formId']) => `mugsun:form-designer:draft:v1:${String(id)}`
const matches = (draft: FormIdentity, target: FormIdentity): boolean =>
  String(draft.formId) === String(target.formId) && draft.formKey === target.formKey
function validDraft(value: unknown): value is FormDraft {
  return (
    isRecord(value) &&
    (typeof value.formId === 'number' || typeof value.formId === 'string') &&
    value.formId !== '' &&
    typeof value.formKey === 'string' &&
    !!value.formKey &&
    typeof value.savedAt === 'number' &&
    Number.isFinite(value.savedAt) &&
    typeof value.schema === 'string' &&
    typeof value.option === 'string' &&
    Array.isArray(JSON.parse(value.schema)) &&
    isRecord(JSON.parse(value.option))
  )
}

export function readFormDraft(target: FormIdentity): FormDraft | null {
  try {
    const key = storageKey(target.formId)
    const raw = localStorage.getItem(key)
    if (raw === null) return null
    try {
      const draft: unknown = JSON.parse(raw)
      if (validDraft(draft)) return matches(draft, target) ? draft : null
    } catch {
      // A corrupt envelope or nested schema must never reach the designer.
    }
    localStorage.removeItem(key)
  } catch {
    // Browser storage may be unavailable.
  }
  return null
}

export function clearFormDraft(target: FormIdentity): boolean {
  try {
    const key = storageKey(target.formId)
    const raw = localStorage.getItem(key)
    if (raw === null) return true
    try {
      const stored: unknown = JSON.parse(raw)
      if (validDraft(stored) && !matches(stored, target)) return true
    } catch {
      // Discard malformed data for this key.
    }
    localStorage.removeItem(key)
    return true
  } catch {
    return false
  }
}

export function writeFormDraft(draft: FormDraft, baseline: FormSnapshot): boolean {
  try {
    if (!validDraft(draft)) return false
    if (snapshotKey(draft) === snapshotKey(baseline)) return clearFormDraft(draft)
    localStorage.setItem(storageKey(draft.formId), JSON.stringify(draft))
    return true
  } catch {
    return false
  }
}

export function useFormDraftPersistence(ready: Ref<boolean>, capture: () => FormSnapshot | null) {
  const pending = shallowRef<FormDraft | null>(null)
  const baseline = shallowRef<FormSnapshot>()
  const state = ref<'clean' | 'saved' | 'failed' | 'pending'>('clean')
  const recoveryDiff = computed(() =>
    pending.value && baseline.value ? diffFormSchema(baseline.value, pending.value) : null
  )
  let identity: FormIdentity | undefined
  let previous = ''
  let initial = ''
  let timer: ReturnType<typeof setInterval> | undefined

  function sync(flush = false) {
    if ((!flush && !ready.value) || pending.value || !identity || !baseline.value) return
    try {
      const value = capture()
      if (!value) return
      const key = snapshotKey(value)
      // A failed capture or write leaves the last successful key unchanged.
      // Recheck even that key after an undo so the guard can return to clean.
      if (key === previous && state.value !== 'failed') return
      const clean = key === initial || key === snapshotKey(baseline.value)
      const ok = clean
        ? clearFormDraft(identity)
        : writeFormDraft({ ...identity, ...value, savedAt: Date.now() }, baseline.value)
      state.value = ok ? (clean ? 'clean' : 'saved') : 'failed'
      if (ok) previous = key
    } catch {
      state.value = 'failed'
    }
  }

  function begin(target: FormIdentity, source: FormSnapshot) {
    identity = target
    baseline.value = source
    // The designer can insert implicit defaults on hydration. Keep the server bytes for conflict checks.
    initial = snapshotKey(capture() ?? source)
    previous = initial
    const saved = readFormDraft(target)
    if (saved && snapshotKey(saved) !== snapshotKey(source) && snapshotKey(saved) !== initial) {
      pending.value = saved
      state.value = 'pending'
    } else {
      state.value = saved && !clearFormDraft(target) ? 'failed' : 'clean'
    }
  }

  function restored() {
    pending.value = null
    previous = ''
    sync()
  }
  function dismiss() {
    if (!identity || !clearFormDraft(identity)) {
      state.value = 'failed'
      return
    }
    pending.value = null
    state.value = 'clean'
    previous = initial
    sync()
  }
  function stop() {
    clearInterval(timer)
    timer = undefined
  }
  function reset() {
    stop()
    pending.value = null
    baseline.value = undefined
    identity = undefined
    previous = ''
    initial = ''
    state.value = 'clean'
  }
  watch(
    ready,
    (active) => {
      stop()
      if (active) timer = setInterval(sync, 2000)
    },
    { flush: 'sync', immediate: true }
  )
  function finish() {
    sync(true)
    reset()
  }
  onDeactivated(finish)
  onBeforeUnmount(finish)
  return { pending, baseline, state, recoveryDiff, begin, restored, dismiss, sync, reset }
}
