import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { MarkerType, type Connection, type Node } from '@vue-flow/core'
import { displayLabel } from './flowNodes'
import {
  defaultDataForType,
  findLooseFlowNodes,
  normalizeControlData,
  validateControlNode,
  type FlowNodeLike
} from './flowControl'
import type { useWorkflowDsl } from './workflowDsl'

export type PaletteNode = { type: string; label: string }
export const NODE_GROUPS = [
  { key: 'aiAppDesign.groupFlow', types: ['start', 'end', 'switch', 'foreach', 'parallel'] },
  { key: 'aiAppDesign.groupAi', types: ['llm', 'rag', 'question', 'extract', 'optimize'] },
  { key: 'aiAppDesign.groupData', types: ['db', 'code', 'text', 'updateVar'] },
  { key: 'aiAppDesign.groupTools', types: ['http', 'mcp'] },
  { key: 'aiAppDesign.groupNotice', types: ['notice'] }
]
/** 与 defaultData/normalize 去重：点选时补默认并强制 waitAll */
export function ensureControlDefaults(data: Record<string, unknown>) {
  const type = String(data?.type || '')
  if (type !== 'foreach' && type !== 'parallel') return
  Object.assign(data, normalizeControlData(type, data))
}

type Graph = Pick<ReturnType<typeof useWorkflowDsl>, 'nodes' | 'edges' | 'selected'>

export function useWorkflowGraph({ nodes, edges, selected }: Graph) {
  const { t } = useI18n()
  function nodeSubLabel(data: Record<string, unknown>): string {
    const type = String(data?.type || '')
    const typeName = displayLabel(type, '', t)
    const shownName = displayLabel(type, data?.label, t)
    if (shownName !== typeName) return typeName
    const groupKey = NODE_GROUPS.find((group) => group.types.includes(type))?.key
    return groupKey ? t(groupKey) : typeName
  }

  function createFlowNode(n: PaletteNode, position: { x: number; y: number }) {
    // 开始 / 结束只能各有一个
    if (
      (n.type === 'start' || n.type === 'end') &&
      nodes.value.some((x) => x.data?.type === n.type)
    ) {
      ElMessage.warning(t('aiAppDesign.onlyOne', { label: n.label }))
      return
    }
    const id = `${n.type}_${Date.now()}`
    const created: Node = {
      id,
      type: 'custom',
      position,
      data: defaultDataForType(n.type)
    }
    nodes.value.push(created)
    selected.value = created
  }

  function appendNode(n: PaletteNode) {
    const idx = nodes.value.length
    createFlowNode(n, { x: 180 + (idx % 5) * 48, y: 100 + (idx % 5) * 44 })
  }

  function onDrop(e: DragEvent) {
    const raw = e.dataTransfer?.getData('application/vueflow')
    if (!raw) return
    const n = JSON.parse(raw) as PaletteNode
    const bounds = (e.currentTarget as HTMLElement).getBoundingClientRect()
    createFlowNode(n, { x: e.clientX - bounds.left - 60, y: e.clientY - bounds.top - 20 })
  }

  /**
   * 连线：VueFlow 只发 connect 事件、不自动加边，需手动处理并去除自连与重复边。
   */
  function onConnect(c: Connection) {
    if (!c.source || !c.target || c.source === c.target) return
    if (edges.value.some((e) => e.source === c.source && e.target === c.target)) return
    edges.value = [
      ...edges.value,
      {
        id: `e_${c.source}_${c.target}_${Date.now()}`,
        source: c.source,
        target: c.target,
        sourceHandle: c.sourceHandle,
        targetHandle: c.targetHandle,
        markerEnd: MarkerType.ArrowClosed
      }
    ]
  }

  /** 保存前校验：恰好一个开始、一个结束；bodyNodeIds 引用不算孤立 */
  function validateFlow(): string | null {
    const label = (n: FlowNodeLike) => displayLabel(n.data?.type, n.data?.label, t) || n.id
    const starts = nodes.value.filter((n) => n.data?.type === 'start')
    const ends = nodes.value.filter((n) => n.data?.type === 'end')
    if (starts.length !== 1) return t('aiAppDesign.needOneStart', { n: starts.length })
    if (ends.length !== 1) return t('aiAppDesign.needOneEnd', { n: ends.length })
    const flowNodes: FlowNodeLike[] = nodes.value.map(({ id, data }) => ({ id, data }))
    const loose = findLooseFlowNodes(
      flowNodes,
      edges.value.map((e) => ({ source: e.source, target: e.target }))
    )
    if (loose.length) {
      const names = loose.map(label).join(', ')
      return t('aiAppDesign.looseNodes', { names })
    }

    const byId = new Map(flowNodes.map((n) => [n.id, n]))
    for (const n of flowNodes) {
      const err = validateControlNode(n, byId)
      if (err) {
        const detail = t(err.messageKey, err.params ?? {})
        return t('aiAppDesign.controlValidateFailed', {
          msg: `${label(n)}: ${detail} (${err.code})`
        })
      }
    }
    return null
  }

  function onNodeClick({ node }: { node: Node }) {
    if (node.data?.type === 'foreach' || node.data?.type === 'parallel') {
      ensureControlDefaults(node.data)
    }
    selected.value = node
  }

  function removeSelected() {
    if (!selected.value) return
    const nodeType = selected.value.data?.type
    if (nodeType === 'start' || nodeType === 'end') return
    const id = selected.value.id
    nodes.value = nodes.value.filter((n) => n.id !== id)
    edges.value = edges.value.filter((e) => e.source !== id && e.target !== id)
    selected.value = null
  }

  return { nodeSubLabel, appendNode, onDrop, onConnect, validateFlow, onNodeClick, removeSelected }
}
