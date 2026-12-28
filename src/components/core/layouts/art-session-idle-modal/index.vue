<!-- 会话空闲超时倒计时续期对话框 -->
<template>
  <ElDialog
    :model-value="isWarningVisible"
    :close-on-click-modal="false"
    :close-on-press-escape="false"
    :show-close="false"
    :width="400"
    align-center
    append-to-body
    class="art-session-idle-modal"
  >
    <template #header>
      <div class="flex items-center gap-2.5">
        <span class="idle-icon-badge" aria-hidden="true">
          <ArtSvgIcon icon="ri:timer-line" class="text-[18px]" />
        </span>
        <span class="text-base font-semibold text-g-900">
          {{ label('common.sessionIdle.title', '会话即将超时') }}
        </span>
      </div>
    </template>

    <div class="space-y-4">
      <p class="m-0 text-sm leading-6 text-g-700">
        {{
          label(
            'common.sessionIdle.description',
            '检测到您长时间未操作，为保护账号安全，会话将在倒计时结束后自动退出。点击「继续工作」可保留当前页面与未提交表单。'
          )
        }}
      </p>

      <div class="idle-countdown" role="timer" aria-live="polite">
        <span class="text-xs text-g-500">
          {{ label('common.sessionIdle.remainingLabel', '剩余时间') }}
        </span>
        <span class="idle-countdown__time">{{ formattedRemaining }}</span>
      </div>
    </div>

    <template #footer>
      <div class="flex items-center justify-end gap-2">
        <ElButton @click="logoutNow">
          {{ label('common.sessionIdle.logout', '立即退出') }}
        </ElButton>
        <ElButton type="primary" @click="continueSession">
          {{ label('common.sessionIdle.continue', '继续工作') }}
        </ElButton>
      </div>
    </template>
  </ElDialog>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n'
  import {
    DEFAULT_IDLE_THRESHOLD_MS,
    DEFAULT_WARNING_WINDOW_MS,
    useSessionIdleGuard
  } from '@/hooks/core/useSessionIdleGuard'

  defineOptions({ name: 'ArtSessionIdleModal' })

  interface Props {
    idleThresholdMs?: number
    warningWindowMs?: number
    onTimeout?: () => void
  }

  const props = withDefaults(defineProps<Props>(), {
    idleThresholdMs: DEFAULT_IDLE_THRESHOLD_MS,
    warningWindowMs: DEFAULT_WARNING_WINDOW_MS,
    onTimeout: undefined
  })

  const { t, te } = useI18n()
  const label = (key: string, fallback: string): string => (te(key) ? t(key) : fallback)

  const { isWarningVisible, formattedRemaining, continueSession, logoutNow } = useSessionIdleGuard({
    idleThresholdMs: props.idleThresholdMs,
    warningWindowMs: props.warningWindowMs,
    onTimeout: props.onTimeout
  })
</script>

<style scoped lang="scss">
  .idle-icon-badge {
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    color: var(--el-color-warning-dark-2, #b45309);
    background: var(--el-color-warning-light-9, #fef3c7);
    border-radius: 9999px;
  }

  .idle-countdown {
    display: flex;
    flex-direction: column;
    gap: 4px;
    align-items: center;
    justify-content: center;
    padding: 14px 16px;
    background: var(--art-surface-subtle, #f8fafc);
    border: 1px solid var(--default-border);
    border-radius: 8px;
  }

  .idle-countdown__time {
    font-family: var(--art-font-mono, ui-monospace, 'SFMono-Regular', monospace);
    font-size: 32px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    line-height: 1.15;
    color: var(--el-color-warning-dark-2, #b45309);
    letter-spacing: 0.04em;
  }
</style>
