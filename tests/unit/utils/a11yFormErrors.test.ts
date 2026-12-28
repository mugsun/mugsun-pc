import { afterEach, describe, expect, it, vi } from 'vitest'
import { applyElementPlusA11yDefaults, installElementPlusA11yObserver } from '@/utils/sys/a11y'

async function flushObserverFrame(): Promise<void> {
  await Promise.resolve()
  await new Promise<void>((resolve) => {
    window.requestAnimationFrame(() => resolve())
  })
}

describe('Element Plus 表单校验错误 ARIA 自动关联', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('为 .el-form-item.is-error 补齐 aria-invalid 与稳定 aria-describedby，并保留已有说明引用', () => {
    document.body.innerHTML = `
      <div class="el-form-item is-error" id="item-username">
        <div class="el-form-item__content">
          <span id="username-help">支持字母与数字</span>
          <input id="username" type="text" aria-describedby="username-help" />
          <div class="el-form-item__error">请输入用户名</div>
        </div>
      </div>
    `

    applyElementPlusA11yDefaults(document)
    const input = document.getElementById('username') as HTMLInputElement
    const errorEl = document.querySelector('.el-form-item__error') as HTMLElement

    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(errorEl.id).toBe('username-error')
    expect(input.getAttribute('aria-describedby')).toBe('username-help username-error')

    // 重复执行必须保持幂等，不生成新 ID 也不重复追加 token
    applyElementPlusA11yDefaults(document)
    expect(errorEl.id).toBe('username-error')
    expect(input.getAttribute('aria-describedby')).toBe('username-help username-error')
  })

  it('错误消失时移除 aria-invalid 与自动关联的错误 ID，同时保留无关说明 ID', () => {
    document.body.innerHTML = `
      <div class="el-form-item is-error" id="item-email">
        <div class="el-form-item__content">
          <span id="email-hint">用于找回密码</span>
          <input id="email" type="email" aria-describedby="email-hint" />
          <div class="el-form-item__error">邮箱格式不正确</div>
        </div>
      </div>
    `

    applyElementPlusA11yDefaults(document)
    const item = document.getElementById('item-email') as HTMLElement
    const input = document.getElementById('email') as HTMLInputElement
    const errorEl = item.querySelector('.el-form-item__error') as HTMLElement

    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(input.getAttribute('aria-describedby')).toBe('email-hint email-error')

    item.classList.remove('is-error')
    errorEl.remove()
    applyElementPlusA11yDefaults(document)

    expect(input.hasAttribute('aria-invalid')).toBe(false)
    expect(input.getAttribute('aria-describedby')).toBe('email-hint')
  })

  it('错误节点已有 id 时直接复用，无 input id 时生成唯一稳定 id', () => {
    document.body.innerHTML = `
      <div class="el-form-item is-error">
        <div class="el-form-item__content">
          <input id="custom-field" type="text" />
          <div class="el-form-item__error" id="custom-err-id">自定义错误</div>
        </div>
      </div>
      <div class="el-form-item is-error">
        <div class="el-form-item__content">
          <input class="no-id-input" type="text" />
          <div class="el-form-item__error">无 ID 字段错误</div>
        </div>
      </div>
    `

    applyElementPlusA11yDefaults(document)

    const customInput = document.getElementById('custom-field') as HTMLInputElement
    expect(customInput.getAttribute('aria-describedby')).toBe('custom-err-id')

    const noIdInput = document.querySelector('.no-id-input') as HTMLInputElement
    const autoErrorId = noIdInput.getAttribute('aria-describedby') || ''
    expect(autoErrorId).toMatch(/^art-form-error-\d+$/)
    expect(document.getElementById(autoErrorId)?.textContent).toBe('无 ID 字段错误')

    // 再次调用 ID 保持不变
    applyElementPlusA11yDefaults(document)
    expect(noIdInput.getAttribute('aria-describedby')).toBe(autoErrorId)
  })

  it('嵌套 .el-form-item 彼此隔离，且不误清业务显式设置的 aria-invalid', () => {
    document.body.innerHTML = `
      <div class="el-form-item" id="outer-item">
        <div class="el-form-item__content">
          <input id="outer-input" type="text" aria-invalid="true" />
          <div class="el-form-item is-error" id="inner-item">
            <div class="el-form-item__content">
              <input id="inner-input" type="text" />
              <div class="el-form-item__error">子项必填</div>
            </div>
          </div>
        </div>
      </div>
    `

    applyElementPlusA11yDefaults(document)

    const outerInput = document.getElementById('outer-input') as HTMLInputElement
    const innerInput = document.getElementById('inner-input') as HTMLInputElement

    expect(outerInput.getAttribute('aria-invalid')).toBe('true')
    expect(outerInput.hasAttribute('aria-describedby')).toBe(false)
    expect(innerInput.getAttribute('aria-invalid')).toBe('true')
    expect(innerInput.getAttribute('aria-describedby')).toBe('inner-input-error')
  })

  it('仅移除 .el-form-item__error 节点但仍为 is-error 时清理失效 aria-describedby', () => {
    document.body.innerHTML = `
      <div class="el-form-item is-error" id="item-range">
        <div class="el-form-item__content">
          <input id="range-start" type="text" />
          <input id="range-end" type="text" />
          <div class="el-form-item__error">区间非法</div>
        </div>
      </div>
    `

    applyElementPlusA11yDefaults(document)
    const startInput = document.getElementById('range-start') as HTMLInputElement
    const endInput = document.getElementById('range-end') as HTMLInputElement

    expect(startInput.getAttribute('aria-invalid')).toBe('true')
    expect(endInput.getAttribute('aria-invalid')).toBe('true')
    expect(startInput.getAttribute('aria-describedby')).toBe('range-start-error')
    expect(endInput.getAttribute('aria-describedby')).toBe('range-start-error')

    document.querySelector('.el-form-item__error')?.remove()
    applyElementPlusA11yDefaults(document)

    expect(startInput.hasAttribute('aria-describedby')).toBe(false)
    expect(endInput.hasAttribute('aria-describedby')).toBe(false)
  })

  it('MutationObserver 监听 is-error 类切换与错误节点动态增删', async () => {
    document.body.innerHTML = `
      <div class="el-form-item" id="live-item">
        <div class="el-form-item__content">
          <input id="live-input" type="text" />
        </div>
      </div>
    `
    installElementPlusA11yObserver()

    const item = document.getElementById('live-item') as HTMLElement
    const content = item.querySelector('.el-form-item__content') as HTMLElement
    const input = document.getElementById('live-input') as HTMLInputElement

    expect(input.hasAttribute('aria-invalid')).toBe(false)

    // 动态触发校验失败
    item.classList.add('is-error')
    const errorEl = document.createElement('div')
    errorEl.className = 'el-form-item__error'
    errorEl.textContent = '不能为空'
    content.appendChild(errorEl)
    await flushObserverFrame()

    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(errorEl.id).toBe('live-input-error')
    expect(input.getAttribute('aria-describedby')).toBe('live-input-error')

    // 动态清除校验失败
    item.classList.remove('is-error')
    errorEl.remove()
    await flushObserverFrame()

    expect(input.hasAttribute('aria-invalid')).toBe(false)
    expect(input.hasAttribute('aria-describedby')).toBe(false)
  })
})
