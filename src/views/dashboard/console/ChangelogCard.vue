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
      <span class="changelog-version__label">{{
        $t('pages.dashboard.console.currentVersion')
      }}</span>
      <span class="changelog-version__value">v{{ appVersion }}</span>
      <span v-if="availableVersion" class="changelog-version__update" data-test="changelog-update">
        {{ $t('pages.dashboard.console.changelogUpdateAvailable', { version: availableVersion }) }}
      </span>
    </div>

    <div class="changelog-body" :aria-busy="loading">
      <ElSkeleton v-if="loading" :rows="4" animated data-test="changelog-loading" />
      <!-- 加载失败：卡片内错误态 + 重试；不弹全局 toast，后端原文只进 console -->
      <div v-else-if="loadError" class="changelog-error" data-test="changelog-error">
        <ElIcon class="changelog-error__icon"><CircleCloseFilled /></ElIcon>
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
        scene="empty-chart"
        size="compact"
        v-else-if="!entries.length"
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
          <div class="changelog-item__title">{{ item.title }}</div>
        </ElTimelineItem>
      </ElTimeline>
    </div>

    <!-- 读屏：错误出现时 polite 读一次（不用 role=alert） -->
    <div class="visually-hidden" aria-live="polite" data-test="changelog-live">{{ liveText }}</div>
  </div>
</template>

<script setup lang="ts">
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { onMounted, onUnmounted } from 'vue'
  import { CircleCloseFilled } from '@element-plus/icons-vue'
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

  onMounted(reload)
  onUnmounted(invalidate)
</script>

<style lang="scss" scoped>
  /*
   * 「有新版本」文字色用局部变量，不动全局 --el-color-warning。
   * 版本框使用冷灰表面 --art-surface-subtle（亮 #f7f8fa / 暗 #1b1f2b），
   * 浅色取 #9a5b00（对比度 > 5.2:1），暗色取 #fbbf24（对比度 > 10:1）。
   */
  .changelog-card {
    --changelog-update-color: #9a5b00;

    display: flex;
    flex-direction: column;
    min-width: 0;
    height: 100%;
    min-height: 340px;
    padding: 18px 20px;
    border-radius: 10px !important;
  }

  html.dark .changelog-card {
    --changelog-update-color: #fbbf24;
  }

  /* 工作台 index.vue 的 .card-head/.card-title 是 scoped 样式，进不到子组件内部，这里按同款写一份 */
  .card-head {
    display: flex;
    flex-shrink: 0;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 14px;
  }

  .card-title {
    min-width: 0;
    font-size: 15px;
    font-weight: 600;
    color: var(--art-gray-900);
    letter-spacing: -0.01em;
  }

  .changelog-link {
    display: inline-flex;
    flex-shrink: 0;
    gap: 2px;
    align-items: center;
    height: 26px;
    padding: 0 6px;
    margin-right: -6px;
    font-size: 13px;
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

  /* ElLink 默认 outline:none，键盘聚焦时看不出焦点，这里补一圈主色描边 */
  .changelog-link:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: 2px;
  }

  .changelog-version {
    display: flex;
    flex-shrink: 0;
    flex-wrap: wrap;
    gap: 4px 8px;
    align-items: baseline;
    padding: 10px 14px;
    margin-bottom: 14px;
    background: var(--art-surface-subtle);
    border: 1px solid var(--default-border);
    border-radius: 8px;

    &__label {
      font-size: 13px;
      color: var(--art-gray-500);
    }

    &__value {
      font-size: 16px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      color: var(--art-gray-900);
      overflow-wrap: anywhere;
    }

    /* 「有新版本 vX」靠右小字；窄屏放不下时整段换到下一行 */
    &__update {
      margin-left: auto;
      font-size: 12px;
      font-weight: 500;
      color: var(--changelog-update-color);
      white-space: nowrap;
    }
  }

  .changelog-body {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }

  .changelog-timeline {
    padding-left: 2px;
    margin: 0;

    :deep(.el-timeline-item) {
      padding-bottom: 14px;
    }

    :deep(.el-timeline-item:last-child) {
      padding-bottom: 0;
    }
  }

  .changelog-item__head {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
  }

  .changelog-item__version {
    font-size: 12.5px;
    font-variant-numeric: tabular-nums;
    color: var(--art-gray-500);
    overflow-wrap: anywhere;
  }

  .changelog-item__title {
    margin-top: 4px;
    font-size: 13.5px;
    line-height: 1.5;
    color: var(--art-gray-800);
    overflow-wrap: anywhere;
  }

  .changelog-error {
    display: flex;
    flex-direction: column;
    gap: 10px;
    align-items: center;
    padding: 24px 8px;
    margin: auto 0;
    text-align: center;

    &__icon {
      font-size: 40px;
      color: var(--el-color-danger);
    }

    &__text {
      margin: 0;
      font-size: 13px;
      line-height: 1.6;
      color: var(--el-text-color-secondary);
    }
  }

  /*
   * 编号段是一个 inline-block：在父行里不可拆，放不下就整段换到下一行；
   * 宽度按内容收缩（最多 100%）。390 宽时卡片内容区约 320px，32 位编号整段放不进一行时
   * 才在段内折行（overflow-wrap 兜底），不横向溢出。
   */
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
    clip: rect(0 0 0 0);
    white-space: nowrap;
    border: 0;
  }
</style>
