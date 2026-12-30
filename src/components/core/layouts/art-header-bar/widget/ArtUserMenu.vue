<!-- 用户菜单 -->
<template>
  <ElPopover
    ref="userMenuPopover"
    placement="bottom-end"
    :width="240"
    :offset="10"
    trigger="click"
    :show-arrow="false"
    popper-class="user-menu-popover"
    popper-style="padding: 5px 16px;"
  >
    <template #reference>
      <button
        type="button"
        :aria-label="userMenuAriaLabel"
        aria-haspopup="menu"
        class="user-menu-trigger size-8 shrink-0 flex-cc rounded-full c-p bg-transparent border-0 p-0 transition-colors duration-150 hover:bg-hover-color focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--el-color-primary)]"
      >
        <ArtAvatar :src="userInfo.avatar" :name="displayName" :size="28" clickable />
      </button>
    </template>
    <template #default>
      <div class="pt-2.5 pb-1">
        <div class="flex-c pb-1 px-0">
          <ArtAvatar class="mr-3 shrink-0" :src="userInfo.avatar" :name="displayName" :size="38" />
          <div class="min-w-0 flex-1 flex flex-col justify-center">
            <span class="block text-sm font-semibold text-g-900 truncate">{{ displayName }}</span>
            <span v-if="accountHandle" class="block mt-0.5 text-xs text-g-500 truncate">{{
              accountHandle
            }}</span>
            <span v-if="userInfo.email" class="block mt-0.5 text-xs text-g-500 truncate">{{
              userInfo.email
            }}</span>
            <span
              v-if="tenantBadge"
              class="inline-flex items-center gap-1 self-start mt-1.5 px-1.5 py-0.5 text-[11px] leading-tight rounded bg-[var(--art-surface-subtle)] border border-[var(--default-border)] text-g-600 max-w-full truncate"
            >
              <ArtSvgIcon icon="ri:community-line" class="shrink-0 text-[11px]" />
              <span class="truncate">{{ tenantBadge }}</span>
            </span>
          </div>
        </div>
        <ul class="py-2.5 mt-2.5 border-t border-[var(--default-border)]">
          <li>
            <button
              type="button"
              class="btn-item w-full bg-transparent border-0 text-left"
              @click="goPage('/system/user-center')"
            >
              <ArtSvgIcon icon="ri:user-3-line" />
              <span>{{ $t('topBar.user.userCenter') }}</span>
            </button>
          </li>
          <li>
            <button
              type="button"
              class="btn-item w-full bg-transparent border-0 text-left"
              @click="openFeedback()"
            >
              <ArtSvgIcon icon="ri:feedback-line" />
              <span>{{ $t('components.userMenu.feedback') }}</span>
            </button>
          </li>
          <li class="w-full h-px my-2 bg-[var(--default-border)]" role="separator"></li>
          <li>
            <button type="button" class="log-out w-full bg-transparent c-p" @click="loginOut">
              {{ $t('topBar.user.logout') }}
            </button>
          </li>
        </ul>
      </div>
    </template>
  </ElPopover>
</template>

<script setup lang="ts">
  import ArtAvatar from '@/components/core/base/art-avatar/index.vue'
  import { useI18n } from 'vue-i18n'
  import { useRouter } from 'vue-router'
  import { ElMessageBox } from 'element-plus'
  import { useUserStore } from '@/store/modules/user'
  import { mittBus } from '@/utils/sys'
  import { formatTenantBadge } from '@/views/dashboard/console/workbenchUtils'

  defineOptions({ name: 'ArtUserMenu' })

  const router = useRouter()
  const { t } = useI18n()
  const userStore = useUserStore()

  const { getUserInfo: userInfo } = storeToRefs(userStore)
  const displayName = computed(() => userInfo.value.nickName || userInfo.value.userName || '')
  const userMenuAriaLabel = computed(() =>
    displayName.value
      ? `${t('topBar.actions.userMenu')}: ${displayName.value}`
      : t('topBar.actions.userMenu')
  )
  const accountHandle = computed(() =>
    userInfo.value.userName && userInfo.value.userName !== displayName.value
      ? `@${userInfo.value.userName}`
      : ''
  )
  const tenantBadge = computed(() =>
    formatTenantBadge(
      {
        tenantId: userInfo.value.tenantId,
        tenantName: userInfo.value.tenantName,
        tenantViewAll: userInfo.value.tenantViewAll
      },
      {
        platformTenant: t('pages.dashboard.console.platformTenant'),
        allTenants: t('pages.dashboard.console.tenantViewAll'),
        unknownTenant: t('pages.dashboard.console.tenantUnknown')
      }
    )
  )
  const userMenuPopover = ref()

  /**
   * 页面跳转
   * @param {string} path - 目标路径
   */
  const goPage = (path: string): void => {
    closeUserMenu()
    router.push(path)
  }

  /**
   * 打开意见反馈弹窗
   */
  const openFeedback = (): void => {
    closeUserMenu()
    mittBus.emit('openFeedback')
  }

  /**
   * 用户登出确认
   */
  const loginOut = (): void => {
    closeUserMenu()
    setTimeout(() => {
      ElMessageBox.confirm(t('common.logOutTips'), t('common.tips'), {
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel'),
        customClass: 'login-out-dialog'
      })
        .then(() => {
          userStore.logOut()
        })
        .catch(() => {})
    }, 200)
  }

  /**
   * 关闭用户菜单弹出层
   */
  const closeUserMenu = (): void => {
    userMenuPopover.value?.hide()
  }
</script>

<style scoped>
  @reference '@styles/core/tailwind.css';

  @layer components {
    .btn-item {
      @apply flex items-center px-2.5 py-2 mb-1 text-g-700 select-none rounded-md cursor-pointer transition-colors duration-150 last:mb-0;

      span {
        @apply text-[13px];
      }

      .art-svg-icon {
        @apply mr-2 text-[15px] text-g-500;
      }

      &:hover {
        color: var(--art-gray-900);
        background-color: var(--art-hover-color);
      }

      &:focus-visible {
        outline: 2px solid var(--el-color-primary);
        outline-offset: -2px;
      }
    }
  }

  .log-out {
    @apply flex
    items-center
    justify-center
    h-8
    mt-2.5
    text-[13px]
    font-medium
    text-g-700
    border
    border-[var(--el-border-color)]
    rounded-md
    transition-colors
    duration-150
    hover:border-danger/40
    hover:text-danger
    hover:bg-danger/5;
  }
</style>
