import { describe, expect, it, vi } from 'vitest'
import { onMounted, ref } from 'vue'
import { useLocalStorage } from '@vueuse/core'
import { withSetup } from '../helpers/withSetup'

// useTrackApp 依赖 unplugin-auto-import 注入的全局
vi.stubGlobal('ref', ref)
vi.stubGlobal('onMounted', onMounted)
vi.stubGlobal('useLocalStorage', useLocalStorage)

const flushPromises = () => new Promise((r) => setTimeout(r, 0))

vi.mock('@/locales', () => ({ $t: (k: string) => k }))
const user = vi.hoisted(() => ({ verifiedOwner: { tenantId: null, userId: '1' } }))
vi.mock('@/store/modules/user', () => ({ useUserStore: () => user }))
const fetchTrackAppPage = vi.fn()
vi.mock('@/api/track', () => ({ fetchTrackAppPage: (...a: unknown[]) => fetchTrackAppPage(...a) }))

import { HttpError, isNetworkError } from '@/utils/http/error'
import { ApiStatus } from '@/utils/http/status'

describe('useTrackApp 网络错误态', () => {
  it('应用列表加载失败时记下错误、不上抛；重试成功后清掉', async () => {
    fetchTrackAppPage.mockRejectedValueOnce(
      new HttpError('httpMsg.networkError', ApiStatus.network, { errorKind: 'network' })
    )
    // 全局桩就位后再加载（模块顶层即用到 ref / useLocalStorage）
    const { useTrackApp } = await import('../../../modules/track/views/shared/useTrackApp')
    const { result, app } = withSetup(() => useTrackApp())
    await flushPromises()
    expect(isNetworkError(result.appsError.value)).toBe(true)

    fetchTrackAppPage.mockResolvedValueOnce({ records: [{ appName: 'A', appKey: 'k' }] })
    await result.loadApps()
    expect(result.appsError.value).toBeNull()
    expect(result.appOptions.value).toEqual([{ label: 'A', value: 'k' }])
    app.unmount()
  })

  it.each(['ttl', 'inflight'])('直接替换已验证账户时，%s 不能复用前一账户的应用', async (path) => {
    const { useTrackApp, resetTrackApps } =
      await import('../../../modules/track/views/shared/useTrackApp')
    resetTrackApps()
    const old = Promise.withResolvers<unknown>()
    const fresh = Promise.withResolvers<unknown>()
    fetchTrackAppPage.mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise)
    const { app, result } = withSetup(useTrackApp)
    try {
      const first = result.loadApps()
      if (path === 'ttl') {
        old.resolve({ records: [{ appKey: 'a1' }] })
        await first
        expect(result.appKey.value).toBe('a1')
      }
      // 不发布会话切换事件，单独验证两个快速返回分支的账户校验。
      user.verifiedOwner = { tenantId: null, userId: '2' }
      const second = result.loadApps()
      expect(fetchTrackAppPage).toHaveBeenCalledTimes(2)
      expect(result.appRecords.value).toEqual([])
      expect(result.appKey.value).toBe('')
      fresh.resolve({ records: [{ appKey: 'b1' }, { appKey: 'a1' }] })
      await second
      if (path === 'inflight') old.resolve({ records: [{ appKey: 'a1' }] })
      await first
      expect(result.appKey.value).toBe('b1')
      expect(result.appOptions.value.map(({ value }) => value)).toEqual(['b1', 'a1'])
    } finally {
      app.unmount()
      resetTrackApps()
      user.verifiedOwner = { tenantId: null, userId: '1' }
      localStorage.clear()
    }
  })
})
