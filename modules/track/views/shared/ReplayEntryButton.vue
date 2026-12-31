<!-- 回放入口按钮（错误详情等行内嵌用）：仅当应用已开启会话回放时探测 /replay/detail，
     确有回放块才渲染入口按钮；未开启或无回放时渲染柔和占位符，不打扰主流程 -->
<template>
  <ElButton
    v-if="available"
    data-gate-action="query"
    link
    type="primary"
    size="small"
    @click="onOpen"
    >{{ $t('pages.track.shared.replay') }}</ElButton
  >
  <span v-else class="track-replay-empty">—</span>
</template>

<script setup lang="ts">
  import { onMounted, ref, watch } from 'vue'
  import { fetchTrackReplayDetail } from '@/api/track'
  import { ElButton } from 'element-plus'

  interface Props {
    sessionId?: string
    /** 当前应用是否开启会话回放；未开启时跳过探测，避免触发后端 400 */
    enabled?: boolean
  }

  interface Emits {
    (e: 'open', sessionId: string): void
  }

  const props = withDefaults(defineProps<Props>(), {
    enabled: false
  })
  const emit = defineEmits<Emits>()

  /** 该会话是否存在可播放回放（lastSeq >= 0 = 至少一块已落储） */
  const available = ref(false)
  let probeSeq = 0

  const onOpen = (): void => {
    if (available.value && props.sessionId?.trim()) emit('open', props.sessionId.trim())
  }

  const probe = async (): Promise<void> => {
    const seq = ++probeSeq
    available.value = false
    const sessionId = props.sessionId?.trim()
    if (!props.enabled || !sessionId) return
    try {
      const detail = await fetchTrackReplayDetail({ sessionId })
      if (seq !== probeSeq) return
      available.value = (detail?.replay?.lastSeq ?? -1) >= 0
    } catch {
      if (seq === probeSeq) available.value = false
    }
  }

  onMounted(() => {
    void probe()
  })

  watch(
    () => [props.enabled, props.sessionId],
    () => {
      void probe()
    }
  )
</script>

<style lang="scss" scoped>
  .track-replay-empty {
    color: var(--el-text-color-placeholder);
  }
</style>
