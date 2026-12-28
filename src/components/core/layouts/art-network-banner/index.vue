<!-- 断网 / 网络恢复顶部状态横幅 -->
<template>
  <Transition name="network-banner-slide">
    <div
      v-if="bannerState !== 'hidden'"
      class="art-network-banner"
      :class="bannerState === 'offline' ? 'is-offline' : 'is-recovered'"
      role="status"
      aria-live="polite"
    >
      <ArtSvgIcon
        :icon="bannerState === 'offline' ? 'ri:wifi-off-line' : 'ri:check-line'"
        class="shrink-0 text-[15px]"
        aria-hidden="true"
      />
      <span class="truncate">{{ bannerText }}</span>
    </div>
  </Transition>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { useNetworkStatus } from '@/hooks/core/useNetworkStatus'

  defineOptions({ name: 'ArtNetworkBanner' })

  const { t, te } = useI18n()
  const label = (key: string, fallback: string): string => (te(key) ? t(key) : fallback)

  const { bannerState } = useNetworkStatus()

  const bannerText = computed(() =>
    bannerState.value === 'offline'
      ? label('common.network.offline', '当前网络连接已断开，请检查网络设置，暂勿关闭未保存页面。')
      : label('common.network.recovered', '网络已恢复连接')
  )
</script>

<style scoped lang="scss">
  .art-network-banner {
    position: fixed;
    top: 0;
    right: 0;
    left: 0;
    z-index: 3000;
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: center;
    min-height: 34px;
    padding: 6px 16px;
    font-size: 13px;
    font-weight: 500;
    line-height: 1.4;
    border-bottom: 1px solid transparent;
    box-shadow: 0 2px 8px rgb(15 23 42 / 8%);
  }

  .art-network-banner.is-offline {
    color: #78350f;
    background: #fef3c7;
    border-bottom-color: #fcd34d;
  }

  .art-network-banner.is-recovered {
    color: #065f46;
    background: #d1fae5;
    border-bottom-color: #6ee7b7;
  }

  :global(.dark) .art-network-banner.is-offline {
    color: #fde68a;
    background: #451a03;
    border-bottom-color: #92400e;
  }

  :global(.dark) .art-network-banner.is-recovered {
    color: #a7f3d0;
    background: #064e3b;
    border-bottom-color: #047857;
  }

  .network-banner-slide-enter-active,
  .network-banner-slide-leave-active {
    transition:
      transform 0.22s ease,
      opacity 0.22s ease;
  }

  .network-banner-slide-enter-from,
  .network-banner-slide-leave-to {
    opacity: 0;
    transform: translateY(-100%);
  }
</style>
