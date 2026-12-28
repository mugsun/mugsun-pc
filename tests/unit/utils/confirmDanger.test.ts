import { nextTick } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/locales', () => ({
  default: {
    global: {
      te: () => false,
      t: (key: string) => key
    }
  }
}))

vi.mock('@/utils/clipboard', () => ({
  copyText: vi.fn().mockResolvedValue(true)
}))

const { confirmDangerAction, isDangerTextMatch } = await import('@/utils/ui/confirmDanger')

async function flushDom() {
  await nextTick()
  await Promise.resolve()
  await nextTick()
}

describe('confirmDanger', () => {
  afterEach(async () => {
    // 等待 ElDialog 关闭过渡与 fallback 清理定时器完成，避免在 Vue 卸载途中撕毁 DOM
    await new Promise((resolve) => setTimeout(resolve, 450))
    document.body.innerHTML = ''
  })

  it('isDangerTextMatch 严格区分大小写与前后空白', () => {
    expect(isDangerTextMatch('prod-redis', 'prod-redis')).toBe(true)
    expect(isDangerTextMatch('Prod-redis', 'prod-redis')).toBe(false)
    expect(isDangerTextMatch(' prod-redis ', 'prod-redis')).toBe(false)
    expect(isDangerTextMatch('', '')).toBe(false)
  })

  it('输入未完全匹配时禁用确认按钮，匹配后解锁并支持点击确认返回 true', async () => {
    const promise = confirmDangerAction({
      title: '删除密钥',
      description: '删除后不可恢复',
      expectedText: 'api-prod-key'
    })
    await flushDom()

    const confirmBtn = document.body.querySelector<HTMLButtonElement>(
      '[data-testid="danger-confirm-btn"]'
    )
    const input = document.body.querySelector<HTMLInputElement>(
      '[data-testid="danger-confirm-input"]'
    )
    expect(confirmBtn).not.toBeNull()
    expect(input).not.toBeNull()
    expect(confirmBtn!.disabled).toBe(true)

    // 禁用 autocomplete
    expect(input!.getAttribute('autocomplete')).toBe('off')

    // 输入部分匹配仍保持禁用
    input!.value = 'api-prod'
    input!.dispatchEvent(new Event('input', { bubbles: true }))
    await flushDom()
    expect(confirmBtn!.disabled).toBe(true)

    // 回车也不应提前确认
    input!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await flushDom()

    // 严格匹配后解锁并可点击确认
    input!.value = 'api-prod-key'
    input!.dispatchEvent(new Event('input', { bubbles: true }))
    await flushDom()
    expect(confirmBtn!.disabled).toBe(false)

    confirmBtn!.click()
    expect(await promise).toBe(true)
  })

  it('严格匹配后按下 Enter 可直接确认', async () => {
    const promise = confirmDangerAction({
      title: '清除缓存',
      description: '危险操作',
      expectedText: 'sys:dict'
    })
    await flushDom()

    const input = document.body.querySelector<HTMLInputElement>(
      '[data-testid="danger-confirm-input"]'
    )!
    input.value = 'sys:dict'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await flushDom()

    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(await promise).toBe(true)
  })

  it('点击取消按钮返回 false', async () => {
    const promise = confirmDangerAction({
      title: '删除数据源',
      description: '删除后不可恢复',
      expectedText: 'tenant-db'
    })
    await flushDom()

    const cancelBtn = document.body.querySelector<HTMLButtonElement>(
      '[data-testid="danger-cancel-btn"]'
    )!
    cancelBtn.click()
    expect(await promise).toBe(false)
  })
})
