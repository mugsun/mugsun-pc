<!-- 水印组件 -->
<template>
  <div
    v-if="watermarkVisible && renderAlive"
    ref="watermarkHostRef"
    :key="renderKey"
    class="fixed left-0 top-0 h-screen w-screen pointer-events-none"
    :style="hostStyle"
  >
    <ElWatermark
      :content="watermarkContent"
      :font="{ fontSize: props.fontSize, color: props.fontColor }"
      :rotate="props.rotate"
      :gap="[props.gapX, props.gapY]"
      :offset="[props.offsetX, props.offsetY]"
    >
      <div style="height: 100vh"></div>
    </ElWatermark>
  </div>
</template>

<script setup lang="ts">
  import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
  import AppConfig from '@/config'
  import { useSettingStore } from '@/store/modules/setting'
  import { useUserStore } from '@/store/modules/user'

  defineOptions({ name: 'ArtWatermark' })

  interface WatermarkProps {
    /** 水印内容 */
    content?: string
    /** 水印是否可见 */
    visible?: boolean
    /** 水印字体大小 */
    fontSize?: number
    /** 水印字体颜色 */
    fontColor?: string
    /** 水印旋转角度 */
    rotate?: number
    /** 水印间距X */
    gapX?: number
    /** 水印间距Y */
    gapY?: number
    /** 水印偏移X */
    offsetX?: number
    /** 水印偏移Y */
    offsetY?: number
    /** 水印层级 */
    zIndex?: number
  }

  const props = withDefaults(defineProps<WatermarkProps>(), {
    content: AppConfig.systemInfo.name,
    visible: false,
    fontSize: 16,
    fontColor: 'rgba(128, 128, 128, 0.2)',
    rotate: -22,
    gapX: 100,
    gapY: 100,
    offsetX: 50,
    offsetY: 50,
    zIndex: 3100
  })

  const settingStore = useSettingStore()
  const { watermarkVisible } = storeToRefs(settingStore)
  const userStore = useUserStore()

  const watermarkHostRef = ref<HTMLElement | null>(null)
  const renderAlive = ref(true)
  const renderKey = ref(0)
  const now = ref(new Date())

  const pad2 = (n: number): string => String(n).padStart(2, '0')
  const formatWatermarkTime = (date: Date): string =>
    `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ` +
    `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`

  // 水印内容：[用户名/姓名, 租户名(如有), YYYY-MM-DD HH:mm:ss]（等保防截屏泄露溯源）
  const watermarkContent = computed<string[]>(() => {
    const info = userStore.getUserInfo || {}
    const name = info.userName || info.nickName || AppConfig.systemInfo.name
    const lines = [String(name)]
    if (info.tenantName) {
      lines.push(String(info.tenantName))
    }
    lines.push(formatWatermarkTime(now.value))
    return lines
  })

  const hostStyle = computed(() => ({
    zIndex: props.zIndex
  }))

  let clockTimer: ReturnType<typeof setInterval> | null = null
  let hostObserver: MutationObserver | null = null
  let parentObserver: MutationObserver | null = null
  let observedParent: HTMLElement | null = null
  let isRestoring = false
  let restoreTimestamps: number[] = []

  const RESTORE_WINDOW_MS = 1000
  const MAX_RESTORE_PER_WINDOW = 5

  const canRestore = (): boolean => {
    const ts = Date.now()
    restoreTimestamps = restoreTimestamps.filter((item) => ts - item < RESTORE_WINDOW_MS)
    if (restoreTimestamps.length >= MAX_RESTORE_PER_WINDOW) {
      return false
    }
    restoreTimestamps.push(ts)
    return true
  }

  const isElementHidden = (el: HTMLElement): boolean => {
    if (el.hasAttribute('hidden')) return true
    const inlineDisplay = el.style.display
    const inlineVisibility = el.style.visibility
    const inlineOpacity = el.style.opacity
    if (inlineDisplay === 'none' || inlineVisibility === 'hidden' || inlineOpacity === '0') {
      return true
    }
    const computedStyle = window.getComputedStyle(el)
    return (
      computedStyle.display === 'none' ||
      computedStyle.visibility === 'hidden' ||
      computedStyle.opacity === '0'
    )
  }

  const disconnectObservers = (): void => {
    hostObserver?.disconnect()
    hostObserver = null
    parentObserver?.disconnect()
    parentObserver = null
    observedParent = null
  }

  const restoreHostStyle = (host: HTMLElement): void => {
    host.removeAttribute('hidden')
    host.style.setProperty('display', 'block', 'important')
    host.style.setProperty('visibility', 'visible', 'important')
    host.style.setProperty('opacity', '1', 'important')
    host.style.setProperty('pointer-events', 'none', 'important')
    host.style.setProperty('z-index', String(props.zIndex), 'important')
  }

  const recreateWatermark = async (): Promise<void> => {
    if (!watermarkVisible.value || isRestoring || !canRestore()) return
    isRestoring = true
    disconnectObservers()
    renderAlive.value = false
    await nextTick()
    renderKey.value += 1
    renderAlive.value = true
    await nextTick()
    isRestoring = false
    attachObservers()
  }

  const checkAndRestore = (): void => {
    if (!watermarkVisible.value || isRestoring) return
    const host = watermarkHostRef.value
    if (!host || !host.isConnected) {
      void recreateWatermark()
      return
    }
    if (isElementHidden(host)) {
      if (!canRestore()) return
      isRestoring = true
      try {
        restoreHostStyle(host)
      } finally {
        isRestoring = false
      }
      return
    }
    // 校验内部 ElWatermark 生成节点是否被隐藏或移除
    const inner = host.firstElementChild as HTMLElement | null
    if (!inner || isElementHidden(inner)) {
      void recreateWatermark()
      return
    }
    const watermarkLayer = Array.from(inner.querySelectorAll('div')).find((node) => {
      const style = node.style
      return style.backgroundImage && style.backgroundImage.includes('url(')
    }) as HTMLElement | undefined
    if (watermarkLayer && isElementHidden(watermarkLayer)) {
      void recreateWatermark()
    }
  }

  const attachObservers = (): void => {
    disconnectObservers()
    if (!watermarkVisible.value || typeof MutationObserver === 'undefined') return
    const host = watermarkHostRef.value
    if (!host) return

    hostObserver = new MutationObserver(() => {
      checkAndRestore()
    })
    hostObserver.observe(host, {
      attributes: true,
      attributeFilter: ['style', 'class', 'hidden'],
      childList: true,
      subtree: true
    })

    const parent = host.parentElement
    if (parent) {
      observedParent = parent
      parentObserver = new MutationObserver(() => {
        if (!watermarkVisible.value || isRestoring) return
        if (!watermarkHostRef.value || !observedParent?.contains(watermarkHostRef.value)) {
          void recreateWatermark()
        }
      })
      parentObserver.observe(parent, { childList: true })
    }
  }

  watch(watermarkVisible, async (visible) => {
    if (visible) {
      now.value = new Date()
      renderAlive.value = true
      await nextTick()
      attachObservers()
    } else {
      disconnectObservers()
    }
  })

  onMounted(async () => {
    clockTimer = setInterval(() => {
      now.value = new Date()
    }, 60_000)
    await nextTick()
    attachObservers()
  })

  onUnmounted(() => {
    if (clockTimer) {
      clearInterval(clockTimer)
      clockTimer = null
    }
    disconnectObservers()
  })
</script>
