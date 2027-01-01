import { describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h } from 'vue'

const hoisted = vi.hoisted(() => ({
  uploadFeedbackFile: vi.fn(),
  submitFeedback: vi.fn(),
  validateFileSignature: vi.fn(),
  callbacks: new Map<string, () => void>()
}))

vi.mock('@/api/feedback', () => ({
  uploadFeedbackFile: hoisted.uploadFeedbackFile,
  submitFeedback: hoisted.submitFeedback
}))
vi.mock('@/utils/file/validateFile', () => ({
  validateFileSignature: hoisted.validateFileSignature
}))
vi.mock('@/utils/sys', () => ({
  mittBus: {
    on: (name: string, callback: () => void) => hoisted.callbacks.set(name, callback),
    off: (name: string) => hoisted.callbacks.delete(name)
  }
}))
vi.mock('element-plus', () => ({
  ElMessage: { warning: vi.fn(), error: vi.fn() }
}))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

import FeedbackDialog from '@/components/core/layouts/art-feedback-dialog/index.vue'

const passthrough = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h('div', [slots.default?.(), slots.footer?.(), slots.tip?.()])
})
const upload = defineComponent({
  setup: (_, { slots, expose }) => {
    expose({ clearFiles: vi.fn() })
    return () => h('div', [slots.default?.(), slots.tip?.()])
  }
})
const button = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h('button', slots.default?.())
})
const input = defineComponent({
  props: ['modelValue'],
  emits: ['update:modelValue'],
  setup:
    (props, { emit }) =>
    () =>
      h('textarea', {
        value: props.modelValue,
        onInput: (event: Event) =>
          emit('update:modelValue', (event.target as HTMLTextAreaElement).value)
      })
})

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((ok) => {
    resolve = ok
  })
  return { promise, resolve }
}

function createWrapper() {
  const host = document.body.appendChild(document.createElement('div'))
  const app = createApp(FeedbackDialog)
  for (const name of ['ElDialog', 'ElForm', 'ElFormItem']) {
    app.component(name, passthrough)
  }
  app.component('ElUpload', upload)
  app.component('ElButton', button)
  app.component('ElInput', input)
  app.component('ArtSvgIcon', passthrough)
  app.config.globalProperties.$t = (key: string) => key
  const instance = app.mount(host)
  const vm = instance.$.setupState as unknown as {
    open: () => void
    handleFileChange: (file: { raw?: File }) => Promise<void>
    handleRemove: () => void
    submit: () => Promise<void>
    visible: boolean
    uploading: boolean
    submitting: boolean
    form: { content: string; attachId?: string }
  }
  vm.open()
  return { app, host, vm }
}

describe('意见反馈上传与提交代际保护', () => {
  it('移除附件后，迟到上传不能重新写回附件', async () => {
    hoisted.validateFileSignature.mockResolvedValue({ valid: true })
    const upload = deferred<{ id: string; name: string }>()
    hoisted.uploadFeedbackFile.mockReturnValue(upload.promise)
    const { app, host, vm } = createWrapper()
    const pending = vm.handleFileChange({ raw: new File(['x'], 'a.png', { type: 'image/png' }) })
    await Promise.resolve()
    expect(hoisted.uploadFeedbackFile).toHaveBeenCalledOnce()
    vm.handleRemove()
    upload.resolve({ id: 'a1', name: 'a.png' })
    await pending
    expect(vm.form.attachId).toBeUndefined()
    app.unmount()
    host.remove()
  })

  it('关闭并重新打开后，旧上传不能覆盖新草稿', async () => {
    hoisted.validateFileSignature.mockResolvedValue({ valid: true })
    const upload = deferred<{ id: string; name: string }>()
    hoisted.uploadFeedbackFile.mockReturnValue(upload.promise)
    const { app, host, vm } = createWrapper()
    const pending = vm.handleFileChange({ raw: new File(['x'], 'a.png', { type: 'image/png' }) })
    await Promise.resolve()
    vm.visible = false
    vm.open()
    upload.resolve({ id: 'old', name: 'old.png' })
    await pending
    expect(vm.form.attachId).toBeUndefined()
    app.unmount()
    host.remove()
  })

  it('上传期间阻止提交，迟到提交也不能关闭重新打开的弹窗', async () => {
    hoisted.validateFileSignature.mockResolvedValue({ valid: true })
    const upload = deferred<{ id: string; name: string }>()
    hoisted.uploadFeedbackFile.mockReturnValue(upload.promise)
    const { app, host, vm } = createWrapper()
    vm.form.content = 'hello'
    const pendingUpload = vm.handleFileChange({
      raw: new File(['x'], 'a.png', { type: 'image/png' })
    })
    await vm.submit()
    expect(hoisted.submitFeedback).not.toHaveBeenCalled()
    upload.resolve({ id: 'a1', name: 'a.png' })
    await pendingUpload

    const pendingSubmit = deferred<void>()
    hoisted.submitFeedback.mockReturnValueOnce(pendingSubmit.promise)
    const submit = vm.submit()
    vm.handleRemove()
    expect(vm.form.attachId).toBe('a1')
    vm.visible = false
    vm.open()
    pendingSubmit.resolve()
    await submit
    expect(vm.visible).toBe(true)
    expect(vm.submitting).toBe(false)
    app.unmount()
    host.remove()
  })

  it('签名读取失败后解除上传锁，提交失败后草稿仍可重试', async () => {
    const { app, host, vm } = createWrapper()
    try {
      hoisted.validateFileSignature.mockRejectedValueOnce(new Error('unreadable'))
      await vm.handleFileChange({ raw: new File(['x'], 'a.png', { type: 'image/png' }) })
      expect(vm.uploading).toBe(false)
      expect(vm.form.attachId).toBeUndefined()
      vm.form.content = 'v1'
      hoisted.submitFeedback.mockRejectedValueOnce(new Error('offline'))
      await vm.submit()
      expect(vm.visible).toBe(true)
      expect(vm.form.content).toBe('v1')
      expect(vm.submitting).toBe(false)
      hoisted.submitFeedback.mockResolvedValueOnce(undefined)
      await vm.submit()
      expect(vm.visible).toBe(false)
    } finally {
      app.unmount()
      host.remove()
    }
  })
})
