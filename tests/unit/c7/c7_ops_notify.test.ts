import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, effectScope, h, KeepAlive, nextTick, ref } from 'vue'
import { parse } from 'vue/compiler-sfc'
import Notice from '@/views/system/notice/index.vue'
import MailDialog from '@/views/system/mail-template/modules/mail-template-dialog.vue'
import { useApiKeyClock } from '@/views/system/api-key/useApiKeyClock'
import { useJobEditor } from '@/views/system/job/useJobEditor'
import { canSelect, hasMailId, mailForm, mailRows } from '@/views/system/mail-template/mailTemplate'
import { logListOptions } from '@/views/system/log/shared/useLogPage'
import { getGlobalDirtyFormCount } from '@/hooks/core/useFormDirtyGuard'

const api = vi.hoisted(() => ({
  confirm: vi.fn(),
  remove: vi.fn(),
  preview: vi.fn(),
  save: vi.fn()
}))

vi.mock('element-plus', () => ({
  ElMessageBox: { confirm: api.confirm },
  ElMessage: { success: vi.fn() }
}))
vi.mock('@/utils/permission', () => ({ hasPerm: () => false }))
vi.mock('@/hooks/core/useCrud', () => ({
  useCrud: () => ({ searchParams: {}, refreshRemove: vi.fn() })
}))
vi.mock('@/views/system/notice/modules/notice-dialog.vue', () => ({ default: () => null }))
vi.mock('@/views/system/notice/modules/read-record-dialog.vue', () => ({ default: () => null }))
vi.mock('@/components/core/forms/art-search-bar/index.vue', () => ({ default: () => null }))
vi.mock('@/components/core/base/art-dict-tag/index.vue', () => ({ default: () => null }))
vi.mock('@/components/core/base/art-svg-icon/index.vue', () => ({ default: () => null }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/locales', () => ({ default: { global: { te: () => false } } }))
vi.mock('@/views/system/shared/TemplateVarPreview.vue', () => ({ default: () => null }))
vi.mock('@/api/system-manage', () => ({
  fetchRemoveNotice: api.remove,
  fetchJobCronPreview: api.preview,
  fetchSaveJob: api.save
}))

afterEach(() => {
  vi.useRealTimers()
  vi.resetAllMocks()
})

it.each([true, false])('公告批删固定原选择，页面卸载后取消写入，卸载 = %s', async (disposed) => {
  const confirmation = Promise.withResolvers<void>()
  api.confirm.mockReturnValueOnce(confirmation.promise)
  const app = createApp({ ...Notice, render: () => null })
  const instance = app.mount(document.createElement('div'))
  try {
    const { setupState: vm } = instance.$ as unknown as {
      setupState: { selectedRows: { id: string }[]; deleteSelected(): void }
    }
    vm.selectedRows = [{ id: 'r1' }]
    vm.deleteSelected()
    expect(api.confirm).toHaveBeenCalledOnce()
    expect(api.remove).not.toHaveBeenCalled()
    vm.selectedRows = [{ id: 'r2' }]
    if (disposed) app.unmount()
    confirmation.resolve()
    await nextTick()
    if (disposed) expect(api.remove).not.toHaveBeenCalled()
    else expect(api.remove).toHaveBeenCalledExactlyOnceWith(['r1'])
  } finally {
    if (!disposed) app.unmount()
  }
})

describe('API key expiry clock', () => {
  it('starts outside KeepAlive, releases on direct unmount and cannot restart afterwards', async () => {
    vi.useFakeTimers()
    const baseline = vi.getTimerCount()
    const app = createApp({
      setup() {
        const clock = useApiKeyClock()
        return () => h('span', clock.value)
      }
    })
    app.mount(document.createElement('div'))
    try {
      expect(vi.getTimerCount()).toBe(baseline + 1)
    } finally {
      app.unmount()
    }
    await nextTick()
    vi.advanceTimersByTime(60_000)
    expect(vi.getTimerCount()).toBe(baseline)
  })

  it('does not resume when an inactive cached page is evicted', async () => {
    vi.useFakeTimers()
    const baseline = vi.getTimerCount()
    const visible = ref(true)
    const page = defineComponent({
      setup() {
        useApiKeyClock()
        return () => h('div')
      }
    })
    const app = createApp({
      render: () => h(KeepAlive, null, { default: () => (visible.value ? h(page) : null) })
    })
    app.mount(document.createElement('div'))
    visible.value = false
    await nextTick()
    visible.value = true
    app.unmount()
    await nextTick()
    expect(vi.getTimerCount()).toBe(baseline)
  })

  it('stops while cached, catches up immediately and never duplicates timers', async () => {
    vi.useFakeTimers()
    const visible = ref(true)
    const page = defineComponent({
      setup() {
        const clock = useApiKeyClock()
        return () => h('span', clock.value)
      }
    })
    const app = createApp({
      render: () => h(KeepAlive, null, { default: () => (visible.value ? h(page) : null) })
    })
    const host = document.createElement('div')
    const baseline = vi.getTimerCount()
    app.mount(host)
    try {
      for (let i = 0; i < 2; i++) {
        expect(vi.getTimerCount()).toBe(baseline + 1)
        vi.advanceTimersByTime(30_000)
        await nextTick()
        expect(host.textContent).toBe(String(Date.now()))
        visible.value = false
        await nextTick()
        expect(vi.getTimerCount()).toBe(baseline)
        vi.advanceTimersByTime(45_000)
        visible.value = true
        await nextTick()
        expect(host.textContent).toBe(String(Date.now()))
      }
    } finally {
      app.unmount()
    }
    expect(vi.getTimerCount()).toBe(baseline)
  })
})

describe('mail template API boundary', () => {
  it('filters malformed page entries before the table or batch selection sees them', () => {
    for (const rows of [null, undefined, [], [null, undefined, {}, { id: ' ' }]]) {
      expect(mailRows(rows)).toEqual([])
    }
    const rows = [{ id: 'r1' }, null, { id: 0, status: 0 }, {}]
    expect(mailRows(rows)).toEqual([{ id: 'r1' }, { id: 0, status: 0 }])
    expect(rows).toHaveLength(4)
  })

  it('ignores validation from a replaced form and submits the current row only', async () => {
    const row = ref({ id: 'r1', code: 'v1' })
    const submit = vi.fn()
    let finish!: (valid: boolean) => void
    const validate = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<boolean>((resolve) => {
            finish = resolve
          })
      )
      .mockResolvedValue(true)
    const app = createApp({
      render: () =>
        h(MailDialog, {
          type: 'edit',
          visible: true,
          templateData: row.value,
          onSubmit: submit
        })
    })
    app.config.globalProperties.$t = (key: string) => key
    app.component(
      'ElDialog',
      defineComponent({
        setup:
          (_, { slots }) =>
          () =>
            h('div', [slots.default?.(), slots.footer?.()])
      })
    )
    app.component(
      'ElForm',
      defineComponent({
        setup(_, { expose }) {
          expose({ validate, clearValidate: vi.fn() })
          return () => h('form')
        }
      })
    )
    app.component('ElButton', defineComponent({ render: () => h('button') }))
    for (const name of ['ElFormItem', 'ElInput', 'ElRadioGroup', 'ElRadio', 'ElSwitch']) {
      app.component(name, () => null)
    }
    const host = document.createElement('div')
    app.mount(host)
    try {
      const button = host.querySelector<HTMLButtonElement>('[data-gate-action="edit"]')!
      button.click()
      expect(validate).toHaveBeenCalledOnce()
      row.value = { id: 'r2', code: 'v2' }
      await nextTick()
      finish(true)
      await Promise.resolve()
      await nextTick()
      expect(submit).not.toHaveBeenCalled()
      button.click()
      await Promise.resolve()
      await nextTick()
      expect(submit).toHaveBeenCalledExactlyOnceWith(mailForm(row.value))
    } finally {
      app.unmount()
    }
  })

  it('resets a missing row without losing zero-valued fields on edits', () => {
    expect(mailForm(null)).toEqual({
      id: undefined,
      code: '',
      name: '',
      subject: '',
      content: '',
      status: 1
    })
    const row = { id: 0, status: 0, code: 'v1' }
    const form = mailForm(row)
    expect(form).toMatchObject(row)
    form.code = 'v2'
    expect(row.code).toBe('v1')
  })

  it('rejects incomplete identifiers and preserves valid numeric and string ids', () => {
    expect(canSelect(null)).toBe(false)
    expect(canSelect(undefined)).toBe(false)
    for (const id of ['', '  ', NaN, Infinity]) expect(hasMailId({ id })).toBe(false)
    const rows = [{ id: 0 }, {}, { id: 'r1' }]
    expect(rows.filter(canSelect).map((row) => row.id)).toEqual([0, 'r1'])
  })
})

describe('job editor lifecycle', () => {
  it('ignores a late discard on the same target and keeps the first input dirty', async () => {
    const baseline = getGlobalDirtyFormCount()
    const { editor, scope } = setupEditor()
    try {
      const target = { generation: 1 }
      editor.openEditor(target)
      editor.form.jobName = 'v1'
      let accept!: () => void
      api.confirm.mockReturnValueOnce(
        new Promise<void>((resolve) => {
          accept = resolve
        })
      )
      const done = vi.fn()
      const closing = editor.beforeClose(done)
      editor.closeEditor()
      editor.openEditor(target)
      editor.form.jobName = 'v2'
      accept()
      await closing
      await nextTick()
      expect(done).not.toHaveBeenCalled()
      expect(editor.dialogVisible.value).toBe(true)
      expect(editor.form.jobName).toBe('v2')
      expect(getGlobalDirtyFormCount()).toBe(baseline + 1)
    } finally {
      scope.stop()
    }
  })

  it('rejects stale edit targets before they can overwrite the add form', async () => {
    const baseline = getGlobalDirtyFormCount()
    const scope = effectScope()
    try {
      const editor = scope.run(() => useJobEditor((target) => target.generation === 2, vi.fn()))!
      editor.openEditor({ generation: 2 })
      editor.form.jobName = 'v2'
      await nextTick()
      editor.openEditor({ generation: 1, row: { id: 'r1', jobName: 'v1', status: 1 } })
      expect(editor.form.jobName).toBe('v2')
      expect(getGlobalDirtyFormCount()).toBe(baseline + 1)
    } finally {
      scope.stop()
    }
  })

  it('prevents a previous save from cleaning or unlocking the same reopened target', async () => {
    const baseline = getGlobalDirtyFormCount()
    const scope = effectScope()
    const reload = vi.fn()
    const editor = scope.run(() => useJobEditor(() => true, reload))!
    const target = { generation: 1 }
    const validate = vi.fn().mockResolvedValue(true)
    const form = defineComponent({
      setup(_, { expose }) {
        expose({ validate, clearValidate: vi.fn() })
        return () => h('form')
      }
    })
    const app = createApp({ render: () => h(form, { ref: editor.formRef }) })
    app.mount(document.createElement('div'))
    try {
      let finish!: () => void
      let started!: () => void
      const pending = new Promise<void>((resolve) => {
        finish = resolve
      })
      const ready = new Promise<void>((resolve) => {
        started = resolve
      })
      api.save.mockImplementationOnce(() => {
        started()
        return pending
      })
      editor.openEditor(target)
      editor.form.jobName = 'v1'
      const saving = editor.submit()
      await ready
      editor.closeEditor()
      editor.openEditor(target)
      editor.form.jobName = 'v2'
      let finishSecond!: () => void
      api.save.mockReturnValueOnce(
        new Promise<void>((resolve) => {
          finishSecond = resolve
        })
      )
      const second = editor.submit()
      finish()
      await saving
      expect(reload).not.toHaveBeenCalled()
      expect(editor.saving.value).toBe(true)
      expect(getGlobalDirtyFormCount()).toBe(baseline + 1)
      finishSecond()
      await second
      expect(reload).toHaveBeenCalledOnce()
    } finally {
      app.unmount()
      scope.stop()
    }
  })

  function setupEditor() {
    const scope = effectScope()
    const editor = scope.run(() =>
      useJobEditor(
        () => true,
        async () => {}
      )
    )!
    editor.openEditor({ generation: 1 })
    return { editor, scope }
  }

  it('prompts for dirty changes and ignores a discard decision from the previous editor', async () => {
    const baseline = getGlobalDirtyFormCount()
    const { editor, scope } = setupEditor()
    try {
      editor.form.jobName = 'v1'
      await nextTick()
      expect(getGlobalDirtyFormCount()).toBe(baseline + 1)
      api.confirm.mockRejectedValueOnce('v1')
      await editor.cancelEditor()
      expect(editor.dialogVisible.value).toBe(true)

      let accept!: () => void
      api.confirm.mockReturnValueOnce(
        new Promise<void>((resolve) => {
          accept = resolve
        })
      )
      const closing = editor.cancelEditor()
      editor.closeEditor()
      editor.openEditor({ generation: 2 })
      editor.form.jobName = 'v2'
      accept()
      await closing
      expect(editor.dialogVisible.value).toBe(true)
      expect(editor.form.jobName).toBe('v2')
      api.confirm.mockResolvedValueOnce('v1')
      await editor.cancelEditor()
      expect(editor.dialogVisible.value).toBe(false)
      expect(api.confirm).toHaveBeenCalledTimes(3)
    } finally {
      scope.stop()
    }
    expect(getGlobalDirtyFormCount()).toBe(baseline)
  })

  it('discards a scheduled preview and ignores an in-flight result after closing', async () => {
    vi.useFakeTimers()
    const { editor, scope } = setupEditor()
    try {
      editor.form.timeExpressionType = 'CRON'
      editor.form.timeExpression = 'v1'
      editor.closeEditor()
      vi.advanceTimersByTime(400)
      expect(api.preview).not.toHaveBeenCalled()

      editor.openEditor({ generation: 2 })
      editor.form.timeExpressionType = 'CRON'
      editor.form.timeExpression = 'v2'
      api.preview.mockResolvedValueOnce({ valid: true })
      const preview = editor.ensurePreview()
      editor.closeEditor()
      await preview
      expect(api.preview).toHaveBeenCalledOnce()
      expect(editor.preview.value).toBeFalsy()
      expect(editor.previewFailed.value).toBe(false)
    } finally {
      scope.stop()
    }
  })
})

describe('table persistence and empty states', () => {
  it('normalizes log keys and skips persistence for invalid keys without breaking filters', () => {
    expect(logListOptions('v1:s1', ['r1'], false)).toEqual({
      persistKey: 'v1-s1',
      shortcuts: false,
      urlSync: { keys: ['r1', 'beginTime', 'endTime'] }
    })
    for (const key of ['', '1', 'v1/s1', 'v'.repeat(129)]) {
      expect(logListOptions(key, []).persistKey).toBeUndefined()
    }
    expect(logListOptions('v'.repeat(128), []).persistKey).toHaveLength(128)
  })

  const views = import.meta.glob<string>(
    '/src/views/system/{mail-template,message,message-send,message-template,notify-channel,notify-template,oss,sms,attach,cache,monitor,online,job,job-server,holiday,param,serial-number,rate-limit,region,dict,customer,api-key,oauth-client,oauth-debug,oauth-log,crypto-tool,log,login-log,api-log,error-log,usual-log,data-audit}/**/*.{vue,ts}',
    { eager: true, query: '?raw', import: 'default' }
  )

  it('keeps the domain free of explicit any and checks the seven distinct log list keys', () => {
    const logs = new Set<string>()
    for (const [path, source] of Object.entries(views)) {
      expect(source, path).not.toMatch(/\bany\b/)
      for (const match of source.matchAll(/(persistKey:\s*|logListOptions\()['"]([^'"]+)['"]/g)) {
        expect(match[2], path).toMatch(/^[A-Za-z][A-Za-z0-9_-]{0,127}$/)
        if (match[1].startsWith('logListOptions')) logs.add(match[2])
      }
    }
    expect(logs.size).toBe(7)
  })

  it('keeps route templates single-rooted and uses theme colors', () => {
    for (const [path, source] of Object.entries(views)) {
      expect(source, path).not.toMatch(/#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})\b/i)
      if (!path.endsWith('/index.vue')) continue
      const { descriptor, errors } = parse(source, { filename: path })
      expect(errors, path).toEqual([])
      const roots = descriptor.template?.ast?.children.filter((node) => node.type !== 3)
      expect(roots, path).toHaveLength(1)
    }
  })

  it.each([
    ['dict/components/DictTreeView.vue', 'loading', 'error', 'reloadTree'],
    ['holiday/index.vue', 'loading', 'listFailed', 'loadPage()'],
    ['rate-limit/index.vue', 'logLoading', 'logFailed', 'loadLogs()'],
    ['region/index.vue', 'loading', 'failed', 'retry'],
    ['api-key/ApiKeyLogsDrawer.vue', 'logLoading', 'logError', 'loadLogs']
  ])('separates loading, retry and empty states in %s', async (path, loading, failure, retry) => {
    const source = views['/src/views/system/' + path]
    const slot = source.match(/<template #empty>([\s\S]*?)<\/template>/)?.[1]
    expect(slot).toContain('v-if="!' + loading)
    expect(slot).not.toContain('ArtEmptyState')
    const alert = source
      .match(/<ElAlert\b[\s\S]*?<\/ElAlert>/g)
      ?.find((block) => block.includes('v-if="' + failure))
    expect(alert).toContain('@click="' + retry + '"')
    expect(alert).toContain('.retry')
    if (failure === 'logError') expect(source).toMatch(/<\/ElAlert>\s*<ElTable v-else/)
    else expect(slot).toContain('&& !' + failure)

    const pending = ref(true)
    const failed = ref(false)
    const onRetry = vi.fn()
    const translate = (key: string) => key
    const host = document.createElement('div')
    const app = createApp({
      setup: () => ({
        [loading]: pending,
        [failure]: failed,
        [retry.replace('()', '')]: onRetry,
        emptyText: 'v1',
        searching: false,
        t: translate
      }),
      template: `<div>${alert}<div ${failure === 'logError' ? 'v-else' : ''} data-empty>${slot}</div></div>`
    })
    app.config.globalProperties.$t = translate
    app.component(
      'ElAlert',
      defineComponent({
        setup:
          (_, { slots }) =>
          () =>
            h('aside', slots.default?.())
      })
    )
    app.component('ElButton', defineComponent({ render: () => h('button') }))
    app.mount(host)
    try {
      expect(host.querySelector('[data-empty] span')).toBeNull()
      expect(host.querySelector('button')).toBeNull()
      pending.value = false
      failed.value = true
      await nextTick()
      expect(host.querySelector('[data-empty] span')).toBeNull()
      host.querySelector('button')?.click()
      expect(onRetry).toHaveBeenCalledOnce()
      failed.value = false
      await nextTick()
      expect(host.querySelector('button')).toBeNull()
      expect(host.querySelector('[data-empty] span')?.textContent?.trim()).toBeTruthy()
    } finally {
      app.unmount()
    }
  })
})
