import { computed, shallowReactive } from 'vue'
import { onSessionChange } from '@/utils/sessionEpoch'
import { pushSnapshot, removeSnapshot, type GenSnapshot } from './genHelpers'
import type { GenMode } from './genPrompt'

// Kept in memory only. Switching generator routes preserves drafts for this login.
const byMode = shallowReactive(new Map<GenMode, readonly GenSnapshot[]>())
onSessionChange(() => byMode.clear())

export function useGenHistory(mode: GenMode) {
  const entries = computed(() => byMode.get(mode) ?? [])
  const record = (snapshot: GenSnapshot) => {
    if (mode === snapshot.mode) byMode.set(mode, pushSnapshot(entries.value, snapshot))
  }
  const remove = (id: string) => byMode.set(mode, removeSnapshot(entries.value, id))
  return { entries, record, remove }
}
