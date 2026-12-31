<template>
  <div class="art-card track-online-card" v-loading="onlineLoading && !onlineLoaded">
    <p class="track-card-title">{{ $t('pages.track.overview.onlineNow') }}</p>
    <div class="track-online-body">
      <span class="track-online-dot"></span>
      <span class="track-online-count tabular-nums">{{ online.toLocaleString() }}</span>
    </div>
    <p class="track-online-sub">{{
      $t('pages.track.overview.onlineSub', { min: Math.round(windowSeconds / 60) })
    }}</p>
  </div>
</template>

<script setup lang="ts">
  import { ref } from 'vue'
  import { fetchTrackOnline } from '@/api/track'
  import { useTrackQuery } from '../shared/useTrackQuery'

  const props = defineProps<{ appKey: string }>()
  // ===== 当前在线（5s 轮询） =====
  const online = ref(0)
  const windowSeconds = ref(300)
  const onlineLoaded = ref(false)
  const onlineQuery = useTrackQuery(
    () => props.appKey,
    () => {
      online.value = 0
      windowSeconds.value = 300
      onlineLoaded.value = false
    }
  )
  const { loading: onlineLoading } = onlineQuery
  onlineQuery.auto(
    () =>
      onlineQuery.run(
        () => fetchTrackOnline({ appKey: props.appKey }),
        (data) => {
          online.value = data?.online ?? 0
          windowSeconds.value = data?.windowSeconds ?? 300
          onlineLoaded.value = true
        }
      ),
    5000
  )
</script>

<style scoped lang="scss">
  .track-card-title {
    font-size: 16px;
    font-weight: 500;
  }

  .track-online-card {
    display: flex;
    flex-direction: column;
    min-height: 100%;
    padding: 16px;

    .track-online-body {
      display: flex;
      gap: 12px;
      align-items: center;
      justify-content: center;
      margin-top: 48px;
    }

    .track-online-dot {
      width: 12px;
      height: 12px;
      background: var(--el-color-success);
      border-radius: 50%;
      animation: track-pulse 1.6s ease-in-out infinite;
    }

    .track-online-count {
      font-size: 56px;
      font-weight: 600;
      line-height: 1;
    }

    .track-online-sub {
      margin-top: auto;
      font-size: 12px;
      color: var(--el-text-color-secondary);
      text-align: center;
    }
  }

  @keyframes track-pulse {
    0%,
    100% {
      opacity: 1;
    }

    50% {
      opacity: 0.3;
    }
  }
</style>
