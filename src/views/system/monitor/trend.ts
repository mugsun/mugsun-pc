export const SAMPLE_LIMIT = 20
export interface MonitorSample {
  cpu: number | null
  memory: number | null
  heap: number | null
}

function clamp(percent: number) {
  return Math.min(100, Math.max(0, percent))
}

function normalize(value: number | null) {
  return value != null && Number.isFinite(value) ? clamp(value) : null
}

export function pushMonitorSample(samples: readonly MonitorSample[], sample: MonitorSample) {
  return [
    ...samples.slice(1 - SAMPLE_LIMIT),
    { cpu: normalize(sample.cpu), memory: normalize(sample.memory), heap: normalize(sample.heap) }
  ]
}

// 固定纵轴 0–100%，单点横向延伸，预留描边空间。
export function sparklinePoints(values: readonly number[], width = 200, height = 40) {
  const data = values.filter(Number.isFinite)
  if (!data.length) return { line: '', area: '' }
  if (data.length === 1) data.push(data[0])
  const line = data
    .map((value, index) => {
      const x = (index * width) / (data.length - 1)
      const y = height - 2 - (clamp(value) * (height - 4)) / 100
      return [Number(x.toFixed(2)), Number(y.toFixed(2))].join(',')
    })
    .join(' ')
  return { line, area: `0,${height} ${line} ${width},${height}` }
}

export function formatLastUpdated(
  last: number | null,
  now: number,
  translate: (key: string, params: { count: number }) => string
) {
  if (last == null) return '—'
  const seconds = Math.max(0, Math.floor((now - last) / 1000))
  if (seconds < 1) return translate('c5OpsNotify.monitor.now', { count: 0 })
  if (seconds < 60) return translate('c5OpsNotify.monitor.seconds', { count: seconds })
  return translate('c5OpsNotify.monitor.minutes', { count: Math.floor(seconds / 60) })
}

export function pollingState(manual: boolean, hidden: boolean) {
  return manual ? 'paused' : hidden ? 'hidden' : 'running'
}
