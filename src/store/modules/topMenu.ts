import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { fetchMyTopMenus, type TopMenuScheme } from '@/api/top-menu'
import { getSessionScope } from '@/utils/sessionScope'
import { useUserStore } from './user'

const ACTIVE_KEY = 'mugsun-top-menu-active'
type TopMenuStatus = 'idle' | 'loading' | 'ready' | 'empty' | 'failed' | 'canceled'

function isCanceled(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  return (
    ('canceled' in error && error.canceled === true) ||
    ('code' in error && error.code === 'ERR_CANCELED') ||
    ('name' in error && error.name === 'AbortError')
  )
}

/**
 * 当前用户的顶部菜单方案。没有方案时不改变原有菜单。
 */
export const useTopMenuStore = defineStore('topMenuScheme', () => {
  const status = ref<TopMenuStatus>('idle')
  let loadSequence = 0
  const schemes = ref<TopMenuScheme[]>([])
  const activeId = ref(sessionStorage.getItem(ACTIVE_KEY) || '')

  const active = computed(() => {
    if (!schemes.value.length) return null
    return (
      schemes.value.find((item) => item.id === activeId.value) ||
      schemes.value.find((item) => item.home) ||
      schemes.value[0]
    )
  })

  const load = async () => {
    const userStore = useUserStore()
    if (!userStore.accessToken || userStore.getUserInfo?.needChangePassword) {
      reset()
      return
    }
    const scope = getSessionScope()
    const sequence = ++loadSequence
    const isCurrent = () => scope.isCurrent() && sequence === loadSequence
    status.value = 'loading'
    let result: TopMenuScheme[]
    try {
      result = await fetchMyTopMenus()
    } catch (error) {
      if (isCurrent()) status.value = isCanceled(error) ? 'canceled' : 'failed'
      return
    }
    if (!isCurrent()) return
    if (
      !Array.isArray(result) ||
      result.some((item) => !item?.id || !Array.isArray(item.menuIds))
    ) {
      status.value = 'failed'
      return
    }
    schemes.value = result
    if (!result.length) {
      activeId.value = ''
      status.value = 'empty'
      sessionStorage.removeItem(ACTIVE_KEY)
      return
    }
    status.value = 'ready'
    if (active.value && active.value.id !== activeId.value) select(active.value.id)
  }

  const select = (id: string) => {
    activeId.value = id
    sessionStorage.setItem(ACTIVE_KEY, id)
  }

  const reset = () => {
    ++loadSequence
    status.value = 'idle'
    schemes.value = []
    activeId.value = ''
    sessionStorage.removeItem(ACTIVE_KEY)
  }

  return { status, schemes, activeId, active, load, select, reset }
})
