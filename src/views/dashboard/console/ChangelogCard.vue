<!-- 工作台「更新日志」卡：当前版本（package.json）+ 后台最近更新（/system/changelog/recent），含加载/空/错误态 -->
<template>
  <div class="art-card list-card changelog-card" data-test="changelog-card">
    <div class="card-head">
      <span class="card-title">{{ $t('pages.dashboard.console.changelog') }}</span>
      <ElLink
        type="primary"
        underline="never"
        :href="CHANGELOG_URL"
        target="_blank"
        rel="noopener noreferrer"
        class="changelog-link"
        data-test="changelog-link"
        :aria-label="$t('pages.dashboard.console.viewChangelogAria')"
      >
        {{ $t('pages.dashboard.console.viewChangelog')
        }}<span class="changelog-link__icon" aria-hidden="true">↗</span>
      </ElLink>
    </div>

    <!-- 当前版本：来自构建时的 package.json，不依赖接口，加载失败时也照常显示 -->
    <div class="changelog-version" data-test="changelog-version">
      <span class="changelog-version__pill">
        <span class="changelog-version__label">{{
          $t('pages.dashboard.console.currentVersion')
        }}</span>
        <span class="changelog-version__value">v{{ appVersion }}</span>
      </span>
      <span v-if="availableVersion" class="changelog-version__update" data-test="changelog-update">
        <span class="changelog-version__dot" aria-hidden="true"></span>
        {{ $t('pages.dashboard.console.changelogUpdateAvailable', { version: availableVersion }) }}
      </span>
    </div>

    <div class="changelog-body" :aria-busy="loading">
      <ElSkeleton v-if="loading" :rows="3" animated data-test="changelog-loading" />
      <!-- 加载失败：卡片内错误态 + 重试；不弹全局 toast，后端原文只进 console -->
      <div v-else-if="loadError" class="changelog-error" data-test="changelog-error">
        <ArtSvgIcon class="changelog-error__icon" icon="ri:error-warning-line" aria-hidden="true" />
        <p class="changelog-error__text" data-test="changelog-error-text">
          {{ loadErrorLead
          }}<span class="changelog-error__id" data-test="changelog-error-id">{{
            loadErrorIdPart
          }}</span>
        </p>
        <ElButton
          data-gate-action="query"
          size="small"
          :loading="loading"
          data-test="changelog-retry"
          @click="reload"
        >
          {{ $t('pages.dashboard.console.changelogRetry') }}
        </ElButton>
      </div>
      <ArtEmptyState
        v-else-if="!entries.length"
        scene="empty-data"
        size="compact"
        :description="$t('pages.dashboard.console.noChangelog')"
        data-test="changelog-empty"
      />
      <ElTimeline v-else class="changelog-timeline" data-test="changelog-list">
        <ElTimelineItem
          v-for="item in entries"
          :key="item.id"
          :timestamp="item.date"
          :type="TYPE_META[item.changeType].dot"
          placement="top"
        >
          <div class="changelog-item__head">
            <ElTag size="small" :type="TYPE_META[item.changeType].tag" disable-transitions>
              {{ $t(TYPE_META[item.changeType].label) }}
            </ElTag>
            <span v-if="item.version" class="changelog-item__version">{{ item.version }}</span>
            <ElTag
              v-if="item.notInstalled"
              size="small"
              type="info"
              effect="plain"
              disable-transitions
              data-test="changelog-not-installed"
            >
              {{ $t('pages.dashboard.console.changelogNotInstalled') }}
            </ElTag>
          </div>
          <div class="changelog-item__title" :title="item.title">{{ item.title }}</div>
        </ElTimelineItem>
      </ElTimeline>
    </div>

    <!-- 读屏：错误出现时 polite 读一次（不用 role=alert） -->
    <div class="visually-hidden" aria-live="polite" data-test="changelog-live">{{ liveText }}</div>
  </div>
</template>

<script setup lang="ts">
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { inject, onMounted, onUnmounted, watchSyncEffect } from 'vue'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import { changelogRetryKey } from './composables/consoleCard'
  import { useI18n } from 'vue-i18n'
  import { fetchChangelogRecent } from '@/api/feedback'
  import { useChangelogRecent, type ChangelogType } from './useChangelogRecent'

  defineOptions({ name: 'ConsoleChangelogCard' })

  const { t } = useI18n()

  const appVersion = __PKG_VERSION__
  const CHANGELOG_URL = 'https://github.com/mugsun/mugsun-pc/blob/main/CHANGELOG.md'

  type TagType = 'primary' | 'success' | 'warning' | 'danger' | 'info'
  const TYPE_META: Record<ChangelogType, { label: string; tag: TagType; dot: TagType }> = {
    feature: {
      label: 'pages.dashboard.console.changelogTypeFeature',
      tag: 'primary',
      dot: 'primary'
    },
    optimize: {
      label: 'pages.dashboard.console.changelogTypeOptimize',
      tag: 'warning',
      dot: 'warning'
    },
    fix: { label: 'pages.dashboard.console.changelogTypeFix', tag: 'danger', dot: 'danger' },
    other: { label: 'pages.dashboard.console.changelogTypeOther', tag: 'info', dot: 'info' }
  }

  const {
    entries,
    availableVersion,
    loading,
    loadError,
    loadErrorLead,
    loadErrorIdPart,
    liveText,
    reload,
    invalidate
  } = useChangelogRecent({
    fetchRecent: fetchChangelogRecent,
    t,
    limit: 6,
    currentVersion: appVersion
  })

  const retry = inject(changelogRetryKey, null)
  if (retry) {
    watchSyncEffect(() => {
      retry.value = loadError.value && !loading.value ? reload : null
    })
    onUnmounted(() => {
      retry.value = null
    })
  }

  onMounted(reload)
  onUnmounted(invalidate)
