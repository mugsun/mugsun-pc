import { afterEach, describe, expect, it } from 'vitest'
import { createApp, defineComponent, h, nextTick, ref, type App } from 'vue'
import { createI18n } from 'vue-i18n'
import ElementPlus from 'element-plus'
import zh from '@/locales/langs/zh.json'
import en from '@/locales/langs/en.json'
import IconSelector from '@/views/system/menu/modules/icon-selector.vue'

const flush = async () => {
  await new Promise((r) => setTimeout(r, 20))
  for (let i = 0; i < 6; i++) {
    await Promise.resolve()
    await nextTick()
  }
}

let app: App | null = null

afterEach(() => {
  app?.unmount()
  app = null
  document.body.innerHTML = ''
})

describe('IconSelector 弹窗生命周期与 Escape 键守卫', () => {
  it('展开后按 Escape 优先关闭图标选择弹层并阻止事件冒泡误关父弹窗', async () => {
    const model = ref('')
    const parentEscCalls: number[] = []
    const onParentEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') parentEscCalls.push(1)
    }
    window.addEventListener('keydown', onParentEsc)

    try {
      const host = document.createElement('div')
      document.body.appendChild(host)
      const i18n = createI18n({ legacy: false, locale: 'zh', messages: { zh, en } })
      const Wrapper = defineComponent({
        setup() {
          return () =>
            h(IconSelector, {
              modelValue: model.value,
              'onUpdate:modelValue': (v: string) => (model.value = v)
            })
        }
      })
      app = createApp(Wrapper)
      app.use(ElementPlus).use(i18n)
      app.mount(host)
      await flush()

      const triggerInput = host.querySelector('input') as HTMLInputElement
      triggerInput.click()
      await flush()

      const popper = document.body.querySelector('.icon-selector-popper') as HTMLElement | null
      expect(popper).not.toBeNull()
      expect(popper?.style.display).not.toBe('none')

      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      await flush()

      const openPopper = [...document.body.querySelectorAll('.icon-selector-popper')].find(
        (el) =>
          (el as HTMLElement).style.display !== 'none' &&
          !el.className.includes('-leave-active') &&
          !el.className.includes('-leave-to')
      )
      expect(openPopper).toBeUndefined()
      expect(parentEscCalls).toHaveLength(0)
    } finally {
      window.removeEventListener('keydown', onParentEsc)
    }
  })

  it('宿主卸载前强制关闭浮层，避免残留空悬或跳到页面左上角 (0, 0)', async () => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    const i18n = createI18n({ legacy: false, locale: 'zh', messages: { zh, en } })
    const mounted = ref(true)
    const Wrapper = defineComponent({
      setup() {
        return () => (mounted.value ? h(IconSelector, { modelValue: '' }) : null)
      }
    })
    app = createApp(Wrapper)
    app.use(ElementPlus).use(i18n)
    app.mount(host)
    await flush()

    ;(host.querySelector('input') as HTMLInputElement).click()
    await flush()
    expect(document.body.querySelector('.icon-selector-popper')?.getAttribute('aria-hidden')).toBe(
      'false'
    )

    mounted.value = false
    await flush()
    const visiblePopper = [...document.body.querySelectorAll('.icon-selector-popper')].find(
      (el) => el.getAttribute('aria-hidden') === 'false'
    )
    expect(visiblePopper).toBeUndefined()
  })
})
