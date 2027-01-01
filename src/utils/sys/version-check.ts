/**
 * 前端发版无痛检测工具
 *
 * 定期及页面重新可见（visibilitychange，带节流）时拉取 `${base}version.json`，
 * 与首次基线 hash / buildTime 对比；发现新版本后弹出持久化通知，提醒用户
 * 先保存未提交表单再点击刷新。
 *
 * @module utils/sys/version-check
 */

import { h } from 'vue'
import { ElButton, ElNotification } from 'element-plus'
import i18n from '@/locales'

export interface VersionInfo {
  hash?: string
  version?: string
  buildTime?: string | number
}

export interface VersionCheckResult {
  status: 'baseline' | 'unchanged' | 'updated' | 'error'
  baseline: string | null
  current: string | null
  dirtyForm?: boolean
}

export interface VersionCheckOptions {
  /** 应用基础路径，默认读取 import.meta.env.BASE_URL */
  baseUrl?: string
  /** 轮询间隔（毫秒），默认 10 分钟 */
  intervalMs?: number
  /** visibilitychange 最小探测间隔（毫秒），默认 60 秒 */
  visibilityThrottleMs?: number
  /** 自定义 fetch（便于单测注入） */
  fetchFn?: typeof fetch
  /** 判断当前是否存在未保存表单的回调（缺省读取 window.__MUGSUN_HAS_DIRTY_FORM__） */
  hasDirtyForm?: () => boolean
  /** 自定义新版本通知回调（缺省使用持久化 ElNotification） */
  onUpdate?: (info: { baseline: string; current: string; dirtyForm: boolean }) => void
  /** 点击刷新时的回调（缺省执行 window.location.reload()） */
  onReload?: () => void
  /** 时间戳提供函数（便于单测控制节流） */
  now?: () => number
  /** 是否在启动时立即探测一次基线，默认 true */
  immediate?: boolean
}

interface WindowWithDirtyForm extends Window {
  __MUGSUN_HAS_DIRTY_FORM__?: boolean
}

const DEFAULT_INTERVAL_MS = 10 * 60 * 1000
const DEFAULT_VISIBILITY_THROTTLE_MS = 60 * 1000
const CHECK_TIMEOUT_MS = 8_000

/** 翻译辅助：词条未合并到语言包时回退到默认文案，避免单测或运行期显示裸 key */
function translate(key: string, fallback: string): string {
  try {
    const globalI18n = i18n?.global as
      { te?: (k: string) => boolean; t?: (k: string) => string } | undefined
    if (globalI18n?.te?.(key) && globalI18n.t) {
      return globalI18n.t(key)
    }
  } catch {
    /* i18n 未就绪时使用回退文案 */
  }
  return fallback
}

/** 计算版本指纹：优先 hash，其次 buildTime，最后 version */
export function computeVersionFingerprint(info: VersionInfo | null | undefined): string | null {
  if (!info || typeof info !== 'object') return null
  if (typeof info.hash === 'string' && info.hash.trim()) return info.hash.trim()
  if (info.buildTime !== undefined && info.buildTime !== null && String(info.buildTime).trim()) {
    return String(info.buildTime).trim()
  }
  if (typeof info.version === 'string' && info.version.trim()) return info.version.trim()
  return null
}

