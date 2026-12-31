import { useLocalStorage } from '@vueuse/core'
import { computed, onActivated, onDeactivated, onMounted, ref, watch, type WatchSource } from 'vue'
import { fetchTrackAppPage } from '@/api/track'

// 模块级单例：12 个埋点页共享同一份应用列表缓存 + 选中态，防每次切换路由重复打 app/page?pageSize=100。
const appRecords = ref<ApiRow<'TrackApp'>[]>([])
const appOptions = ref<Array<{ label: string; value: string }>>([])
const appKey = useLocalStorage('track:appKey', '')
const days = useLocalStorage('track:days', 7)
const appsLoading = ref(false)
/** 应用列表加载失败（页面据此显示错误态而不是引导空态） */
const appsError = ref<unknown>(null)
let inflightApps: Promise<void> | null = null
let appsGeneration = 0
let loadedAt = 0
const APPS_TTL_MS = 30_000

const selectedApp = computed(
  () => appRecords.value.find((r) => String(r.appKey) === appKey.value) ?? null
)

/** 失效应用缓存（应用增删改后调用，确保全站下拉立即可见最新名称与开关态） */
export function invalidateTrackApps(): void {
  loadedAt = 0
}

/**
 * `<keep-alive>` 失活保护版 watch：页面在后台时共享 `appKey`/`days` 变化不立刻发 HTTP 请求，
 * 仅标记脏态，等用户切回本页（`onActivated`）时再补查一次，消除跨页背景流量泄漏。
 */
export function useActiveWatch<T>(
  source: WatchSource<T> | WatchSource<unknown>[],
  cb: () => void,
  opts?: { immediate?: boolean }
): void {
  let active = true
  let dirty = false
  onActivated(() => {
    active = true
    if (dirty) {
      dirty = false
      cb()
    }
  })
  onDeactivated(() => {
    active = false
  })
  watch(
    source as WatchSource<unknown>,
    () => {
      if (!active) {
        dirty = true
        return
      }
      cb()
    },
    { immediate: opts?.immediate }
  )
}

/**
 * 埋点看板共用：应用选择器（跨页缓存 + localStorage 持久化）+ 统计天数。
 * 应用下拉取 track_app 前 100 条；选中项失效（被删/未选）时回退第一个应用。
 */
export function useTrackApp() {
  const loadApps = async (force: boolean | unknown = false): Promise<void> => {
    const forceRefresh = force === true
    if (!forceRefresh && appOptions.value.length > 0 && Date.now() - loadedAt < APPS_TTL_MS) {
      return
    }
    if (!forceRefresh && inflightApps) {
      return inflightApps
    }
    const generation = ++appsGeneration
    appsLoading.value = true
    appsError.value = null
    const req = (async () => {
      try {
        const resp = await fetchTrackAppPage({ pageNum: 1, pageSize: 100 })
        if (generation !== appsGeneration) return
        const records = resp?.records ?? []
        appRecords.value = records
        appOptions.value = records.flatMap(({ appName, appKey }) =>
          appKey ? [{ label: appName || appKey, value: appKey }] : []
        )
        loadedAt = Date.now()
        if (!appOptions.value.some((o) => o.value === appKey.value)) {
          appKey.value = appOptions.value[0]?.value ?? ''
        }
      } catch (err) {
        // 请求层已 toast；这里只记下错误供页面显示错误态，不再上抛成未处理的 Promise
        if (generation === appsGeneration) appsError.value = err
      } finally {
        if (generation === appsGeneration) appsLoading.value = false
      }
    })()
    inflightApps = req
    void req.finally(() => {
      if (inflightApps === req) inflightApps = null
    })
    return req
  }

  onMounted(() => void loadApps(false))

  return { appOptions, appRecords, selectedApp, appKey, days, appsLoading, appsError, loadApps }
}

const pad = (n: number): string => String(n).padStart(2, '0')

/** epoch 毫秒 → MM-DD HH:mm:ss */
export function fmtTrackTime(ts?: number | string): string {
  if (ts === undefined || ts === null || ts === '') return '-'
  const d = new Date(Number(ts))
  if (Number.isNaN(d.getTime())) return '-'
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

/** epoch 毫秒 → HH:mm:ss（实时流/日内趋势横轴用） */
export function fmtTrackClock(ts?: number | string): string {
  if (ts === undefined || ts === null || ts === '') return '-'
  const d = new Date(Number(ts))
  if (Number.isNaN(d.getTime())) return '-'
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

/** 毫秒时长 → 紧凑可读（1.2s / 3m05s / —） */
export function fmtTrackDuration(ms?: number | null): string {
  if (ms === undefined || ms === null || Number.isNaN(Number(ms))) return '-'
  const v = Number(ms)
  if (v < 1000) return `${Math.round(v)}ms`
  const s = Math.round(v / 1000)
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  return `${m}m${pad(s % 60)}s`
}

/** 字节数 → 紧凑可读（512B / 36.4KB / 2.1MB） */
export function fmtTrackSize(bytes?: number | null): string {
  if (bytes === undefined || bytes === null || Number.isNaN(Number(bytes))) return '-'
  const v = Number(bytes)
  if (v < 1024) return `${v}B`
  if (v < 1024 * 1024) return `${(v / 1024).toFixed(1)}KB`
  return `${(v / 1024 / 1024).toFixed(2)}MB`
}

/** 兼容 epoch 毫秒与已格式化时间字符串（实体审计列为字符串、分析接口为 epoch） */
export function fmtTrackTimeAuto(v?: number | string): string {
  if (v === undefined || v === null || v === '') return '-'
  if (typeof v === 'number' || /^\d{10,}$/.test(String(v))) return fmtTrackTime(Number(v))
  // ISO 等日期字符串统一格式化为 YYYY-MM-DD HH:mm（原始串带 T 与毫秒，不便阅读）
  const d = new Date(String(v))
  if (Number.isNaN(d.getTime())) return String(v)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}
