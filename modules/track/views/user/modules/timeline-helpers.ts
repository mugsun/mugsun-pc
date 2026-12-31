import type { TrackUserTimelineResult } from '@/api/track'
import { fmtTrackDuration } from '../../shared/useTrackApp'

export type TimelineEvent = TrackUserTimelineResult['records'][number]

export function highlightParts(text: string, keyword: string) {
  const needle = keyword.trim()
  if (!needle) return [{ text, match: false }]
  const literal = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return text.split(new RegExp(`(${literal})`, 'iu')).map((part, i) => ({
    text: part,
    match: i % 2 === 1
  }))
}

export function eventProps(raw: string | null) {
  let data: Record<string, unknown> = {}
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : null
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed))
      data = parsed as Record<string, unknown>
  } catch {
    // Malformed properties must not hide the rest of the event.
  }
  const text = (key: string) => {
    const value = data[key]
    return typeof value === 'string' || typeof value === 'number' ? String(value) : ''
  }
  const number = (key: string) => {
    const value = text(key).trim()
    return value && Number.isFinite(Number(value)) ? Number(value) : undefined
  }
  return {
    status: number('status'),
    duration_ms: number('duration_ms'),
    response_size: number('response_size'),
    method: text('method'),
    url: text('url'),
    body_skipped: text('body_skipped'),
    error_message: text('error_message'),
    page_title: text('page_title'),
    element_text: text('element_text'),
    element_id: text('element_id'),
    href: text('href'),
    message: text('message'),
    user_id: text('user_id'),
    name: text('name'),
    value: text('value')
  }
}

type Translate = (key: string) => string
export function describeEvent(e: TimelineEvent, t: Translate) {
  const props = eventProps(e.props)
  return { event: e, props, page: e.routePath || e.urlPath || '-', ...meta(e, props, t) }
}
export type EventEntry = ReturnType<typeof describeEvent>

/** 事件 → 图标/分类/可读标题/可选原始事件代码/摘要（完整覆盖 SDK 系统事件与自定义事件） */
function meta(
  e: TimelineEvent,
  p: ReturnType<typeof eventProps>,
  t: Translate
): {
  icon: string
  cls: string
  title: string
  code?: string
  summary: string
} {
  const raw = String(e.eventName || '')
  switch (raw) {
    case '$pageview':
      return {
        icon: 'ri:window-line',
        cls: 'pv',
        title: t('pages.track.user.eventPageview'),
        code: raw,
        summary: p.page_title || e.routePath || e.urlPath || ''
      }
    case '$pageleave':
      return {
        icon: 'ri:door-open-line',
        cls: 'pv',
        title: t('pages.track.user.eventPageleave'),
        code: raw,
        summary: fmtTrackDuration(p.duration_ms)
      }
    case '$click':
      return {
        icon: 'ri:cursor-line',
        cls: 'click',
        title: t('pages.track.user.eventClick'),
        code: raw,
        summary: p.element_text || p.element_id || p.href || ''
      }
    case '$error':
      return {
        icon: 'ri:bug-line',
        cls: 'error',
        title: t('pages.track.user.eventError'),
        code: raw,
        summary: p.message || ''
      }
    case 'api_request':
      return {
        icon: 'ri:exchange-line',
        cls: 'api',
        title: t('pages.track.user.eventApi'),
        code: raw,
        summary: `${p.method ?? ''} ${shortUrl(p.url)}`
      }
    case '$identify':
      return {
        icon: 'ri:user-line',
        cls: 'custom',
        title: t('pages.track.user.eventIdentify'),
        code: raw,
        summary: p.user_id ? String(p.user_id) : ''
      }
    case '$session_start':
      return {
        icon: 'ri:play-circle-line',
        cls: 'session',
        title: t('c6TrackRum.user.start'),
        code: raw,
        summary: e.routePath || e.urlPath || ''
      }
    case '$session_end':
      return {
        icon: 'ri:door-open-line',
        cls: 'session',
        title: t('c6TrackRum.user.end'),
        code: raw,
        summary: fmtTrackDuration(p.duration_ms ?? e.durationMs)
      }
    case '$web_vitals':
      return {
        icon: 'ri:speed-line',
        cls: 'perf',
        title: t('c6TrackRum.user.vitals'),
        code: raw,
        summary: p.name && p.value !== '' ? `${p.name}: ${p.value}` : ''
      }
    case '$exposure':
      return {
        icon: 'ri:eye-line',
        cls: 'click',
        title: t('c6TrackRum.user.exposure'),
        code: raw,
        summary: p.element_text || p.element_id || ''
      }
    default:
      if (raw.startsWith('$')) {
        const readable = raw
          .slice(1)
          .replace(/_/g, ' ')
          .replace(/\b\w/g, (c) => c.toUpperCase())
        return {
          icon: 'ri:flashlight-line',
          cls: 'custom',
          title: readable,
          code: raw,
          summary: ''
        }
      }
      return { icon: 'ri:flashlight-line', cls: 'custom', title: raw || '-', summary: '' }
  }
}

/** 完整 URL → 去 origin 的短路径（含查询串），行内摘要用 */
function shortUrl(url?: string): string {
  if (!url) return '-'
  try {
    const u = new URL(url)
    return u.pathname + u.search
  } catch {
    return url
  }
}

export function statusTagType(status?: number): 'success' | 'warning' | 'danger' | 'info' {
  const s = Number(status)
  if (!s) return 'info'
  if (s >= 500) return 'danger'
  if (s >= 400) return 'warning'
  return 'success'
}

// ===== 会话分组（记录按时间倒序，同会话连续归并；跨页追加自然续组） =====
interface SessionGroup {
  key: string
  sessionId: string
  events: EventEntry[]
  startTs: number
  endTs: number
  pageCount: number
  hasReplay: boolean
}

export function groupSessions(entries: EventEntry[]): SessionGroup[] {
  const groups: SessionGroup[] = []
  for (const entry of entries) {
    const e = entry.event
    const ts = Number(e.ts) || 0
    const last = groups[groups.length - 1]
    if (last && last.sessionId === (e.sessionId || '-')) {
      last.events.push(entry)
      last.startTs = Math.min(last.startTs, ts)
      last.endTs = Math.max(last.endTs, ts)
      if (e.eventName === '$pageview') last.pageCount++
      if (e.hasReplay === 1) last.hasReplay = true
    } else {
      groups.push({
        key: `${e.sessionId}-${e.eventId}`,
        sessionId: e.sessionId || '-',
        events: [entry],
        startTs: ts,
        endTs: ts,
        pageCount: e.eventName === '$pageview' ? 1 : 0,
        hasReplay: e.hasReplay === 1
      })
    }
  }
  return groups
}

// Filter within sessions so hidden rows do not change duration, page count or replay availability.
export function filterSessions(groups: SessionGroup[], eventName: string, keyword: string) {
  const query = keyword.trim().toLowerCase()
  if (!eventName && !query) return groups
  return groups.flatMap((group) => {
    const events = group.events.filter(
      (item) =>
        (!eventName || item.event.eventName === eventName) &&
        (!query ||
          [item.title, item.code, item.summary, item.page].some((text) =>
            text?.toLowerCase().includes(query)
          ))
    )
    return events.length ? [{ ...group, events }] : []
  })
}
