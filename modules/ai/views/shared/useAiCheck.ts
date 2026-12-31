import { reactive, shallowRef } from 'vue'
import type { AiCheckResult, AiId } from '../../api'

export type AiCheckSummary = Pick<
  AiCheckResult,
  'ok' | 'latencyMs' | 'provider' | 'model' | 'checkedAt' | 'errorSummary'
>

export function useAiCheck<T extends AiCheckResult>(request: (id: AiId) => Promise<T>) {
  const checking = reactive(new Set<AiId>())
  const latest = shallowRef<{ name: string; result?: AiCheckSummary; retry?: () => void }>()
  let generation = 0

  async function runCheck(id: AiId, name: string, apply?: (data: T) => void): Promise<void> {
    if (checking.has(id)) return
    const seq = ++generation
    checking.add(id)
    latest.value = undefined
    try {
      const data = await request(id)
      // 只在界面保留诊断字段，不保存渠道请求内容或原始 HTTP 响应。
      const { ok, latencyMs, provider, model, checkedAt, errorSummary } = data
      if (seq === generation) {
        latest.value = { name, result: { ok, latencyMs, provider, model, checkedAt, errorSummary } }
      }
      apply?.(data)
    } catch {
      if (seq === generation) latest.value = { name, retry: () => void runCheck(id, name, apply) }
    } finally {
      checking.delete(id)
    }
  }
  return { checking, latest, runCheck }
}
