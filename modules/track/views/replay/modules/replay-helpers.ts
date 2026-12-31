import type { fetchTrackReplayEvents } from '@/api/track'

export const speeds = [1, 2, 4, 8] as const
type Speed = (typeof speeds)[number]
export type Playback = { speed: Speed; skipInactive: boolean }

export function playbackOptions(speed: unknown = 1, skipInactive: unknown = true): Playback {
  return {
    speed: speeds.find((item) => item === speed) ?? 1,
    skipInactive: typeof skipInactive === 'boolean' ? skipInactive : true
  }
}

// Reject negative, fractional, exponent, repeated and unsafe query parameters.
export function readOffset(value: unknown): number | undefined {
  if (typeof value !== 'string' || !/^(?:0|[1-9]\d{0,15})$/.test(value)) return
  const ms = Number(value)
  return Number.isSafeInteger(ms) ? ms : undefined
}

export function clampOffset(value: number, duration: number) {
  if (!Number.isFinite(value) || !Number.isFinite(duration)) return 0
  return Math.max(0, Math.floor(Math.min(value, duration, Number.MAX_SAFE_INTEGER)))
}

export function offsetLabel(ms: number) {
  const seconds = Math.floor(ms / 1000)
  return [Math.floor(seconds / 60), seconds % 60].map((n) => String(n).padStart(2, '0')).join(':')
}

export function replayTarget(appKey: string, sessionId: string, ms?: number, segment = 0) {
  const query: Record<string, string> = { appKey, sessionId }
  if (ms != null) query.t = String(clampOffset(ms, Number.MAX_SAFE_INTEGER))
  if (Number.isSafeInteger(segment) && segment > 0) query.segment = String(segment)
  return { path: '/track/replay', query }
}

/** Vue Router uses hash history. Preserve the deployment path, never the surrounding query. */
export function replayLink(current: string, href: string) {
  const base = new URL(current)
  base.search = ''
  base.hash = ''
  const hash = href.indexOf('#')
  if (hash >= 0) base.hash = href.slice(hash)
  else {
    const target = new URL(href, base)
    base.pathname = target.pathname
    base.search = target.search
  }
  return base.href
}

export type SessionEvent = Awaited<ReturnType<typeof fetchTrackReplayEvents>>[number]

function markerKind(name: string) {
  switch (name) {
    case '$error':
    case 'error':
      return 'error'
    case '$click':
    case 'click':
      return 'click'
    case '$pageview':
    case '$route':
    case '$route_change':
    case 'route':
      return 'route'
    case 'api_request':
      return 'api'
    default:
      return 'other'
  }
}

export function replayMarkers(events: readonly SessionEvent[], first: number, last: number) {
  if (!Number.isFinite(first) || !Number.isFinite(last) || first >= last) return []
  return events
    .filter((e) => Number.isFinite(e?.ts) && e.ts >= first && e.ts <= last)
    .map(({ eventName, ts }) => ({
      eventName,
      ts,
      kind: markerKind(eventName),
      offset: clampOffset(ts - first, last - first),
      left: ((ts - first) * 100) / (last - first)
    }))
    .sort((a, b) => a.ts - b.ts)
}

type SegmentRange = { first: number; last: number; error: string }

export function replayPosition(
  segments: readonly SegmentRange[],
  segment?: number,
  offset?: number,
  errorTs?: number
) {
  let index =
    segment != null && segments[segment] && !segments[segment].error
      ? segment
      : Math.max(
          0,
          segments.findIndex((item) => !item.error)
        )
  let time = offset ?? 0
  if (errorTs != null && Number.isFinite(errorTs)) {
    let distance = Infinity
    segments.forEach(({ first, last, error }, i) => {
      if (error) return
      const seek = clampOffset(errorTs - first, last - first)
      const gap = Math.abs(errorTs - first - seek)
      if (gap < distance) {
        distance = gap
        index = i
        time = seek
      }
    })
  }
  const active = segments[index]
  return { index, time: active ? clampOffset(time, active.last - active.first) : 0 }
}