</script>

<style lang="scss" scoped>
  /*
   * 「有新版本」文字色用局部变量，不动全局 --el-color-warning。
   */
  .changelog-card {
    --changelog-update-color: color-mix(
      in srgb,
      var(--el-color-warning) 45%,
      var(--el-text-color-primary)
    );
    --changelog-update-bg: color-mix(in srgb, var(--el-color-warning) 10%, transparent);

    display: flex;
    flex-direction: column;
    min-width: 0;
    height: 100%;
    min-height: 232px;
    padding: 16px 18px;
    border-radius: 10px !important;
  }

  html.dark .changelog-card {
    --changelog-update-color: var(--el-color-warning);
    --changelog-update-bg: color-mix(in srgb, var(--el-color-warning) 12%, transparent);

    box-shadow:
      var(--art-card-shadow),
      inset 0 1px 0 rgb(255 255 255 / 4%) !important;
  }

  .card-head {
    display: flex;
    flex-shrink: 0;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 10px;
  }

  .card-title {
    min-width: 0;
    font-size: 14.5px;
    font-weight: 600;
    color: var(--art-gray-900);
    letter-spacing: -0.01em;
  }

  .changelog-link {
    display: inline-flex;
    flex-shrink: 0;
    gap: 2px;
    align-items: center;
    height: 24px;
    padding: 0 6px;
    margin-right: -6px;
    font-size: 12.5px;
    font-weight: 500;
    line-height: 1;
    border-radius: 5px;
    transition:
      background-color 0.15s ease,
      color 0.15s ease;

    &:hover {
      background-color: color-mix(in srgb, var(--theme-color) 10%, transparent);
    }

    &::after {
      display: none !important;
    }
  }

  .changelog-link__icon {
    margin-left: 2px;
    font-size: 12px;
  }

  .changelog-link:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: 2px;
  }

  /* 轻量化版本胶囊条：去掉拟输入框边框，以柔和灰底胶囊承载版本与升级提示 */
  .changelog-version {
    display: flex;
    flex-shrink: 0;
    flex-wrap: wrap;
    gap: 6px 8px;
    align-items: center;
    justify-content: space-between;
    padding-bottom: 12px;
    margin-bottom: 12px;
    border-bottom: 1px solid var(--default-border);

    &__pill {
      display: inline-flex;
      gap: 6px;
      align-items: baseline;
      padding: 3px 10px;
      background: var(--art-surface-subtle);
      border-radius: 999px;
    }

    &__label {
      font-size: 12px;
      color: var(--art-gray-500);
    }

    &__value {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 12.5px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      color: var(--art-gray-900);
      overflow-wrap: anywhere;
    }

    &__update {
      display: inline-flex;
      gap: 5px;
      align-items: center;
      padding: 2px 8px;
      font-size: 11.5px;
      font-weight: 600;
      color: var(--changelog-update-color);
      white-space: nowrap;
      background: var(--changelog-update-bg);
      border-radius: 999px;
    }

    &__dot {
      width: 6px;
      height: 6px;
      background: var(--changelog-update-color);
      border-radius: 999px;
    }
  }

  .changelog-body {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }

  .changelog-timeline {
    max-height: 296px;
    padding-right: 4px;
    padding-left: 2px;
    margin: 0;
    overflow-y: auto;
    scrollbar-width: thin;

    :deep(.el-timeline-item) {
      padding-bottom: 12px;
    }

    :deep(.el-timeline-item:last-child) {
      padding-bottom: 2px;
    }

    :deep(.el-timeline-item__timestamp.is-top) {
      margin-bottom: 4px;
      font-size: 11.5px;
      font-variant-numeric: tabular-nums;
      color: var(--art-gray-500);
    }

    :deep(.el-timeline-item__wrapper) {
      padding-left: 20px;
    }
  }

  .changelog-item__head {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
    align-items: center;
  }

  .changelog-item__version {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    color: var(--art-gray-500);
    overflow-wrap: anywhere;
  }

  .changelog-item__title {
    display: -webkit-box;
    margin-top: 3px;
    overflow: hidden;
    -webkit-line-clamp: 2;
    font-size: 13px;
    line-height: 1.48;
    color: var(--art-gray-800);
    overflow-wrap: anywhere;
    -webkit-box-orient: vertical;
  }

  .changelog-error {
    display: flex;
    flex-direction: column;
    gap: 10px;
    align-items: center;
    padding: 18px 8px;
    margin: auto 0;
    text-align: center;

    &__icon {
      font-size: 36px;
      color: var(--el-color-danger);
    }

    &__text {
      margin: 0;
      font-size: 13px;
      line-height: 1.6;
      color: var(--el-text-color-secondary);
    }
  }

  .changelog-error__id {
    display: inline-block;
    max-width: 100%;
    overflow-wrap: anywhere;
  }

  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    white-space: nowrap;
    border: 0;
    clip-path: inset(50%);
  }
</style>
