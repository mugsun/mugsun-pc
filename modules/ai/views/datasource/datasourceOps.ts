export type ConnectionId = string | number

export interface DatasourceRow {
  id: ConnectionId
  name: string
  dbType: string
  jdbcUrl?: string
  username?: string
  remark?: string
}

export interface AiTestResult {
  success?: boolean
  ok?: boolean
  connected?: boolean
  latencyMs?: number | null
  errorSummary?: string | null
  message?: string | null
}

export function normalizeTestOutcome(
  res: AiTestResult | undefined,
  elapsedMs: number,
  checkedAt: string
) {
  const success = (res?.success ?? res?.ok ?? res?.connected) === true
  const latency = res?.latencyMs
  const latencyMs =
    typeof latency === 'number' && Number.isFinite(latency) && latency >= 0
      ? latency
      : Math.max(0, Math.round(Number.isFinite(elapsedMs) ? elapsedMs : 0))
  const message = (res?.message ?? '').trim().slice(0, 240)
  const errorSummary = success ? '' : (res?.errorSummary?.trim() || message).slice(0, 240)
  return { success, latencyMs, checkedAt, errorSummary, message }
}

export type TestOutcome = ReturnType<typeof normalizeTestOutcome>

export function isFormSnapshotDirty(
  current: Record<string, unknown>,
  baseline: Record<string, unknown>,
  keys: string[]
): boolean {
  return keys.some((key) => !Object.is(current[key] ?? '', baseline[key] ?? ''))
}
