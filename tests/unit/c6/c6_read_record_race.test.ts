// @vitest-environment jsdom
import { computed, createApp, h, nextTick, onBeforeUnmount, ref, reactive, watch } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ElementPlus from 'element-plus'
import { createI18n } from 'vue-i18n'
import en from '@/locales/langs/en.json'
import ReadRecordDialog from '@/views/system/notice/modules/read-record-dialog.vue'
const api = vi.hoisted(() => ({ read: vi.fn() }))
vi.mock('@/api/system-manage', () => ({ fetchNoticeReadPage: api.read }))

type ReadPage = { records: Array<{ nickname: string }>; totalRow: number }

afterEach(() => {
  api.read.mockReset()
  vi.unstubAllGlobals()
})

describe('通知阅读记录竞态', () => {
  it('切回同一通知后，旧请求不能覆盖最后一次加载结果', async () => {
    const first = Promise.withResolvers<ReadPage>()
    const second = Promise.withResolvers<ReadPage>()
    const latest = Promise.withResolvers<ReadPage>()
    api.read
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
      .mockReturnValueOnce(latest.promise)

    for (const [name, value] of Object.entries({
      computed,
      ref,
      reactive,
      watch,
      onBeforeUnmount
    })) {
      vi.stubGlobal(name, value)
    }
    const state = reactive({ visible: false, notice: { id: 'v1', viewUv: 0, viewPv: 0 } })
    const app = createApp({ render: () => h(ReadRecordDialog, { ...state }) })
    app.use(ElementPlus).use(createI18n({ legacy: false, locale: 'en', messages: { en } }))
    const host = document.body.appendChild(document.createElement('div'))
    app.mount(host)
    try {
      state.visible = true
      await vi.waitFor(() => expect(api.read).toHaveBeenCalledOnce())
      state.notice = { ...state.notice, id: 's1' }
      await nextTick()
      state.notice = { ...state.notice, id: 'v1' }
      await nextTick()
      expect(api.read.mock.calls.map(([query]) => query.noticeId)).toEqual(['v1', 's1', 'v1'])

      latest.resolve({ records: [{ nickname: 'r1' }], totalRow: 1 })
      await vi.waitFor(() => expect(document.body.textContent).toContain('r1'))
      second.resolve({ records: [{ nickname: 's2' }], totalRow: 1 })
      first.resolve({ records: [{ nickname: 'v2' }], totalRow: 1 })
      await Promise.all([first.promise, second.promise])
      await nextTick()
      expect(document.body.textContent).toContain('r1')
      expect(document.body.textContent).not.toContain('s2')
      expect(document.body.textContent).not.toContain('v2')
    } finally {
      app.unmount()
      host.remove()
    }
  })
})
