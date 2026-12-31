import type { CloudServiceInstance } from '@/api/cloud'

export const severity = { normal: 0, warn: 1, critical: 2 } as const
const tones = { normal: 'success', warn: 'warning', critical: 'danger' } as const
type Level = keyof typeof severity
type Signal = 'unreachable' | 'status' | 'errorRate' | 'p99' | 'maxTime' | 'heap'
export interface ServiceGrade {
  level: Level
  type: (typeof tones)[Level]
  reasons: Array<{ signal: Signal; value: string }>
}

export function gradeServiceHealth(
  instance: Pick<CloudServiceInstance, 'reachable' | 'healthStatus' | 'metrics'>
): ServiceGrade {
  const result: ServiceGrade = { level: 'normal', type: 'success', reasons: [] }
  function add(level: Level, signal: Signal, value = '') {
    if (severity[level] > severity[result.level]) result.level = level
    result.reasons.push({ signal, value })
  }
  const status = (instance.healthStatus ?? '').trim().toUpperCase()
  if (instance.reachable === false) add('critical', 'unreachable')
  if (status === 'DOWN' || status === 'OUT_OF_SERVICE') add('critical', 'status', status)
  else if (status && status !== 'UP' && status !== 'HEALTHY') add('warn', 'status', status)

  const metrics = instance.metrics ?? {}
  function metric(...names: string[]) {
    return names
      .map((name) => metrics[name])
      .find((number) => Number.isFinite(number) && number >= 0)
  }
  function threshold(
    signal: Signal,
    number: number | undefined,
    warn: number,
    critical: number,
    unit: string
  ) {
    if (number === undefined || number < warn) return
    add(number >= critical ? 'critical' : 'warn', signal, Number(number.toFixed(2)) + unit)
  }

  const count = metric('http.server.requests.count', 'http.server.requests.total')
  const errors = metric(
    'http.server.requests.5xx.count',
    'http.server.requests.5xx',
    'http.server.requests.errors'
  )
  const rates = [
    metric(
      'http.server.requests.error.rate',
      'http.server.requests.errorRate',
      'http.error.rate',
      'errorRate',
      'error.rate'
    ),
    metric(
      'http.server.requests.5xx.ratio',
      'http.server.requests.5xx.rate',
      'http.5xx.ratio',
      '5xxRatio'
    ),
    count && errors !== undefined ? errors / count : undefined
  ]
  const percent = Math.max(
    metric('http.server.requests.error.percent') ?? 0,
    ...rates.map((rate) => (rate === undefined ? 0 : rate <= 1 ? rate * 100 : rate))
  )
  threshold('errorRate', percent, 1, 5, '%')
  const p99 = metric(
    'http.server.requests.p99',
    'http.server.requests.p99.ms',
    'http.p99.ms',
    'p99Ms',
    'p99'
  )
  if (p99 !== undefined) threshold('p99', p99, 400, 1000, ' ms')
  else threshold('maxTime', metric('http.server.requests.max'), 400, 1000, ' ms')
  const used = metric('jvm.memory.used')
  const max = metric('jvm.memory.max')
  if (max && used !== undefined) threshold('heap', (used / max) * 100, 70, 85, '%')
  result.type = tones[result.level]
  return result
}
