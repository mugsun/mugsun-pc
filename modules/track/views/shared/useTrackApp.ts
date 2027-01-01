import { useLocalStorage } from '@vueuse/core'
import { computed, onActivated, onDeactivated, onMounted, ref, watch, type WatchSource } from 'vue'
import { fetchTrackAppPage } from '@/api/track'
import { captureAccountScope, sameOwner } from '@/store/accountStorage'
import { useUserStore } from '@/store/modules/user'
import { onSessionChange } from '@/utils/sessionScope'

// 模块级单例：12 个埋点页共享同一份应用列表缓存 + 选中态，防每次切换路由重复打 app/page?pageSize=100。
const appRecords = ref<ApiRow<'TrackApp'>[]>([])
const appOptions = computed(() =>
  appRecords.value.flatMap(({ appName, appKey }) =>
    appKey ? [{ label: appName || appKey, value: appKey }] : []
  )
)
const selection = ref('')
const days = useLocalStorage('track:days', 7)
const appsLoading = ref(false)
/** 应用列表加载失败（页面据此显示错误态而不是引导空态） */
const appsError = ref<unknown>(null)
let inflightApps: Promise<void> | null = null
let inflightAccount: ReturnType<typeof captureAccountScope> = null
let appsGeneration = 0
let loadedAt = 0
const APPS_TTL_MS = 30_000
let loadedAccount: ReturnType<typeof captureAccountScope> = null

const hasApp = (key: string) => appOptions.value.some((option) => option.value === key)
const appKey = computed({
  get: () => selection.value,
  set(value: string) {
    // 页面初始化时允许 URL 先给出候选值，列表确认前不写入账户存储。
    if (!loadedAccount) {
      selection.value = value
      return
    }
    if (!loadedAccount.isCurrent() || (value && !hasApp(value))) return
    const key = loadedAccount.storageKey('track:appKey:v2')
    try {
      if (value) localStorage.setItem(key, value)
      else localStorage.removeItem(key)
    } catch {
      // 浏览器禁用存储时保留本次会话的内存选择。
    }
    selection.value = value
  }
})

/** 会话结束时立即摘除旧请求，不能让迟到的响应或 finally 覆盖新账户。 */
export function resetTrackApps(): void {
  appsGeneration++
  inflightApps = null
  inflightAccount = null
  loadedAccount = null
  loadedAt = 0
  appRecords.value = []
  selection.value = ''
  appsError.value = null
  appsLoading.value = false
}

onSessionChange(resetTrackApps)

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
  const user = useUserStore()
  try {
    localStorage.removeItem('track:appKey')
  } catch {
    // 旧的跨账户键永远不参与恢复。
  }
  const loadApps = async (force: boolean | unknown = false): Promise<void> => {
    const account = captureAccountScope(user)
    // 即使调用方直接替换了账户，缓存和在途请求也只能由原账户复用。
    const loadedHere = loadedAccount?.isCurrent() && sameOwner(loadedAccount.owner, account?.owner)
    const loadingHere =
      inflightAccount?.isCurrent() && sameOwner(inflightAccount.owner, account?.owner)
    if ((loadedAccount && !loadedHere) || (inflightAccount && !loadingHere)) resetTrackApps()
    if (!account) return
    const forceRefresh = force === true
    if (
      !forceRefresh &&
      loadedHere &&
      appOptions.value.length > 0 &&
      Date.now() - loadedAt < APPS_TTL_MS
    ) {
      return
    }
    if (!forceRefresh && loadingHere && inflightApps) {
      return inflightApps
    }
    const generation = ++appsGeneration
    const current = () => generation === appsGeneration && account.isCurrent()
    appsLoading.value = true
    appsError.value = null
    const req = (async () => {
      try {
        const resp = await fetchTrackAppPage({ pageNum: 1, pageSize: 100 })
        if (!current()) return
        appRecords.value = resp?.records ?? []
        if (!current()) return
        loadedAt = Date.now()
        let candidate = selection.value
        if (!candidate) {
          try {
            candidate = localStorage.getItem(account.storageKey('track:appKey:v2')) ?? ''
          } catch {
            // 无法恢复时选用新列表的首项。
          }
        }
        loadedAccount = account
        appKey.value = hasApp(candidate) ? candidate : (appOptions.value[0]?.value ?? '')
      } catch (err) {
        // 请求层已 toast；这里只记下错误供页面显示错误态，不再上抛成未处理的 Promise
        if (current()) appsError.value = err
      } finally {
        if (current()) appsLoading.value = false
      }
    })()
    inflightApps = req
    inflightAccount = account
    void req.finally(() => {
      if (inflightApps === req) {
        inflightApps = null
        inflightAccount = null
      }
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
