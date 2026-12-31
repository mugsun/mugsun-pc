import { onBeforeUnmount, onDeactivated, ref, shallowRef } from 'vue'
import request from '@/utils/http'
import { isCanceledError } from '@/utils/sys/error-handle'
import {
  notifyChannelTestFeedback,
  type ChannelTestFeedback,
  type ChannelTestTarget
} from './notifyChannelTestFeedback'

export function useChannelTest() {
  const target = ref<ChannelTestTarget>()
  const feedback = shallowRef<ChannelTestFeedback>()
  const testing = ref(false)
  let active: AbortController | undefined

  const close = () => {
    active?.abort()
    active = undefined
    target.value = undefined
    feedback.value = undefined
    testing.value = false
  }
  onBeforeUnmount(close)
  onDeactivated(close)

  const test = async ({ id, name }: ChannelTestTarget) => {
    if (testing.value && target.value?.id === id) return
    close()
    target.value = { id, name }
    const controller = new AbortController()
    active = controller
    testing.value = true
    const started = performance.now()
    try {
      // Test only the documented channel detail API. Never send credentials to a provider.
      const channel = await request.get<ApiEntity<'SysNotifyChannel'> | null>({
        url: '/api/system/notify/channel/detail',
        params: { id },
        signal: controller.signal,
        timeout: 10_000,
        showErrorMessage: false,
        retry: false,
        dedupe: false
      })
      if (active !== controller) return
      feedback.value = notifyChannelTestFeedback(
        id,
        { ok: true, channel },
        performance.now() - started,
        Date.now()
      )
    } catch (error) {
      if (active !== controller) return
      if (isCanceledError(error)) return close()
      feedback.value = notifyChannelTestFeedback(
        id,
        { ok: false, error },
        performance.now() - started,
        Date.now()
      )
    } finally {
      if (active === controller) {
        active = undefined
        testing.value = false
      }
    }
  }

  return { target, testing, feedback, test, close }
}
