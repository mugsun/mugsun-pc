/**
 * 全局错误处理模块
 *
 * 提供统一的错误捕获和处理机制
 *
 * ## 主要功能
 *
 * - Vue 运行时错误捕获（组件错误、生命周期错误等）
 * - 全局脚本错误捕获（语法错误、运行时错误等）
 * - Promise 未捕获错误处理（unhandledrejection）
 * - 静态资源加载错误监控（图片、脚本、样式等）
 * - 错误日志记录和上报
 * - 统一的错误处理入口
 *
 * ## 使用场景
 * - 应用启动时安装全局错误处理器
 * - 捕获和记录所有类型的错误
 * - 错误上报到监控平台
 * - 提升应用稳定性和可维护性
 * - 问题排查和调试
 *
 * ## 错误类型
 *
 * - VueError: Vue 组件相关错误
 * - ScriptError: JavaScript 脚本错误
 * - PromiseError: Promise 未捕获的 rejection
 * - ResourceError: 静态资源加载失败
 *
 * @module utils/sys/error-handle
 */
import type { App } from 'vue'
import { HttpError } from '@/utils/http/error'

/**
 * 主动取消的请求（路由切换 cancelPendingRequests、重复提交去重、useTable 中断）不是异常：
 * 调用方没 catch 时会冒成「请求已取消」的未捕获错误（如表单设计器切页时），这里静默吞掉。
 */
export function isCanceledError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false
  const e = err as {
    canceled?: unknown
    name?: unknown
    code?: unknown
    message?: unknown
    __CANCEL__?: unknown
  }
  if (err instanceof HttpError && err.canceled) return true
  if (e.__CANCEL__ === true || e.name === 'CanceledError' || e.code === 'ERR_CANCELED') return true
  return err instanceof Error && err.message === '请求已取消'
}

const IGNORABLE_SCRIPT_ERRORS = [
  'ResizeObserver loop completed with undelivered notifications.',
  'ResizeObserver loop limit exceeded'
]

function normalizeErrorMessage(message: Event | string): string {
  if (typeof message === 'string') {
    return message
  }

  if ('message' in message && typeof message.message === 'string') {
    return message.message
  }

  return ''
}

function isIgnorableScriptError(message: Event | string, source?: string): boolean {
  const normalizedMessage = normalizeErrorMessage(message)

  if (!normalizedMessage) {
    return false
  }

  if (IGNORABLE_SCRIPT_ERRORS.some((item) => normalizedMessage.includes(item))) {
    // 浏览器/扩展在布局抖动时常见的 ResizeObserver 噪声，不作为真实异常处理
    return true
  }

  // 浏览器扩展注入脚本偶发的跨域 Script error 也没有排查价值
  if (normalizedMessage === 'Script error.' && source === '') {
    return true
  }

  return false
}

/** 门禁错误探针窗口缓存（仅在 --mode gate 或测试时供门禁引擎读取，避免 drop_console 致盲） */
export function pushGateError(kind: string, detail: unknown) {
  if (typeof window === 'undefined') return
  const win = window as unknown as {
    __GATE_ERRORS__?: Array<{ kind: string; detail: string; ts: number }>
  }
  if (!Array.isArray(win.__GATE_ERRORS__)) {
    win.__GATE_ERRORS__ = []
  }
  if (win.__GATE_ERRORS__.length >= 100) {
    win.__GATE_ERRORS__.shift()
  }
  win.__GATE_ERRORS__.push({
    kind,
    detail: detail instanceof Error ? detail.message : String(detail),
    ts: Date.now()
  })
}

const PRELOAD_RELOAD_KEY = 'mugsun:vite-preload-reloaded'

/**
 * 发版后动态分包 404 自愈：捕获 Vite `vite:preloadError`，使用 sessionStorage 循环锁
 * 仅自动刷新 1 次拉取最新 index.html 映射，避免旧标签页点菜单永久卡死在坏路由。
 */
export function registerVitePreloadErrorHandler() {
  if (typeof window === 'undefined') return
  window.addEventListener('vite:preloadError', (event: Event) => {
    event.preventDefault()
    try {
      const last = Number(sessionStorage.getItem(PRELOAD_RELOAD_KEY) || '0')
      if (!last || Date.now() - last > 30_000) {
        sessionStorage.setItem(PRELOAD_RELOAD_KEY, String(Date.now()))
        window.location.reload()
        return
      }
    } catch {
      // sessionStorage 不可用时不无限刷新
    }
    pushGateError('preload', 'vite:preloadError after reload guard')
    console.error('[PreloadError] 动态资源加载失败，请手动刷新页面')
  })
}

/**
 * Vue 运行时错误处理
 */
export function vueErrorHandler(
  err: unknown,
  instance: import('vue').ComponentPublicInstance | null,
  info: string
) {
  if (isCanceledError(err)) return
  pushGateError('vue', err)
  console.error('[VueError]', err, info, instance)
  // 这里可以上报到服务端，比如：
  // reportError({ type: 'vue', err, info })
}

/**
 * 全局脚本错误处理
 */
export function scriptErrorHandler(
  message: Event | string,
  source?: string,
  lineno?: number,
  colno?: number,
  error?: Error
): boolean {
  if (isIgnorableScriptError(message, source)) {
    return true
  }

  pushGateError('script', error || message)
  console.error('[ScriptError]', { message, source, lineno, colno, error })
  // reportError({ type: 'script', message, source, lineno, colno, error })
  return true // 阻止默认控制台报错，可根据需求改
}

/**
 * Promise 未捕获错误处理
 */
export function registerPromiseErrorHandler() {
  window.addEventListener('unhandledrejection', (event) => {
    if (isCanceledError(event.reason)) {
      event.preventDefault()
      return
    }
    pushGateError('promise', event.reason)
    console.error('[PromiseError]', event.reason)
    // reportError({ type: 'promise', reason: event.reason })
  })
}

/**
 * 资源加载错误处理 (img, script, css...)
 */
export function registerResourceErrorHandler() {
  window.addEventListener(
    'error',
    (event: Event) => {
      const target = event.target as HTMLElement
      if (
        target &&
        (target.tagName === 'IMG' || target.tagName === 'SCRIPT' || target.tagName === 'LINK')
      ) {
        const src =
          (target as HTMLImageElement).src ||
          (target as HTMLScriptElement).src ||
          (target as HTMLLinkElement).href
        pushGateError('resource', `${target.tagName}: ${src || 'unknown'}`)
        console.error('[ResourceError]', {
          tagName: target.tagName,
          src
        })
        // reportError({ type: 'resource', target })
      }
    },
    true // 捕获阶段才能监听到资源错误
  )
}

/**
 * 安装统一错误处理
 */
export function setupErrorHandle(app: App) {
  app.config.errorHandler = vueErrorHandler
  window.onerror = scriptErrorHandler
  registerPromiseErrorHandler()
  registerResourceErrorHandler()
  registerVitePreloadErrorHandler()
}
