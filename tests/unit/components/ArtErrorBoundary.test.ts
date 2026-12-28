import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, reactive, type App } from 'vue'
import ElementPlus from 'element-plus'

const routeState = reactive({ path: '/dashboard/console', fullPath: '/dashboard/console?tab=1' })

vi.mock('vue-router', () => ({
  useRoute: () => routeState
}))
vi.mock('@/locales', () => ({ $t: (k: string) => k }))
vi.mock('@/components/core/base/art-svg-icon/index.vue', () => ({
  default: defineComponent({
    name: 'ArtSvgIcon',
    props: { icon: String },
    render: () => h('i', { class: 'mock-icon' })
  })
}))

const copyTextMock = vi.fn<(text: string) => Promise<boolean>>()
vi.mock('@/utils/clipboard', () => ({
  copyText: (text: string) => copyTextMock(text)
}))

import ArtErrorBoundary from '@/components/core/layouts/art-page-content/ArtErrorBoundary.vue'
import { HttpError } from '@/utils/http/error'
import { registerResourceErrorHandler } from '@/utils/sys/error-handle'

let app: App | null = null
let host: HTMLDivElement | null = null

const flush = async () => {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve()
    await nextTick()
  }
}

beforeEach(() => {
  routeState.path = '/dashboard/console'
  routeState.fullPath = '/dashboard/console?tab=1'
  copyTextMock.mockReset()
  copyTextMock.mockResolvedValue(true)
  ;(window as unknown as { __GATE_ERRORS__?: unknown[] }).__GATE_ERRORS__ = []
  ;(window as unknown as { __MUGSUN_REPORT_ERROR__?: unknown }).__MUGSUN_REPORT_ERROR__ = undefined
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  if (app) {
    try {
      app.unmount()
    } catch {
      // 忽略测试中故意抛出 setup 异常的子组件卸载报错
    }
    app = null
  }
  if (host) {
    host.remove()
    host = null
  }
  document.querySelectorAll('.el-message').forEach((el) => el.remove())
})

function mountBoundary(child: ReturnType<typeof defineComponent>) {
  host = document.createElement('div')
  document.body.appendChild(host)
  app = createApp({
    render: () => h(ArtErrorBoundary, null, { default: () => h(child) })
  })
  app.use(ElementPlus)
  app.mount(host)
  return host
}

describe('ArtErrorBoundary', () => {
  it('正常子组件渲染不受影响', () => {
    const OkChild = defineComponent({
      render: () => h('div', { 'data-testid': 'ok-child' }, 'hello page')
    })
    const root = mountBoundary(OkChild)
    expect(root.querySelector('[data-testid="ok-child"]')?.textContent).toBe('hello page')
    expect(root.querySelector('[role="alert"]')).toBeNull()
  })

  it('捕获子组件渲染异常，展示降级卡片并调用 pushGateError 与 __MUGSUN_REPORT_ERROR__', async () => {
    const reportSpy = vi.fn()
    ;(window as unknown as { __MUGSUN_REPORT_ERROR__?: unknown }).__MUGSUN_REPORT_ERROR__ =
      reportSpy

    const BoomChild = defineComponent({
      render() {
        if (Math.random() >= 0) throw new Error('渲染炸裂')
        return h('div')
      }
    })
    const root = mountBoundary(BoomChild)
    await flush()

    const alert = root.querySelector('[role="alert"]')
    expect(alert).not.toBeNull()
    expect(alert?.textContent).toContain('errorBoundary.title')
    expect(alert?.textContent).toContain('渲染炸裂')
    expect(alert?.textContent).toContain('/dashboard/console?tab=1')

    const gateErrors = (
      window as unknown as { __GATE_ERRORS__?: Array<{ kind: string; detail: string }> }
    ).__GATE_ERRORS__
    expect(gateErrors?.some((e) => e.kind === 'boundary' && e.detail === '渲染炸裂')).toBe(true)
    expect(reportSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'boundary',
        path: '/dashboard/console?tab=1',
        error: expect.objectContaining({ message: '渲染炸裂' })
      })
    )
  })

  it('点击「重新加载本页」会递增 resetKey 重挂载子组件并恢复；点击「复制诊断信息」写入路径与错误', async () => {
    let shouldFail = true
    const FlakyChild = defineComponent({
      render() {
        if (shouldFail) throw new Error('瞬时异常')
        return h('div', { 'data-testid': 'recovered' }, 'back online')
      }
    })
    const root = mountBoundary(FlakyChild)
    await flush()
    expect(root.querySelector('[role="alert"]')).not.toBeNull()

    const copyBtn = root.querySelector('[data-testid="error-boundary-copy"]') as HTMLButtonElement
    copyBtn.click()
    await flush()
    expect(copyTextMock).toHaveBeenCalledTimes(1)
    const copiedText = copyTextMock.mock.calls[0][0]
    expect(copiedText).toContain('Path: /dashboard/console?tab=1')
    expect(copiedText).toContain('Error: Error: 瞬时异常')
    expect(copiedText).toContain('Time: ')

    shouldFail = false
    const reloadBtn = root.querySelector(
      '[data-testid="error-boundary-reload"]'
    ) as HTMLButtonElement
    reloadBtn.click()
    await flush()

    expect(root.querySelector('[role="alert"]')).toBeNull()
    expect(root.querySelector('[data-testid="recovered"]')?.textContent).toBe('back online')
  })

  it('路由路径变化时自动重置错误态，且忽略取消类错误', async () => {
    let shouldFail = true
    const RouteChild = defineComponent({
      render() {
        if (shouldFail) throw new Error('旧页异常')
        return h('div', { 'data-testid': 'new-page' }, 'new page ok')
      }
    })
    const root = mountBoundary(RouteChild)
    await flush()
    expect(root.querySelector('[role="alert"]')).not.toBeNull()

    shouldFail = false
    routeState.path = '/system/user'
    routeState.fullPath = '/system/user'
    await flush()
    expect(root.querySelector('[role="alert"]')).toBeNull()
    expect(root.querySelector('[data-testid="new-page"]')?.textContent).toBe('new page ok')

    app?.unmount()
    app = null
    host?.remove()
    host = null

    const CanceledChild = defineComponent({
      render() {
        if (Math.random() >= 0) throw new HttpError('请求已取消', 400, { canceled: true })
        return h('div')
      }
    })
    const canceledRoot = mountBoundary(CanceledChild)
    await flush()
    expect(canceledRoot.querySelector('[role="alert"]')).toBeNull()
  })

  it('registerResourceErrorHandler 也会写入 pushGateError', () => {
    registerResourceErrorHandler()
    const img = document.createElement('img')
    img.src = 'https://example.com/missing.png'
    document.body.appendChild(img)
    try {
      img.dispatchEvent(new Event('error'))
    } finally {
      img.remove()
    }

    const gateErrors = (
      window as unknown as { __GATE_ERRORS__?: Array<{ kind: string; detail: string }> }
    ).__GATE_ERRORS__
    expect(gateErrors?.some((e) => e.kind === 'resource' && e.detail.includes('missing.png'))).toBe(
      true
    )
  })
})
