<!-- 顶栏站内信铃铛：未读角标 + 下拉最近消息 + 标已读 -->
<template>
  <ElPopover
    ref="popoverRef"
    placement="bottom-end"
    :width="340"
    trigger="click"
    :show-arrow="false"
    popper-class="message-bell-popover"
    @show="onOpen"
  >
    <template #reference>
      <ElBadge
        :value="messageStore.unreadCount"
        :max="99"
        :hidden="messageStore.unreadCount === 0"
        class="message-badge"
      >
        <ArtIconButton
          icon="ri:notification-2-line"
          :aria-label="bellAriaLabel"
          :title="$t('components.messageBell.title')"
        />
      </ElBadge>
    </template>
    <template #default>
      <div class="message-bell">
        <div class="bell-head">
          <span class="bell-title">{{ $t('components.messageBell.title') }}</span>
          <ElButton link type="primary" size="small" @click="readAll">{{
            $t('components.messageBell.readAll')
          }}</ElButton>
        </div>
        <ElScrollbar max-height="360px">
          <ArtEmptyState
            scene="empty-notice"
            size="compact"
            v-if="!list.length"
            :description="$t('components.messageBell.emptyText')"
          />
          <ul v-else class="bell-list">
            <li
              v-for="m in list"
              :key="m.id"
              class="bell-item"
              :class="{ unread: m.isRead === 0 }"
              @click="openMessage(m)"
            >
              <span v-if="m.isRead === 0" class="dot"></span>
              <div class="bell-item-main">
                <span class="bell-item-title">{{ m.title }}</span>
                <span class="bell-item-time">{{
                  (m.sendTime || '').slice(0, 16).replace('T', ' ')
                }}</span>
              </div>
            </li>
          </ul>
        </ElScrollbar>
        <div class="bell-foot" @click="viewAll">{{ $t('notice.viewAll') }}</div>
      </div>
    </template>
  </ElPopover>
</template>

<script setup lang="ts">
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { useRouter } from 'vue-router'
  import { ElMessage } from 'element-plus'
  import { useI18n } from 'vue-i18n'
  import { useMessageStore } from '@/store/modules/message'
  import { fetchMsgRecent, fetchReadMessage, fetchReadAllMessage } from '@/api/message'
  import { wsConnected } from '@/utils/socket'

  defineOptions({ name: 'ArtMessageBell' })

  const { t } = useI18n()

  const router = useRouter()
  const messageStore = useMessageStore()
  type RecentMessage = Awaited<ReturnType<typeof fetchMsgRecent>>[number]
  const popoverRef = ref<{ hide: () => void }>()
  const list = ref<RecentMessage[]>([])

  const bellAriaLabel = computed(() =>
    messageStore.unreadCount > 0
      ? `${t('components.messageBell.title')} (${messageStore.unreadCount})`
      : t('components.messageBell.title')
  )

  const loadRecent = async () => {
    list.value = (await fetchMsgRecent(8)) || []
  }

  // 打开下拉时刷新未读数与最近列表
  const onOpen = () => {
    messageStore.refreshUnread()
    loadRecent()
  }

  // 点开消息：标已读并刷新角标，跳转我的消息看全文
  const openMessage = async (m: RecentMessage) => {
    if (m.isRead === 0 && m.messageId != null) {
      await fetchReadMessage(m.messageId)
      m.isRead = 1
      messageStore.refreshUnread()
    }
    popoverRef.value?.hide()
    router.push('/system/message')
  }

  const readAll = async () => {
    await fetchReadAllMessage()
    list.value.forEach((m) => (m.isRead = 1))
    messageStore.refreshUnread()
    ElMessage.success(t('components.messageBell.readAllSuccess'))
  }

  const viewAll = () => {
    popoverRef.value?.hide()
    router.push('/system/message')
  }

  // WS 已连接时拉长兜底轮询至 5 分钟，断线时回落 60s；页面不可见时跳过无效请求，切回前台补刷一次
  const POLL_INTERVAL_WS_MS = 300000
  const POLL_INTERVAL_FALLBACK_MS = 60000
  let timer: ReturnType<typeof setInterval> | null = null
  let stopWsWatch: (() => void) | null = null

  const refreshIfVisible = () => {
    if (document.visibilityState === 'hidden') return
    messageStore.refreshUnread()
  }

  const restartPolling = () => {
    if (timer) {
      clearInterval(timer)
      timer = null
    }
    const intervalMs = wsConnected.value ? POLL_INTERVAL_WS_MS : POLL_INTERVAL_FALLBACK_MS
    timer = setInterval(refreshIfVisible, intervalMs)
  }

  const handleVisibilityChange = () => {
    if (document.visibilityState === 'visible') {
      messageStore.refreshUnread()
    }
  }

  onMounted(() => {
    refreshIfVisible()
    restartPolling()
    stopWsWatch = watch(wsConnected, () => restartPolling())
    document.addEventListener('visibilitychange', handleVisibilityChange)
  })
  onUnmounted(() => {
    if (timer) {
      clearInterval(timer)
      timer = null
    }
    stopWsWatch?.()
    stopWsWatch = null
    document.removeEventListener('visibilitychange', handleVisibilityChange)
  })
</script>

<style lang="scss" scoped>
  .message-badge {
    display: inline-flex;
    align-items: center;
    line-height: 1;

    :deep(.el-badge__content.is-fixed) {
      top: 1px;
      right: 0;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 15px;
      height: 15px;
      padding: 0 4px;
      font-size: 10px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      line-height: 1;
      border: 1.5px solid var(--default-box-color);
      border-radius: 9999px;
      transform: none;
    }
  }

  .message-bell {
    .bell-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding-bottom: 10px;
      border-bottom: 1px solid var(--default-border);

      .bell-title {
        font-size: 14px;
        font-weight: 600;
        color: var(--art-gray-900);
      }
    }

    .bell-list {
      padding: 4px 0;
      margin: 0;
      list-style: none;
    }

    .bell-item {
      display: flex;
      gap: 8px;
      align-items: center;
      padding: 8px;
      cursor: pointer;
      border-bottom: 1px solid var(--el-border-color-lighter);
      border-radius: var(--art-radius-sm, 6px);
      transition: background-color 0.15s ease;

      &:last-child {
        border-bottom: none;
      }

      &:hover {
        background: var(--art-hover-color);
      }

      .dot {
        flex-shrink: 0;
        width: 6px;
        height: 6px;
        background: var(--el-color-danger);
        border-radius: 50%;
      }

      &:not(.unread) .bell-item-title {
        color: var(--el-text-color-secondary);
      }

      .bell-item-main {
        display: flex;
        flex: 1;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
      }

      .bell-item-title {
        overflow: hidden;
        text-overflow: ellipsis;
        font-size: 13px;
        color: var(--art-gray-800);
        white-space: nowrap;
      }

      .bell-item-time {
        font-size: 12px;
        font-variant-numeric: tabular-nums;
        color: var(--el-text-color-secondary);
      }
    }

    .bell-foot {
      padding-top: 8px;
      font-size: 13px;
      font-weight: 500;
      color: var(--theme-color, var(--el-color-primary));
      text-align: center;
      cursor: pointer;
      border-top: 1px solid var(--default-border);
      transition: opacity 0.15s ease;

      &:hover {
        opacity: 0.82;
      }
    }
  }
</style>
