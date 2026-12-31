import { ref, type Ref } from 'vue'
import { fetchAiAppRunDetail, fetchRunAiApp, type AiId } from '../../api'
import {
  extractControlOutputs,
  isAiFlowControlMockEnabled,
  type ControlNodeOutput
} from './flowControl'
import { RUN_SAMPLE_INPUT } from './flowNodes'

interface RunNode {
  nodeId?: string
  node_id?: string
  nodeType?: string
  node_type?: string
  outputJson?: string | object
  output_json?: string | object
}

export function useWorkflowRun(appId: Ref<string>, buildDsl: () => string) {
  const running = ref(false)
  const runResult = ref('')
  const controlOutputs = ref<ControlNodeOutput[]>([])
  const mockOn = isAiFlowControlMockEnabled()
  async function applyRunDetail(runId: string | number) {
    try {
      const detail: { nodes?: RunNode[] } = await fetchAiAppRunDetail(runId)
      const list = (detail?.nodes || []).map((nr) => ({
        nodeId: nr.nodeId || nr.node_id,
        nodeType: nr.nodeType || nr.node_type,
        outputJson: nr.outputJson || nr.output_json
      }))
      controlOutputs.value = extractControlOutputs(list)
    } catch {
      // 详情拉取失败时仍保留 run 原文
    }
  }

  async function run() {
    running.value = true
    controlOutputs.value = []
    try {
      if (mockOn) {
        const { buildAiFlowControlMock } = await import('./flowControlMock')
        const r = buildAiFlowControlMock({
          id: appId.value,
          dsl: buildDsl(),
          input: RUN_SAMPLE_INPUT
        })
        controlOutputs.value = r.controlOutputs
        runResult.value = JSON.stringify(r, null, 2)
        return
      }
      const r: unknown = await fetchRunAiApp({ id: appId.value, input: RUN_SAMPLE_INPUT })
      runResult.value = typeof r === 'string' ? r : JSON.stringify(r, null, 2)
      const runId = (r as { runId?: AiId } | null)?.runId
      if (runId != null) await applyRunDetail(runId)
    } finally {
      running.value = false
    }
  }

  return { running, runResult, controlOutputs, mockOn, run }
}
