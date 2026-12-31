/**
 * 流程设计器：拉取可绑到 AI 节点的已启用 AiApp。
 * 「已发布」= status==1 且 appType 为 workflow|chatflow。
 * 默认真 API；DEV 仅 VITE_FLOW_AI_MOCK=true 走本地 mock（等后端 tip 进 main 后关）。
 */
import { reactive } from 'vue'
import { onSessionChange } from '@/utils/sessionEpoch'
import request from '@/utils/http'
import type { FlowAiAppOption } from './flow-ai-mock'

function isFlowAiMockOn(): boolean {
  return import.meta.env.DEV && import.meta.env.VITE_FLOW_AI_MOCK === 'true'
}

const ALLOWED = new Set(['workflow', 'chatflow'])

interface AppPage {
  records?: unknown[]
  data?: { records?: unknown[] }
}
function isAppRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}
function normalize(row: unknown): FlowAiAppOption | null {
  if (!isAppRecord(row) || (typeof row.id !== 'string' && typeof row.id !== 'number')) return null
  const appType = String(row.appType || '')
  const status = Number(row.status)
  if (status !== 1 || !ALLOWED.has(appType)) return null
  return {
    id: row.id,
    name: String(row.name || row.id),
    appType,
    status,
    description: row.description ? String(row.description) : undefined
  }
}

/** 拉可选 AiApp；mock 时不打网。id 可能是 number 或雪花 string。 */
export async function loadPublishedAiFlows(signal?: AbortSignal): Promise<FlowAiAppOption[]> {
  if (isFlowAiMockOn()) {
    const { buildFlowAiAppMock } = await import('./flow-ai-mock')
    return buildFlowAiAppMock()
  }
  // page 无 status 过滤：多取后前端筛；workflow/chatflow 各拉一页合并
  const pages = await Promise.all(
    ['workflow', 'chatflow'].map((appType) =>
      request.get<AppPage>({
        url: '/api/system/ai/app/page',
        signal,
        dedupe: false,
        params: { pageNum: 1, pageSize: 100, appType }
      })
    )
  )
  const seen = new Set<string>()
  const out: FlowAiAppOption[] = []
  for (const res of pages) {
    const records = res?.records ?? res?.data?.records
    if (!Array.isArray(records)) continue
    for (const row of records) {
      const opt = normalize(row)
      if (!opt) continue
      const key = String(opt.id)
      if (seen.has(key)) continue
      seen.add(key)
      out.push(opt)
    }
  }
  return out
}

let activeLoad: AbortController | undefined

/** 设计器内共享的 AiApp 下拉状态（递归 GraphChain 共用） */
export const flowAiAppsStore = reactive({
  list: [] as FlowAiAppOption[],
  loading: false,
  clear(): void {
    activeLoad?.abort()
    activeLoad = undefined
    flowAiAppsStore.list = []
    flowAiAppsStore.loading = false
  },
  async reload(): Promise<void> {
    activeLoad?.abort()
    const controller = new AbortController()
    activeLoad = controller
    flowAiAppsStore.loading = true
    try {
      const list = await loadPublishedAiFlows(controller.signal)
      if (activeLoad === controller) flowAiAppsStore.list = list
    } catch {
      controller.abort()
      if (activeLoad === controller) flowAiAppsStore.list = []
    } finally {
      if (activeLoad === controller) {
        activeLoad = undefined
        flowAiAppsStore.loading = false
      }
    }
  }
})

onSessionChange(flowAiAppsStore.clear)
