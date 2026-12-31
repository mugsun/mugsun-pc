import { computed, onScopeDispose, ref, watch } from 'vue'

export function validDsl(raw: string, chat: boolean) {
  try {
    const d = JSON.parse(raw)
    const record = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v)
    if (!record(d)) return false
    if (chat) return record(d.chat) && (!d.chat.presets || Array.isArray(d.chat.presets))
    if (d.mode === 'chat' || !Array.isArray(d.nodes)) return false
    const ids = new Set()
    for (const node of d.nodes) {
      if (!node?.id || ids.has(node.id) || !(node.data?.type || node.type)) return false
      ids.add(node.id)
    }
    const edges = d.edges ?? d.connections ?? []
    return Array.isArray(edges) && edges.every((e) => ids.has(e?.source) && ids.has(e?.target))
  } catch {
    return false
  }
}

export function useWorkflowDraft(serialize: () => string, apply: (raw: string) => boolean) {
  const ready = ref(false)
  const saved = ref('')
  const draft = ref('')
  const past = ref<string[]>([])
  const future = ref<string[]>([])
  let storageKey = ''
  let previous = ''
  let restoring = false
  const dirty = computed(() => ready.value && saved.value !== serialize())
  function persist() {
    if (!storageKey || draft.value) return
    try {
      if (dirty.value) sessionStorage.setItem(storageKey, serialize())
      else sessionStorage.removeItem(storageKey)
    } catch {
      // 存储被禁用时仍保留内存历史和离开保护
    }
  }
  function detach() {
    storageKey = ''
    ready.value = false
    saved.value = previous = ''
    past.value = []
    future.value = []
    draft.value = ''
  }
  function initialize(key: string, valid: boolean) {
    detach()
    storageKey = key
    ready.value = valid
    saved.value = previous = valid ? serialize() : ''
    try {
      const raw = sessionStorage.getItem(key)
      if (raw && raw !== saved.value) draft.value = raw
    } catch {
      /* 仅使用内存 */
    }
  }
  function restore(raw: string) {
    // 损坏的详情仍绑定当前存储键，允许显式修复。加载中或失败时没有绑定。
    if (!storageKey) return false
    restoring = true
    try {
      if (!apply(raw)) return false
      previous = serialize()
      ready.value = true
      draft.value = ''
      persist()
      return true
    } finally {
      restoring = false
    }
  }
  function move(from: string[], to: string[]) {
    if (!ready.value || !storageKey) return
    const raw = from.at(-1)
    const current = serialize()
    if (raw && restore(raw)) {
      from.pop()
      to.push(current)
    }
  }
  function markSaved(snapshot: string) {
    saved.value = snapshot
    persist()
  }
  watch(
    () => ready.value && serialize(),
    (value) => {
      if (!value || restoring || value === previous) return
      if (previous) past.value = [...past.value.slice(-49), previous]
      previous = value
      future.value = []
      persist()
    }
  )
  function beforeUnload(event: BeforeUnloadEvent) {
    if (dirty.value) {
      persist()
      event.preventDefault()
      event.returnValue = true
    }
  }
  window.addEventListener('beforeunload', beforeUnload)
  onScopeDispose(() => window.removeEventListener('beforeunload', beforeUnload))
  return {
    ready,
    dirty,
    draft,
    past,
    future,
    detach,
    initialize,
    restore,
    markSaved,
    discardDraft: () => {
      draft.value = ''
      persist()
    },
    undo: () => move(past.value, future.value),
    redo: () => move(future.value, past.value)
  }
}
