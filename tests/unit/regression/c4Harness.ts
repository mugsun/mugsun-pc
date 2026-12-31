import { setImmediate } from 'node:timers/promises'
import { onTestFinished, vi } from 'vitest'
import * as vue from 'vue'
import ElementPlus from 'element-plus'
import { createI18n } from 'vue-i18n'
import en from '@/locales/langs/en.json'
import { withSetup } from '../helpers/withSetup'

// 只排空当前事件循环里的 Promise 链和 Vue 更新，接口的完成顺序由测试显式控制。
export async function flush() {
  await setImmediate()
  await vue.nextTick()
}

export function setup<T>(create: () => T) {
  const { result, app } = withSetup(create)
  onTestFinished(() => app.unmount())
  return result
}

export function mount(component: vue.Component, props: Record<string, unknown> = {}) {
  // Vitest 不运行生产环境的自动导入插件。
  for (const key of [
    'ref',
    'computed',
    'reactive',
    'watch',
    'nextTick',
    'onMounted',
    'onBeforeUnmount',
    'onActivated',
    'onDeactivated',
    'onUnmounted',
    'toRaw',
    'toRefs',
    'useTemplateRef'
  ] as const)
    vi.stubGlobal(key, vue[key])
  const app = vue.createApp(() => vue.h(component, { ...props }))
  app.use(createI18n({ legacy: false, locale: 'en', messages: { en } }))
  app.use(ElementPlus)
  app.component('ArtSvgIcon', () => null)
  app.directive('perm', {})
  app.directive('ripple', {})
  const root = document.body.appendChild(document.createElement('div'))
  onTestFinished(() => {
    app.unmount()
    document.body.replaceChildren()
    vi.unstubAllGlobals()
  })
  app.mount(root)
  return root
}

export function element(selector: string) {
  const node = document.querySelector<HTMLElement>(selector)
  if (!node) throw new Error('缺少元素 ' + selector)
  return node
}
