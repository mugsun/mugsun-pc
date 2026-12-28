import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, type App } from 'vue'
import ElementPlus from 'element-plus'

vi.mock('@/locales', () => ({
  default: {
    global: {
      te: () => false,
      t: (key: string) => key
    }
  }
}))

vi.mock('@/components/core/base/art-svg-icon/index.vue', () => ({
  default: defineComponent({
    name: 'ArtSvgIcon',
    props: { icon: String },
    render() {
      return h('i', { class: 'mock-icon', 'data-icon': this.icon })
    }
  })
}))

const copyTextMock = vi.fn<(text: string) => Promise<boolean>>()
vi.mock('@/utils/clipboard', () => ({
  copyText: (text: string) => copyTextMock(text)
}))

import ArtSensitiveText, {
  maskSensitiveValue
} from '@/components/core/others/art-sensitive-text/index.vue'

let app: App | null = null
let host: HTMLDivElement | null = null

const flush = async () => {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve()
    await nextTick()
  }
}

beforeEach(() => {
  copyTextMock.mockReset()
  copyTextMock.mockResolvedValue(true)
})

afterEach(() => {
  if (app) {
    app.unmount()
    app = null
  }
  if (host) {
    host.remove()
    host = null
  }
  document.querySelectorAll('.el-message').forEach((el) => el.remove())
})

function mountComponent(props: Record<string, unknown>) {
  host = document.createElement('div')
  document.body.appendChild(host)
  app = createApp({
    render: () => h(ArtSensitiveText, props)
  })
  app.use(ElementPlus)
  app.mount(host)
  return host
}

describe('ArtSensitiveText', () => {
  it('maskSensitiveValue 正确脱敏 phone / email / idCard / secret', () => {
    expect(maskSensitiveValue('13812345678', 'phone')).toBe('138****5678')
    expect(maskSensitiveValue('zhangsan@example.com', 'email')).toBe('zh***@example.com')
    expect(maskSensitiveValue('a@b.com', 'email')).toBe('a***@b.com')
    expect(maskSensitiveValue('110101199001011234', 'idCard')).toBe('110101********1234')
    expect(maskSensitiveValue('sk-1234567890abcdef', 'secret')).toBe('sk-1****cdef')
    expect(maskSensitiveValue('short', 'secret')).toBe('****')
  })

  it('默认脱敏展示，点击原生切换按钮后显示明文并可再次隐藏', async () => {
    const root = mountComponent({
      value: '13812345678',
      type: 'phone'
    })
    await flush()

    const valueEl = root.querySelector('[data-testid="sensitive-value"]')
    const toggleBtn = root.querySelector<HTMLButtonElement>('[data-testid="sensitive-toggle"]')
    expect(valueEl?.textContent).toBe('138****5678')
    expect(toggleBtn?.tagName).toBe('BUTTON')
    expect(toggleBtn?.getAttribute('aria-pressed')).toBe('false')

    toggleBtn!.click()
    await flush()
    expect(valueEl?.textContent).toBe('13812345678')
    expect(toggleBtn?.getAttribute('aria-pressed')).toBe('true')

    toggleBtn!.click()
    await flush()
    expect(valueEl?.textContent).toBe('138****5678')
    expect(toggleBtn?.getAttribute('aria-pressed')).toBe('false')
  })

  it('支持异步 revealFetcher 并缓存结果（避免重复审计取数）与复制明文', async () => {
    const revealFetcher = vi.fn<() => Promise<string>>().mockResolvedValue('sk-live-secret-9999')
    const root = mountComponent({
      masked: 'sk-live****9999',
      type: 'secret',
      revealFetcher
    })
    await flush()

    const valueEl = root.querySelector('[data-testid="sensitive-value"]')
    const toggleBtn = root.querySelector<HTMLButtonElement>('[data-testid="sensitive-toggle"]')
    const copyBtn = root.querySelector<HTMLButtonElement>('[data-testid="art-copy-button"]')
    expect(valueEl?.textContent).toBe('sk-live****9999')

    toggleBtn!.click()
    await flush()
    expect(revealFetcher).toHaveBeenCalledTimes(1)
    expect(valueEl?.textContent).toBe('sk-live-secret-9999')

    toggleBtn!.click()
    await flush()
    toggleBtn!.click()
    await flush()
    expect(revealFetcher).toHaveBeenCalledTimes(1)

    copyBtn!.click()
    await flush()
    expect(copyTextMock).toHaveBeenCalledWith('sk-live-secret-9999')
  })

  it('空值时显示占位符且不渲染切换/复制按钮', async () => {
    const root = mountComponent({
      value: '',
      placeholder: '未绑定'
    })
    await flush()

    expect(root.querySelector('[data-testid="sensitive-value"]')?.textContent).toBe('未绑定')
    expect(root.querySelector('[data-testid="sensitive-toggle"]')).toBeNull()
    expect(root.querySelector('[data-testid="art-copy-button"]')).toBeNull()
  })
})
