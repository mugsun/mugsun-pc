import { ref, type Ref } from 'vue'
import { MarkerType, type Edge, type Node } from '@vue-flow/core'
import { validDsl } from './useWorkflowDraft'
import { withStoredLabel } from './flowNodes'
import { normalizeControlData } from './flowControl'

export const chatConfig = (values: Record<string, unknown> = {}) => ({
  temperature: 0.7,
  maxTokens: 2000,
  topP: 1,
  frequencyPenalty: 0,
  systemPrompt: '',
  greeting: '',
  presets: [] as string[],
  ...values
})
export type ChatConfig = ReturnType<typeof chatConfig>

interface StoredNode {
  id: string
  type: string
  data?: Record<string, unknown> & { type?: string }
  position?: { x: number; y: number }
}
type StoredEdge = Pick<Edge, 'id' | 'source' | 'target'>
interface WorkflowSnapshot {
  mode?: string
  chat?: Record<string, unknown>
  nodes?: StoredNode[]
  edges?: StoredEdge[]
  connections?: StoredEdge[]
}

export function useWorkflowDsl(isChat: () => boolean) {
  const nodes = ref([]) as Ref<Node[]>
  const edges = ref([]) as Ref<Edge[]>
  const selected = ref(null) as Ref<Node | null>
  const chat = ref(chatConfig())
  function buildDsl(): string {
    if (isChat()) {
      return JSON.stringify({ mode: 'chat', chat: chat.value, nodes: [], edges: [] })
    }

    const links = edges.value.map(({ id, source, target }) => ({ id, source, target }))
    return JSON.stringify({
      nodes: nodes.value.map((n) => {
        const type = n.data?.type || n.type
        const raw = withStoredLabel(type, n.data)
        const data =
          type === 'foreach' || type === 'parallel' ? normalizeControlData(type, raw) : raw
        return {
          id: n.id,
          type,
          position: n.position,
          data
        }
      }),

      edges: links,
      connections: links
    })
  }

  function loadDsl(raw: string): boolean {
    if (!validDsl(raw, isChat())) return false
    try {
      const dsl: WorkflowSnapshot = JSON.parse(raw)
      if (dsl.mode === 'chat' || isChat()) {
        // 快照整体替换，不能遗留上一次配置的扩展字段。
        chat.value = chatConfig(dsl.chat)
        return true
      }
      const nextNodes = (dsl.nodes || []).map((n) => {
        const type = n.data?.type || n.type
        let data = {
          ...withStoredLabel(type, n.data),
          type
        } as Record<string, unknown>
        if (type === 'foreach' || type === 'parallel') {
          data = normalizeControlData(type, data)
        }
        return {
          id: n.id,
          type: 'custom',
          position: n.position || { x: 0, y: 0 },
          data
        }
      })
      const eds = dsl.edges || dsl.connections || []
      const nextEdges = eds.map((e, i) => ({
        id: e.id || `e_${i}`,
        source: e.source,
        target: e.target,
        markerEnd: MarkerType.ArrowClosed
      }))
      selected.value = null
      nodes.value = nextNodes
      edges.value = nextEdges
      return true
    } catch {
      return false
    }
  }

  return { nodes, edges, selected, chat, buildDsl, loadDsl }
}
