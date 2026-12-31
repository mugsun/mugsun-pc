import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { diffWordsWithSpace } from 'diff'
import { fetchAiPromptPage, fetchOptimizeAiPrompt, fetchSaveAiPrompt, type AiId } from '../../api'

interface Prompt {
  id: AiId
  content?: string
  version?: AiId
}

export function usePromptOptimization(
  page: () => Record<string, unknown>,
  reload: () => Promise<void>
) {
  const optVisible = ref(false)
  const optResult = ref('')
  const conflict = ref(false)
  const adopting = ref(false)
  let generation = 0
  const task = shallowRef<Readonly<Prompt & { seq: number; params: Record<string, unknown> }>>()
  const ready = ref(false)
  const optOrigin = computed(() => task.value?.content || '')
  const changes = computed(() =>
    ready.value ? diffWordsWithSpace(optOrigin.value, optResult.value, { maxEditLength: 1500 }) : []
  )
  function invalidate() {
    generation++
    task.value = undefined
    ready.value = false
    adopting.value = false
  }
  watch(
    optVisible,
    (open) => {
      if (!open) invalidate()
    },
    { flush: 'sync' }
  )
  onScopeDispose(invalidate)

  async function optimize(row: Prompt) {
    invalidate()
    const snapshot = Object.freeze({
      seq: generation,
      id: row.id,
      version: row.version,
      content: row.content || '',
      params: page()
    })
    task.value = snapshot
    conflict.value = false
    optResult.value = ''
    optVisible.value = true
    try {
      const r = await fetchOptimizeAiPrompt({ id: snapshot.id, content: snapshot.content })
      if (generation !== snapshot.seq || task.value !== snapshot) return
      optResult.value = r?.content || r?.result || (typeof r === 'string' ? r : '')
      ready.value = true
    } catch {
      if (task.value === snapshot) optVisible.value = false
    }
  }

  async function adoptOptimize() {
    const current = task.value
    const content = optResult.value
    if (!current || !ready.value || !content.trim() || conflict.value || adopting.value) return
    adopting.value = true
    try {
      // 没有单条详情接口，复用原分页条件复核目标。目标移出该页时要求重新选择。
      const result = await fetchAiPromptPage(current.params)
      if (current !== task.value) return
      const latest = result?.records?.find((r: Prompt) => r.id === current.id)
      if (
        !latest ||
        latest.version !== current.version ||
        (latest.content || '') !== current.content
      ) {
        conflict.value = true
        return
      }
      await fetchSaveAiPrompt({ id: current.id, content })
      if (current !== task.value) return
      optVisible.value = false
      await reload()
    } catch {
      // 请求层报告失败，保留可编辑结果
    } finally {
      if (current === task.value) adopting.value = false
    }
  }

  return {
    optVisible,
    optOrigin,
    optResult,
    changes,
    conflict,
    ready,
    adopting,
    optimize,
    adoptOptimize
  }
}
