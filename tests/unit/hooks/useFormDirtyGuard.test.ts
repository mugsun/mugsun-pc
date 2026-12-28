import { reactive, ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const confirmMock = vi.fn()
vi.mock('element-plus', () => ({
  ElMessageBox: {
    confirm: (...args: unknown[]) => confirmMock(...args)
  }
}))

vi.mock('vue-router', () => ({
  onBeforeRouteLeave: vi.fn()
}))

vi.mock('@/locales', () => ({
  default: {
    global: {
      te: () => false,
      t: (key: string) => key
    }
  }
}))

const { useFormDirtyGuard, hasGlobalDirtyForm, getGlobalDirtyFormCount, stableSerialize } =
  await import('@/hooks/core/useFormDirtyGuard')
const { withSetup } = await import('../helpers/withSetup')

describe('useFormDirtyGuard', () => {
  const appsToUnmount: Array<{ unmount: () => void }> = []

  beforeEach(() => {
    confirmMock.mockReset()
    confirmMock.mockResolvedValue('confirm')
    window.__MUGSUN_HAS_DIRTY_FORM__ = undefined
  })

  afterEach(() => {
    while (appsToUnmount.length) {
      appsToUnmount.pop()?.unmount()
    }
    expect(getGlobalDirtyFormCount()).toBe(0)
    expect(hasGlobalDirtyForm()).toBe(false)
  })

  it('stableSerialize 忽略键序与 undefined，正确处理 Date/RegExp/循环引用', () => {
    expect(stableSerialize({ b: 2, a: 1, c: undefined })).toBe(stableSerialize({ a: 1, b: 2 }))
    expect(stableSerialize({ d: new Date('2026-01-01T00:00:00.000Z') })).toBe(
      stableSerialize({ d: new Date('2026-01-01T00:00:00.000Z') })
    )
    expect(stableSerialize(/abc/gi)).toBe('"/abc/gi"'.replace('"/abc/gi"', '"__RegExp__:/abc/gi"'))

    const cyclic: Record<string, unknown> = { a: 1 }
    cyclic.self = cyclic
    expect(() => stableSerialize(cyclic)).not.toThrow()
    expect(stableSerialize(cyclic)).toContain('__Circular__')
  })

  it('脏态追踪与全局计数器/window 标记同步，卸载后自动归零', () => {
    const form = reactive({ name: 'alice', roleIds: [1, 2] })
    const { result, app } = withSetup(() => useFormDirtyGuard(() => form))
    appsToUnmount.push(app)

    expect(result.isDirty.value).toBe(false)
    expect(hasGlobalDirtyForm()).toBe(false)
    expect(window.__MUGSUN_HAS_DIRTY_FORM__).toBe(false)

    form.name = 'bob'
    expect(result.isDirty.value).toBe(true)
    expect(hasGlobalDirtyForm()).toBe(true)
    expect(getGlobalDirtyFormCount()).toBe(1)
    expect(window.__MUGSUN_HAS_DIRTY_FORM__).toBe(true)

    // 改回原值自动恢复干净
    form.name = 'alice'
    expect(result.isDirty.value).toBe(false)
    expect(hasGlobalDirtyForm()).toBe(false)
    expect(window.__MUGSUN_HAS_DIRTY_FORM__).toBe(false)

    // 再次变脏后直接卸载，计数器必须归零
    form.roleIds.push(3)
    expect(hasGlobalDirtyForm()).toBe(true)
    app.unmount()
    expect(hasGlobalDirtyForm()).toBe(false)
    expect(window.__MUGSUN_HAS_DIRTY_FORM__).toBe(false)
  })

  it('多个并发表单共享全局计数器，全部干净或卸载才归零', () => {
    const formA = reactive({ title: 'a' })
    const formB = reactive({ title: 'b' })
    const a = withSetup(() => useFormDirtyGuard(() => formA))
    const b = withSetup(() => useFormDirtyGuard(() => formB))
    appsToUnmount.push(a.app, b.app)

    formA.title = 'a1'
    formB.title = 'b1'
    expect(getGlobalDirtyFormCount()).toBe(2)

    a.result.markClean()
    expect(a.result.isDirty.value).toBe(false)
    expect(getGlobalDirtyFormCount()).toBe(1)
    expect(hasGlobalDirtyForm()).toBe(true)

    b.app.unmount()
    expect(getGlobalDirtyFormCount()).toBe(0)
    expect(hasGlobalDirtyForm()).toBe(false)

    a.app.unmount()
  })

  it('enabled 为 false 时不计入全局脏态且不触发确认弹窗', async () => {
    const visible = ref(false)
    const form = reactive({ name: 'init' })
    const { result, app } = withSetup(() =>
      useFormDirtyGuard(() => form, { enabled: () => visible.value })
    )
    appsToUnmount.push(app)

    form.name = 'changed'
    expect(result.isDirty.value).toBe(false)
    expect(hasGlobalDirtyForm()).toBe(false)
    expect(await result.confirmDiscard()).toBe(true)
    expect(confirmMock).not.toHaveBeenCalled()

    visible.value = true
    expect(result.isDirty.value).toBe(true)
    expect(hasGlobalDirtyForm()).toBe(true)

    visible.value = false
    expect(hasGlobalDirtyForm()).toBe(false)
    app.unmount()
  })

  it('confirmDiscard 与 beforeClose：取消保留编辑，确认执行 done 并清理脏态', async () => {
    const form = reactive({ name: 'old' })
    const { result, app } = withSetup(() => useFormDirtyGuard(() => form))
    appsToUnmount.push(app)
    const done = vi.fn()

    // 干净态直接放行
    await result.beforeClose(done)
    expect(done).toHaveBeenCalledTimes(1)
    expect(confirmMock).not.toHaveBeenCalled()

    // 脏态 + 用户取消（继续编辑）
    form.name = 'new'
    confirmMock.mockRejectedValueOnce('cancel')
    await result.beforeClose(done)
    expect(confirmMock).toHaveBeenCalledTimes(1)
    expect(done).toHaveBeenCalledTimes(1)
    expect(hasGlobalDirtyForm()).toBe(true)

    // 脏态 + 用户确认（放弃修改）
    confirmMock.mockResolvedValueOnce('confirm')
    await result.beforeClose(done)
    expect(done).toHaveBeenCalledTimes(2)
    expect(hasGlobalDirtyForm()).toBe(false)

    app.unmount()
  })

  it('脏态下自动绑定 beforeunload 监听，干净或卸载后解绑', () => {
    const addSpy = vi.spyOn(window, 'addEventListener')
    const removeSpy = vi.spyOn(window, 'removeEventListener')
    const form = reactive({ email: '' })
    const { result, app } = withSetup(() => useFormDirtyGuard(() => form))
    appsToUnmount.push(app)

    expect(addSpy).not.toHaveBeenCalledWith('beforeunload', expect.any(Function))

    form.email = 'test@mugsun.com'
    expect(addSpy).toHaveBeenCalledWith('beforeunload', expect.any(Function))

    const event = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)

    result.markClean()
    expect(removeSpy).toHaveBeenCalledWith('beforeunload', expect.any(Function))

    app.unmount()
    addSpy.mockRestore()
    removeSpy.mockRestore()
  })
})
