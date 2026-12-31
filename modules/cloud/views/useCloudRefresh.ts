import { computed, onActivated, onMounted, onScopeDispose, ref } from 'vue'
import { useI18n } from 'vue-i18n'

export const CLOUD_TTL = 60_000

export function useCloudRefresh<T>(
  fetchData: () => Promise<T>,
  commit: (result: T) => void | string | Promise<void>
) {
  const { t } = useI18n()
  const loading = ref(false)
  const loadError = ref('')
  const lastSuccess = ref<number>()
  const expired = ref(false)
  const stale = computed(() => expired.value || !!loadError.value)
  const lastUpdated = computed(() =>
    lastSuccess.value == null
      ? t('reliability.noRefresh')
      : new Date(lastSuccess.value).toLocaleString()
  )
  let seq = 0
  let timer: ReturnType<typeof setTimeout> | undefined

  function reason(error: unknown) {
    const e = error as {
      status?: number
      code?: number
      response?: { status?: number }
      message?: string
    }
    const status = Number(e?.response?.status ?? e?.status ?? e?.code)
    if (status === 403) return t('reliability.forbidden')
    if (status === 404) return t('reliability.notEnabled')
    if (status >= 500 || !status)
      return t('reliability.unavailable', {
        reason: e?.message || t('pages.cloud.common.loadFailedDesc')
      })
    return e?.message || t('pages.cloud.common.loadFailedDesc')
  }
  async function refresh() {
    const run = ++seq
    loading.value = true
    try {
      const data = await fetchData()
      if (run !== seq) return
      const partial = await commit(data)
      if (run !== seq) return
      loadError.value = partial || ''
      if (partial) return
      lastSuccess.value = Date.now()
      expired.value = false
      clearTimeout(timer)
      timer = setTimeout(() => {
        expired.value = true
      }, CLOUD_TTL)
    } catch (error) {
      if (run === seq) loadError.value = reason(error)
    } finally {
      if (run === seq) loading.value = false
    }
  }
  onMounted(refresh)
  onActivated(() => {
    if (
      !loading.value &&
      (stale.value || lastSuccess.value == null || Date.now() - lastSuccess.value >= CLOUD_TTL)
    ) {
      void refresh()
    }
  })
  onScopeDispose(() => {
    seq++
    clearTimeout(timer)
  })
  return { loading, loadError, lastUpdated, stale, refresh, lastSuccess }
}
