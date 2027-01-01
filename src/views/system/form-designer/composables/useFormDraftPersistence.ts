import {
  computed,
  onBeforeUnmount,
  onDeactivated,
  onScopeDispose,
  ref,
  shallowRef,
  watch,
  type Ref
} from 'vue'
import { captureAccountScope, sameOwner } from '@/store/accountStorage'
import { useUserStore } from '@/store/modules/user'
import { onSessionChange } from '@/utils/sessionScope'
import { diffFormSchema, snapshotKey, type FormSnapshot } from './useFormSchemaDiff'
import { isRecord } from './useFormSchemaValidation'

interface FormIdentity {
  formId: string | number
  formKey: string
}
export interface FormDraft extends FormIdentity, FormSnapshot {
  savedAt: number
}
const currentAccount = () => captureAccountScope(useUserStore())
type DraftAccount = ReturnType<typeof currentAccount>
const storageKey = (target: FormIdentity, account: NonNullable<DraftAccount>) =>
  account.storageKey('mugsun:form-designer:draft:v2', String(target.formId), target.formKey)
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

export function readFormDraft(target: FormIdentity, account = currentAccount()): FormDraft | null {
  try {
    // 旧记录无法证明归属，不读内容，也不迁移给第一个打开表单的用户。
    localStorage.removeItem(`mugsun:form-designer:draft:v1:${String(target.formId)}`)
    if (!account?.isCurrent()) return null
    const key = storageKey(target, account)
    const raw = localStorage.getItem(key)
    if (raw === null) return null
    try {
      const { owner, draft } = JSON.parse(raw)
      if (sameOwner(account.owner, owner) && validDraft(draft) && matches(draft, target)) {
        return draft
      }
    } catch {
      // A corrupt envelope or nested schema must never reach the designer.
    }
    localStorage.removeItem(key)
  } catch {
    // Browser storage may be unavailable.
  }
  return null
}

export function clearFormDraft(target: FormIdentity, account = currentAccount()): boolean {
  if (!account?.isCurrent()) return false
  try {
    localStorage.removeItem(storageKey(target, account))
    return true
  } catch {
    return false
  }
}

export function writeFormDraft(
  draft: FormDraft,
  baseline: FormSnapshot,
  account = currentAccount()
): boolean {
  if (!account?.isCurrent()) return false
  try {
    if (!validDraft(draft)) return false
    if (snapshotKey(draft) === snapshotKey(baseline)) return clearFormDraft(draft, account)
    localStorage.setItem(
      storageKey(draft, account),
      JSON.stringify({ owner: account.owner, draft })
    )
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
  let account: DraftAccount = null
  let previous = ''
  let initial = ''
  let timer: ReturnType<typeof setInterval> | undefined

  function sync(flush = false) {
    if ((!flush && !ready.value) || pending.value || !identity || !baseline.value) return
    if (!account?.isCurrent()) return
    try {
      const value = capture()
      if (!value) return
      const key = snapshotKey(value)
      // A failed capture or write leaves the last successful key unchanged.
      // Recheck even that key after an undo so the guard can return to clean.
      if (key === previous && state.value !== 'failed') return
      const clean = key === initial || key === snapshotKey(baseline.value)
      const ok = clean
        ? clearFormDraft(identity, account)
        : writeFormDraft({ ...identity, ...value, savedAt: Date.now() }, baseline.value, account)
      state.value = ok ? (clean ? 'clean' : 'saved') : 'failed'
      if (ok) previous = key
    } catch {
      state.value = 'failed'
    }
  }

  function begin(target: FormIdentity, source: FormSnapshot, started = currentAccount()) {
    if (!started?.isCurrent()) {
      reset()
      return
    }
    account = started
    identity = target
    pending.value = null
    baseline.value = source
    // The designer can insert implicit defaults on hydration. Keep the server bytes for conflict checks.
    initial = snapshotKey(capture() ?? source)
    previous = initial
    const saved = readFormDraft(target, account)
    if (saved && snapshotKey(saved) !== snapshotKey(source) && snapshotKey(saved) !== initial) {
      pending.value = saved
      state.value = 'pending'
    } else {
      state.value = saved && !clearFormDraft(target, account) ? 'failed' : 'clean'
    }
    schedule()
  }

  // 保存成功可能晚于关闭或重新打开。只清理提交时同一账户的原始草稿。
  function captureSubmission(value: FormSnapshot) {
    const target = identity
    const started = account
    if (!target || !started?.isCurrent()) return
    const submitted = readFormDraft(target, started)
    return {
      isCurrent: started.isCurrent,
      clearIfUnchanged() {
        if (!started.isCurrent()) return false
        if (!submitted || submitted.schema !== value.schema || submitted.option !== value.option) {
          return true
        }
        const stored = readFormDraft(target, started)
        if (
          !stored ||
          stored.savedAt !== submitted.savedAt ||
          stored.schema !== submitted.schema ||
          stored.option !== submitted.option
        )
          return true
        return clearFormDraft(target, started)
      }
    }
  }

  function restored() {
    pending.value = null
    previous = ''
    sync()
  }
  function dismiss() {
    if (!identity || !clearFormDraft(identity, account)) {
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
    account = null
    previous = ''
    initial = ''
    state.value = 'clean'
  }
  function schedule() {
    stop()
    if (ready.value && account?.isCurrent()) timer = setInterval(sync, 2000)
  }
  watch(ready, schedule, { flush: 'sync' })
  function finish() {
    sync(true)
    reset()
  }
  onDeactivated(finish)
  onBeforeUnmount(finish)
  onScopeDispose(onSessionChange(reset))
  return {
    pending,
    baseline,
    state,
    recoveryDiff,
    begin,
    captureSubmission,
    restored,
    dismiss,
    sync,
    reset
  }
}
