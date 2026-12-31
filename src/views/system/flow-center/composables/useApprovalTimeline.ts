export interface ApprovalRecord {
  nodeCode?: string
  nodeName?: string
  flowStatus?: string | number
  skipType?: string
  handler?: string
  approver?: string
  durationMs?: number
  startTime?: string | number
  endTime?: string | number
  createTime?: string | number
}

function timestamp(value: ApprovalRecord['createTime']): number | undefined {
  if (value == null || value === '') return
  const time = typeof value === 'number' ? value : Date.parse(value)
  return Number.isFinite(time) ? time : undefined
}
function interval(start: ApprovalRecord['createTime'], end: ApprovalRecord['createTime']) {
  const from = timestamp(start)
  const to = timestamp(end)
  return from == null || to == null || to < from ? undefined : to - from
}
export function formatDuration(ms: number | undefined, locale = 'en'): string {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return ''
  const units = locale.startsWith('zh') ? ['天', '小时', '分', '秒'] : ['d', 'h', 'm', 's']
  let seconds = Math.floor(ms / 1000)
  const parts: string[] = []
  for (const [index, size] of [86400, 3600, 60, 1].entries()) {
    const n = Math.floor(seconds / size)
    if (n || (size === 1 && !parts.length)) parts.push(`${n}${units[index]}`)
    seconds %= size
    if (parts.length === 2) break
  }
  return parts.join(' ')
}

export function approvalStatus(record: ApprovalRecord) {
  const status = String(record.flowStatus ?? '')
  if (['4', '5', '6', '10'].includes(status))
    return { statusTagType: 'danger', statusIcon: 'ri:close-circle-line' } as const
  if (['7', '9', '11'].includes(status) || record.skipType === 'REJECT')
    return { statusTagType: 'warning', statusIcon: 'ri:history-line' } as const
  if (['2', '3', '8'].includes(status) || record.skipType === 'PASS')
    return { statusTagType: 'success', statusIcon: 'ri:check-line' } as const
  if (status === '1') return { statusTagType: 'primary', statusIcon: 'ri:time-line' } as const
  return { statusTagType: 'info', statusIcon: 'ri:git-commit-line' } as const
}

export function buildApprovalTimeline<T extends ApprovalRecord>(
  history: readonly T[],
  locale = 'en'
) {
  return history.map((record, index) => {
    const ms = record.durationMs
    const durationMs =
      typeof ms === 'number' && Number.isFinite(ms) && ms >= 0
        ? ms
        : (interval(record.startTime, record.endTime) ??
          interval(history[index - 1]?.createTime, record.createTime))
    return {
      ...record,
      ...approvalStatus(record),
      durationMs,
      durationLabel: formatDuration(durationMs, locale)
    }
  })
}

export const requiresReason = (action: string) =>
  ['reject', 'rejectNode', 'terminate'].includes(action)
interface ApprovalInput {
  message?: string
  handlers?: Array<string | number>
  nodeCode?: string
}
export function validateApprovalOp(
  action: string,
  input: ApprovalInput,
  nodes?: readonly ApprovalRecord[]
) {
  const errors: Partial<Record<keyof ApprovalInput, string>> = {}
  if (requiresReason(action) && !input.message?.trim())
    errors.message = 'c5LowcodeFlow.flowCenter.reasonRequired'
  if (
    action === 'rejectNode' &&
    (!input.nodeCode?.trim() || (nodes && !nodes.some((node) => node.nodeCode === input.nodeCode)))
  )
    errors.nodeCode = 'pages.system.flowCenter.selectHistoryNode'
  if (
    ['transfer', 'depute', 'addSignature', 'reductionSignature', 'copy'].includes(action) &&
    !input.handlers?.some((id) => id != null && String(id).trim())
  )
    errors.handlers = 'pages.system.flowCenter.selectUserWarn'
  return { valid: !Object.keys(errors).length, errors }
}

export function buildReturnTargetPreview(
  action: string,
  history: readonly ApprovalRecord[],
  nodes: readonly ApprovalRecord[] = [],
  nodeCode = '',
  currentCode?: string
) {
  if (action !== 'reject' && action !== 'rejectNode') return null
  const selected =
    action === 'rejectNode' ? nodes.find((node) => node.nodeCode === nodeCode) : undefined
  if (action === 'rejectNode' && (!nodeCode || !selected)) return null
  // Use the last visit on a repeated path. A pending current task is not a rollback step.
  const visits = history.filter(
    (item) =>
      item.skipType !== 'NONE' &&
      (item.nodeName || item.nodeCode) &&
      (approvalStatus(item).statusTagType === 'success' ||
        (action === 'rejectNode' && item.flowStatus == null && !item.skipType))
  )
  let steps = 0
  for (let i = visits.length - 1; i >= 0; i--) {
    const item = visits[i]
    if (currentCode && item.nodeCode === currentCode && steps === 0) continue
    steps++
    if (
      selected &&
      (item.nodeCode ? item.nodeCode !== nodeCode : item.nodeName !== selected.nodeName)
    )
      continue
    return {
      nodeCode: selected?.nodeCode || item.nodeCode,
      nodeName: selected?.nodeName || item.nodeName,
      handler: item.approver || item.handler,
      createTime: item.createTime,
      steps
    }
  }
  if (action !== 'rejectNode' || !selected) return null
  return {
    nodeCode,
    nodeName: selected.nodeName,
    handler: selected.approver || selected.handler,
    createTime: selected.createTime,
    steps: undefined
  }
}
