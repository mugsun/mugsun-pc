import type { TrackAppHealthSummary } from '@/api/track'

export type SdkPlatform = 'web' | 'uniappx'

function httpUrl(value: string, base?: string) {
  if (!value || /[\s\\]/u.test(value) || !/^(?:https?:\/\/[^/]|\/(?!\/))/i.test(value)) return
  try {
    const url = new URL(value, base)
    if (url.username || url.password || !['http:', 'https:'].includes(url.protocol)) return
    return url
  } catch {
    return undefined
  }
}

export function runtimeEndpoint(origin: string, endpoint?: string) {
  const base = httpUrl(origin)?.origin
  const configured = typeof endpoint === 'string' ? endpoint.trim() : ''
  const url = httpUrl(configured, base)
  if (!url) return (base ?? '') + '/api'
  // The SDK appends the collection path. Omit the query and fragment from copied code.
  const prefix = url.pathname.replace(/\/+$/, '').replace(/\/track\/collect$/, '')
  return url.origin + prefix
}

export function buildSdkSnippet(platform: SdkPlatform, appKey: string, endpoint: string) {
  if (!appKey.trim()) return ''
  const key = JSON.stringify(appKey.trim())
  const base = JSON.stringify(endpoint.replace(/\/+$/, ''))
  if (platform === 'web') {
    return `import { createTracker } from '@mugsun/track-web'

const tracker = createTracker({
  endpoint: ${base},
  appKey: ${key},
  release: '1.0.0'
})

tracker.track('button_click', { name: 'demo' })`
  }
  // UniApp X uses the same collection envelope, sent via the native UTS request API.
  return `const endpoint = ${base}
const appKey = ${key}

function newId(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function initTracker(): string {
  const storageKey = 'track:visitor:' + appKey
  const saved = uni.getStorageSync(storageKey)
  if (typeof saved == 'string' && saved.length > 0) return saved
  const id = newId()
  uni.setStorageSync(storageKey, id)
  return id
}

const visitorId = initTracker()
const sessionId = newId()

function track(eventName: string, props: UTSJSONObject) {
  const now = Date.now()
  uni.request({
    url: endpoint + '/track/collect',
    method: 'POST',
    header: { 'Content-Type': 'application/json' },
    data: {
      app_key: appKey, schema_version: '1',
      sdk: { platform: 'uniappx', version: '1.0.0' },
      sent_at: now,
      events: [{
        event_id: newId(), event: eventName, ts: now,
        distinct_id: visitorId, session_id: sessionId,
        user_id: null, props: props
      }]
    }
  })
}

track('button_click', { name: 'demo' })`
}

type Health = Pick<TrackAppHealthSummary, 'enabled' | 'lastReceivedAt' | 'fail7d' | 'staleAfterMs'>

export function gradeIngestionHealth(app: Health | undefined, now: number) {
  if (!app) return { grade: 'pending', tagType: 'info' } as const
  if (!app.enabled || app.fail7d > 0) return { grade: 'abnormal', tagType: 'danger' } as const
  const last = Number(app.lastReceivedAt)
  if (!Number.isFinite(last) || last <= 0) return { grade: 'pending', tagType: 'info' } as const
  if (now - last > (app.staleAfterMs > 0 ? app.staleAfterMs : 86400000)) {
    return { grade: 'idle', tagType: 'warning' } as const
  }
  return { grade: 'healthy', tagType: 'success' } as const
}