/** 规范化 version.json 请求地址并附带防缓存时间戳 */
export function buildVersionUrl(baseUrl: string, timestamp: number): string {
  const normalizedBase = baseUrl ? (baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`) : '/'
  return `${normalizedBase}version.json?t=${timestamp}`
}

function readDirtyFormFlag(hasDirtyForm?: () => boolean): boolean {
  if (typeof hasDirtyForm === 'function') {
    return Boolean(hasDirtyForm())
  }
  if (typeof window === 'undefined') return false
  return Boolean((window as WindowWithDirtyForm).__MUGSUN_HAS_DIRTY_FORM__)
}

function showDefaultUpdateNotification(dirtyForm: boolean, onReload: () => void): void {
  const title = translate('common.versionCheck.title', '发现新版本')
  const description = dirtyForm
    ? translate(
        'common.versionCheck.dirtyMessage',
        '检测到未保存的表单，请先保存当前工作后再点击刷新以加载新版本。'
      )
    : translate('common.versionCheck.message', '发现新版本，保存当前工作后点击刷新。')
  const refreshLabel = translate('common.versionCheck.refresh', '立即刷新')

  let handle: { close: () => void } | null = null
  handle = ElNotification({
    title,
    type: dirtyForm ? 'warning' : 'info',
    duration: 0,
    position: 'bottom-right',
    message: h('div', { class: 'flex flex-col gap-2' }, [
      h('p', { class: 'm-0 text-[13px] leading-5' }, description),
      h('div', { class: 'flex justify-end' }, [
        h(
          ElButton,
          {
            type: 'primary',
            size: 'small',
            onClick: () => {
              handle?.close()
              onReload()
            }
          },
          () => refreshLabel
        )
      ])
    ])
  })
}

interface VersionCheckerState {
  timer: ReturnType<typeof setInterval> | null
  visibilityListener: (() => void) | null
  baseline: string | null
  notifiedVersion: string | null
  lastCheckAt: number
  inFlight: { controller: AbortController; timeout: ReturnType<typeof setTimeout> } | null
}

let currentGeneration = 0
const state: VersionCheckerState = {
  timer: null,
  visibilityListener: null,
  baseline: null,
  notifiedVersion: null,
  lastCheckAt: 0,
  inFlight: null
}

/**
 * 执行一次版本探测
 */
export async function checkAppVersion(
  options: Pick<
    VersionCheckOptions,
    'baseUrl' | 'fetchFn' | 'hasDirtyForm' | 'onUpdate' | 'onReload' | 'now'
  > = {}
): Promise<VersionCheckResult> {
  if (state.inFlight) {
    return { status: 'unchanged', baseline: state.baseline, current: state.baseline }
  }
  const fetchImpl = options.fetchFn ?? (typeof fetch === 'function' ? fetch : undefined)
  if (!fetchImpl) {
    return { status: 'error', baseline: state.baseline, current: null }
  }

  const baseUrl = options.baseUrl ?? import.meta.env?.BASE_URL ?? '/'
  const nowFn = options.now ?? (() => Date.now())
  const timestamp = nowFn()
  state.lastCheckAt = timestamp
  const generation = currentGeneration
  const controller = new AbortController()
  const { signal } = controller
  const timeout = setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS)
  state.inFlight = { controller, timeout }
  const ownsRequest = () =>
    generation === currentGeneration && state.inFlight?.controller === controller
  // 注入的 fetch 或响应体读取即使忽略 signal，也不能一直占用轮询锁。
  let onAbort!: () => void
  const aborted = new Promise<never>((_, reject) => {
    onAbort = () => reject(signal.reason)
    signal.addEventListener('abort', onAbort, { once: true })
  })

  try {
    const response = await Promise.race([
      fetchImpl(buildVersionUrl(baseUrl, timestamp), { cache: 'no-store', signal }),
      aborted
    ])
    if (!ownsRequest() || signal.aborted || !response.ok) {
      return { status: 'error', baseline: state.baseline, current: null }
    }
    const data = (await Promise.race([response.json(), aborted])) as VersionInfo
    if (!ownsRequest() || signal.aborted) {
      return { status: 'error', baseline: state.baseline, current: null }
    }
    const current = computeVersionFingerprint(data)
    if (!current) {
      return { status: 'error', baseline: state.baseline, current: null }
    }
    if (!state.baseline) {
      state.baseline = current
      return { status: 'baseline', baseline: state.baseline, current }
    }
    if (current === state.baseline) {
      return { status: 'unchanged', baseline: state.baseline, current }
    }

    const dirtyForm = readDirtyFormFlag(options.hasDirtyForm)
    if (!ownsRequest()) return { status: 'error', baseline: state.baseline, current: null }
    if (state.notifiedVersion !== current) {
      state.notifiedVersion = current
      if (options.onUpdate) {
        options.onUpdate({ baseline: state.baseline, current, dirtyForm })
      } else {
        const reload =
          options.onReload ??
          (() => {
            if (typeof window !== 'undefined') window.location.reload()
          })
        showDefaultUpdateNotification(dirtyForm, reload)
      }
    }
    return { status: 'updated', baseline: state.baseline, current, dirtyForm }
  } catch {
    return { status: 'error', baseline: state.baseline, current: null }
  } finally {
    signal.removeEventListener('abort', onAbort)
    clearTimeout(timeout)
    if (ownsRequest()) state.inFlight = null
  }
}

/**
 * 停止版本检测并释放定时器与事件监听（同时重置基线状态）
 */
export function stopVersionCheck(): void {
  currentGeneration++
  const active = state.inFlight
  state.inFlight = null
  if (state.timer !== null) {
    clearInterval(state.timer)
    state.timer = null
  }
  if (state.visibilityListener && typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', state.visibilityListener)
    state.visibilityListener = null
  }
  state.baseline = null
  state.notifiedVersion = null
  state.lastCheckAt = 0
  if (active) {
    clearTimeout(active.timeout)
    active.controller.abort()
  }
}

/**
 * 启动版本检测（幂等：重复调用会先清理旧定时器与监听）
 */
export function startVersionCheck(options: VersionCheckOptions = {}): () => void {
  stopVersionCheck()
  const generation = currentGeneration

  const intervalMs = options.intervalMs ?? DEFAULT_INTERVAL_MS
  const visibilityThrottleMs = options.visibilityThrottleMs ?? DEFAULT_VISIBILITY_THROTTLE_MS
  const nowFn = options.now ?? (() => Date.now())

  state.timer = setInterval(() => {
    if (generation === currentGeneration) void checkAppVersion(options)
  }, intervalMs)

  if (typeof document !== 'undefined') {
    const onVisibilityChange = (): void => {
      if (generation !== currentGeneration || document.visibilityState !== 'visible') return
      const now = nowFn()
      if (now < state.lastCheckAt) state.lastCheckAt = 0
      if (state.lastCheckAt > 0 && now - state.lastCheckAt < visibilityThrottleMs) return
      void checkAppVersion(options)
    }
    state.visibilityListener = onVisibilityChange
    document.addEventListener('visibilitychange', onVisibilityChange)
  }

  if (options.immediate !== false) void checkAppVersion(options)
  return () => {
    if (generation === currentGeneration) stopVersionCheck()
  }
}
