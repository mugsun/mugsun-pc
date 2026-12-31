import { computed, onActivated, onDeactivated, onScopeDispose, ref, watch, type Ref } from 'vue'
import { useRoute, useRouter, type LocationQuery } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { copyText } from '@/utils/clipboard'

type Value = string | number
type Values = Record<string, Value>
interface QueryOptions {
  defaults?: Values
  allowed?: Record<string, readonly Value[]>
  validate?: Record<string, (value: string) => boolean>
}

function defaultsFor(options: QueryOptions) {
  return { appKey: '', days: 7, ...options.defaults } as Values
}

function parseField(key: string, raw: unknown, fallback: Value, options: QueryOptions) {
  if (typeof raw !== 'string' || !raw.trim()) return
  const value = raw.trim()
  if (typeof fallback === 'number' && !/^[1-9]\d*$/.test(value)) return
  const parsed = typeof fallback === 'number' ? Number(value) : value
  if (typeof parsed === 'number' && !Number.isSafeInteger(parsed)) return
  const allowed = options.allowed?.[key] ?? (key === 'days' ? [1, 7, 30] : undefined)
  if (allowed && !allowed.includes(parsed)) return
  if (options.validate?.[key] && !options.validate[key](value)) return
  return parsed
}

/** Only declared fields are owned. Reject duplicate scalar keys instead of guessing. */
export function parseTrackUrlQuery(query: LocationQuery, options: QueryOptions = {}): Values {
  const parsed: Values = {}
  for (const [key, fallback] of Object.entries(defaultsFor(options))) {
    const value = parseField(key, query[key], fallback, options)
    if (value !== undefined) parsed[key] = value
  }
  return parsed
}

export function buildTrackUrlQuery(
  state: Values,
  current: LocationQuery = {},
  options: QueryOptions = {}
): LocationQuery {
  const next = { ...current }
  for (const [key, fallback] of Object.entries(defaultsFor(options))) {
    delete next[key]
    const value = parseField(key, String(state[key] ?? ''), fallback, options)
    if (value !== undefined && value !== fallback) next[key] = String(value)
  }
  return next
}

export function hasTrackQueryDiff(a: LocationQuery, b: LocationQuery) {
  return (
    Object.keys(a).length !== Object.keys(b).length ||
    Object.keys(a).some((key) => JSON.stringify(a[key]) !== JSON.stringify(b[key]))
  )
}

export function useTrackUrlState(fields: Record<string, Ref<Value>>, options: QueryOptions = {}) {
  const route = useRoute()
  const router = useRouter()
  const { t } = useI18n()
  const path = route.path
  const defaults = defaultsFor(options)
  const revision = ref(0)
  let active = true
  let syncing = false
  let dirty = false
  let pending: LocationQuery | undefined
  const ownsRoute = () => active && route.path === path
  const snapshot = () =>
    Object.fromEntries(Object.entries(fields).map(([k, field]) => [k, field.value]))
  const nextQuery = () => buildTrackUrlQuery(snapshot(), route.query, options)

  function hydrate(initial = false) {
    if (!ownsRoute()) return
    const parsed = parseTrackUrlQuery(route.query, options)
    const before = snapshot()
    // A bare menu entry inherits the shared app and range. A shared link that
    // omits days means seven days, even if the recipient last selected thirty.
    for (const [key, field] of Object.entries(fields)) {
      if (key === 'appKey' && !parsed.appKey) continue
      if (
        key === 'days' &&
        !parsed.days &&
        !parsed.appKey &&
        (options.allowed?.days ?? [1, 7, 30]).includes(field.value)
      )
        continue
      const value = parsed[key] ?? defaults[key]
      if (value !== undefined && field.value !== value) field.value = value
    }
    if (!initial && Object.keys(fields).some((k) => before[k] !== fields[k].value)) revision.value++
  }

  async function sync() {
    if (!ownsRoute()) return
    if (syncing) {
      dirty = true
      return
    }
    const query = nextQuery()
    if (!hasTrackQueryDiff(route.query, query)) return
    syncing = true
    pending = query
    try {
      await router.replace({ query, hash: route.hash })
    } catch {
      if (ownsRoute()) ElMessage.warning(t('c5TrackDeep.share.syncFailed'))
    } finally {
      syncing = false
      pending = undefined
      const retry = dirty
      dirty = false
      if (retry && ownsRoute()) void sync()
    }
  }

  // Hydrate synchronously before the page registers its first data request.
  hydrate(true)
  watch(
    () => route.query,
    (query) => {
      if (!ownsRoute() || (pending && !hasTrackQueryDiff(query, pending))) return
      hydrate()
      // A back/forward navigation may change only the spelling of an empty
      // or default filter. In that case the state watcher will not fire.
      const canonical = nextQuery()
      if (!syncing && Object.keys(defaults).some((key) => key in query && !(key in canonical)))
        void sync()
    },
    { flush: 'sync' }
  )
  watch(snapshot, sync, { immediate: true, flush: 'post' })
  onDeactivated(() => {
    active = false
  })
  onScopeDispose(() => {
    active = false
  })
  onActivated(() => {
    if (active) return
    active = true
    hydrate()
    void sync()
  })

  const shareUrl = computed(() => {
    const href = router.resolve({ path, query: nextQuery(), hash: route.hash }).href
    return new URL(href, window.location.href).href
  })
  async function copyShareLink() {
    if (!ownsRoute() || !fields.appKey?.value) return
    if (await copyText(shareUrl.value)) ElMessage.success(t('c5TrackDeep.share.copied'))
    else ElMessage.error(t('c5TrackDeep.copyFailed'))
  }
  return { shareUrl, copyShareLink, revision }
}
