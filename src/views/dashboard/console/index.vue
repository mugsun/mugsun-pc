<template>
  <div ref="pageRef" class="console-page">
    <section class="art-card hero-strip" data-test="console-hero">
      <div class="hero-identity">
        <div class="hero-copy">
          <div class="hero-greeting-row">
            <h1 class="hero-greeting">{{ greetingText }}</h1>
            <span v-if="userHandle" class="hero-handle font-mono-code">{{ userHandle }}</span>
            <span v-if="showRoleBadge" class="role-badge" :class="`role-badge--${roleBadge.tone}`">
              {{ $t(roleBadge.labelKey) }}
            </span>
            <span v-if="tenantBadgeText" class="tenant-badge" data-test="hero-tenant-badge">
              <ArtSvgIcon icon="ri:community-line" class="tenant-badge__icon" />
              <span>{{ tenantBadgeText }}</span>
            </span>
          </div>
          <p class="hero-meta tabular-nums">{{ heroSubline }}</p>
        </div>
      </div>

      <div class="hero-aside">
        <span class="hero-date tabular-nums">{{ todayDateText }}</span>
        <span v-if="updatedAt" class="refresh-time tabular-nums" role="status">
          {{ t('pages.dashboard.console.updatedAt', { time: updatedAt }) }}
          <strong v-if="stale" class="stale-label" data-test="console-stale">
            {{ t('c6DashAuth.console.stale') }}
          </strong>
        </span>
        <ElButton
          data-gate-action="query"
          size="small"
          aria-keyshortcuts="R"
          :title="t('c6DashAuth.console.refreshHint')"
          :loading="refreshing"
          :disabled="saving"
          @click="refreshBusiness(true)"
        >
          <ArtSvgIcon icon="ri:refresh-line" class="btn-icon" aria-hidden="true" />
          {{ t('common.refresh') }}
        </ElButton>
        <div v-if="enabledModules.length" class="module-pills">
          <span v-for="mod in enabledModules" :key="mod.key" class="module-pill">
            <ArtSvgIcon :icon="mod.icon" class="module-pill__icon" />
            {{ mod.label }}
          </span>
        </div>
      </div>
    </section>

    <ElAlert
      v-if="failedWidgets.length"
      class="console-partial-alert"
      type="warning"
      :closable="false"
      :title="t('pages.dashboard.console.partialFailure')"
    >
      <div class="failed-widgets">
        <span>{{
          failedWidgets
            .map(({ key }) => t('c6DashAuth.console.widgets.' + key))
            .join(t('c6DashAuth.console.separator'))
        }}</span>
        <ElButton
          data-gate-action="query"
          size="small"
          :disabled="saving"
          data-test="retry-failed-widgets"
          @click="retryFailedWidgets"
        >
          <ArtSvgIcon icon="ri:refresh-line" class="btn-icon" aria-hidden="true" />
          {{ t('c6DashAuth.console.retryFailed') }}
        </ElButton>
      </div>
    </ElAlert>

    <div class="console-grid">
      <div class="console-main">
        <ConsoleOverviewCards
          :overview="overview"
          :deltas="deltas"
          :overview-loading="overviewLoading"
          :user-status-norm="userStatusNorm"
          @open="go"
        />
        <section
          class="art-card chart-card trend-card"
          v-loading="overviewLoading"
          data-test="console-trend-card"
        >
          <div class="card-head trend-head">
            <span class="card-title">{{
              t('pages.dashboard.console.activityTrendTitle', { days: activityDays })
            }}</span>
            <ElSegmented
              data-test="activity-window"
              :model-value="selectedDays"
              :options="activityOptions"
              @change="selectDays"
            />
          </div>
          <div class="trend-subhead" :aria-busy="overviewState.pending">
            <ConsoleActivitySummary
              :pending="overviewState.pending"
              :overview-loading="overviewLoading"
              :log-unavailable="logUnavailable"
              :deltas="activityDeltas"
              :today-oper-count="todayOperCount"
              :today-login-count="todayLoginCount"
              :activity-empty="activityEmpty"
            />
          </div>

          <ArtEmptyState
            v-if="!overviewLoading && activityEmpty"
            scene="empty-chart"
            size="compact"
            data-test="activity-empty-state"
            :description="
              logUnavailable
                ? $t('pages.dashboard.console.logServiceUnavailable')
                : t('pages.dashboard.console.activityEmpty', { days: activityDays })
            "
          />
          <div
            v-show="!overviewLoading && !activityEmpty"
            ref="trendRef"
            class="trend-chart-box"
          ></div>
          <div v-if="overviewLoading" class="trend-chart-box" aria-hidden="true"></div>
        </section>

        <div class="dist-grid">
          <section
            class="art-card chart-card dist-card"
            v-loading="overviewLoading"
            data-test="console-user-status-card"
          >
            <div class="card-head">
              <span class="card-title">{{ $t('pages.dashboard.console.userStatusChart') }}</span>
            </div>

            <ArtEmptyState
              v-if="!overviewLoading && pieEmpty"
              scene="empty-chart"
              size="compact"
              :description="$t('pages.dashboard.console.noData')"
            />
            <div v-show="!overviewLoading && !pieEmpty" class="donut-split">
              <div class="donut-stage">
                <div ref="pieRef" class="donut-chart-box"></div>
                <div class="donut-center" aria-hidden="true">
                  <span class="donut-center__num tabular-nums">{{ userStatusNorm.total }}</span>
                  <span class="donut-center__sub">{{
                    $t('pages.dashboard.console.donutTotalLabel', {
                      rate: userStatusNorm.activeRate
                    })
                  }}</span>
                </div>
              </div>

              <ConsoleStatusBreakdown :user-status-breakdown="userStatusBreakdown" />
            </div>
          </section>

          <section
            class="art-card chart-card dist-card"
            v-loading="overviewLoading"
            data-test="console-dist-card"
          >
            <div class="card-head">
              <span class="card-title">{{ distCardTitle }}</span>

              <ConsoleSegmentSwitch
                v-if="!overviewLoading && canToggleDist"
                data-test="dist-mode-switch"
                :selected="distMode"
                :tabs="distributionTabs"
                @select="distMode = $event"
              />
            </div>

            <ArtEmptyState
              v-if="!overviewLoading && distEmpty"
              scene="empty-chart"
              size="compact"
              :description="$t('pages.dashboard.console.noData')"
            />
            <ConsoleRankedList
              v-else-if="!overviewLoading"
              :active-ranked-bars="activeRankedBars"
            />
          </section>
        </div>

        <section
          class="art-card list-card queue-card"
          v-loading="queueTab === 'todo' ? todoLoading : overviewLoading"
          data-test="console-queue-card"
        >
          <div class="card-head">
            <ConsoleSegmentSwitch
              class="seg-switch--lg"
              :selected="queueTab"
              :tabs="queueTabs"
              @select="selectQueueTab"
            />
            <ElButton
              v-if="queueViewAllPath"
              data-gate-action="query"
              link
              type="primary"
              class="card-action-link"
              @click="go(queueViewAllPath)"
            >
              {{ $t('pages.dashboard.console.viewAll') }}
            </ElButton>
          </div>

          <template v-if="queueTab === 'todo'">
            <ConsoleListFeedback
              kind="todo"
              :state="todoState"
              :count="todoList.length"
              :empty="!todoLoading && !todoList.length"
              :action="todoEmptyAction"
              @retry="loadTodo"
              @open="go"
            />

            <ul v-if="!todoLoading && todoList.length" class="queue-list" data-test="todo-list">
              <li v-for="item in todoList" :key="item.taskId">
                <button type="button" class="queue-row-btn" @click="openTask(item.taskId)">
                  <span class="queue-item__main">
                    <span class="queue-dot queue-dot--todo" aria-hidden="true"></span>
                    <span class="queue-item__title">{{ item.flowName }} · {{ item.nodeName }}</span>
                    <span v-if="item.businessId" class="mono-chip">#{{ item.businessId }}</span>
                  </span>
                  <span class="queue-item__meta tabular-nums">{{
                    fmtRelative(item.createTime)
                  }}</span>
                </button>
              </li>
            </ul>
          </template>

          <template v-else>
            <ArtEmptyState
              v-if="!overviewLoading && (logUnavailable || !recentOpsList.length)"
              scene="empty-data"
              size="compact"
              data-test="recent-ops-empty-state"
              :description="
                logUnavailable
                  ? $t('pages.dashboard.console.logServiceUnavailable')
                  : $t('pages.dashboard.console.noRecentOps')
              "
            />
            <ul
              v-else-if="!overviewLoading"
              class="queue-list ops-list"
              data-test="recent-ops-list"
            >
              <li v-for="(op, idx) in recentOpsList" :key="`${op.createTime}-${idx}`">
                <div class="queue-item__main">
                  <span
                    class="queue-dot"
                    :class="isOperLogSuccess(op.status) ? 'queue-dot--ok' : 'queue-dot--fail'"
                    :title="
                      isOperLogSuccess(op.status)
                        ? $t('pages.dashboard.console.opSuccess')
                        : $t('pages.dashboard.console.opFail')
                    "
                  ></span>
                  <span
                    v-if="op.requestMethod"
                    class="method-pill"
                    :class="`method-pill--${getHttpMethodTone(op.requestMethod)}`"
                  >
                    {{ op.requestMethod }}
                  </span>
                  <span class="queue-item__title">{{ op.title || '-' }}</span>
                </div>
                <div class="queue-item__right tabular-nums">
                  <span v-if="op.duration != null" class="duration-chip">{{ op.duration }}ms</span>
                  <span class="queue-item__meta">{{ fmtRelative(op.createTime) }}</span>
                </div>
              </li>
            </ul>
          </template>
        </section>
      </div>

      <aside class="console-rail">
        <section
          class="art-card shortcuts-card"
          v-loading="shortcutsLoading"
          data-test="console-shortcuts-card"
        >
          <div class="card-head">
            <span class="card-title">{{ $t('pages.dashboard.console.shortcuts') }}</span>
            <div>
              <ElButton
                v-if="shortcutsState.failed"
                data-gate-action="query"
                data-test="shortcuts-retry"
                size="small"
                :loading="shortcutsState.pending"
                :disabled="saving"
                @click="loadShortcuts"
              >
                {{ t('common.session.retry') }}
              </ElButton>
              <ElButton
                data-gate-action="edit"
                link
                type="primary"
                class="card-action-link"
                :disabled="!canEditShortcuts"
                @click="openShortcutEditor"
              >
                {{ $t('pages.dashboard.console.edit') }}
              </ElButton>
            </div>
          </div>
          <ArtEmptyState
            v-if="!shortcutsLoading && !shortcuts.length"
            scene="empty-data"
            size="compact"
            :description="$t('pages.dashboard.console.shortcutsEmpty')"
          />
          <ConsoleShortcutGrid v-else-if="!shortcutsLoading" :shortcuts="shortcuts" @open="go" />
        </section>

        <section
          class="art-card list-card notice-card"
          v-loading="noticeLoading"
          data-test="console-notice-card"
        >
          <div class="card-head">
            <span class="card-title">
              {{ $t('pages.dashboard.console.notice') }}
              <span v-if="(overview.noticeUnread ?? 0) > 0" class="unread-pill tabular-nums">
                {{ overview.noticeUnread }}
              </span>
            </span>
            <ElButton
              data-gate-action="query"
              link
              type="primary"
              class="card-action-link"
              @click="go('/system/my-notice')"
            >
              {{ $t('pages.dashboard.console.viewAll') }}
            </ElButton>
          </div>
          <ConsoleListFeedback
            kind="notice"
            :state="noticeState"
            :count="noticeList.length"
            :empty="!noticeLoading && !noticeList.length"
            :action="noticeEmptyAction"
            @retry="loadNotice"
            @open="go"
          />

          <ul
            v-if="!noticeLoading && noticeList.length"
            class="notice-list"
            data-test="notice-list"
          >
            <li v-for="n in noticeList" :key="n.id">
              <button type="button" class="notice-row-btn" @click="openNotice(n.id)">
                <span class="notice-title-row">
                  <ElTag
                    v-if="n.isTop === 1"
                    type="danger"
                    size="small"
                    disable-transitions
                    class="top-tag"
                  >
                    {{ $t('pages.dashboard.console.topTag') }}
                  </ElTag>
                  <span class="notice-title-text" :title="n.title">{{ n.title }}</span>
                </span>
                <span class="notice-time tabular-nums">{{
                  fmtRelative(n.releaseTime || n.createTime)
                }}</span>
              </button>
            </li>
          </ul>
        </section>

        <ChangelogCard />
      </aside>
    </div>

    <ConsoleQuickEntryDialog
      v-model="editorVisible"
      v-model:selected-paths="selectedPaths"
      :saving="saving"
      :selected-shortcuts="selectedShortcuts"
      :reachable-catalog="reachableCatalog"
      @save="saveShortcuts"
    />
  </div>
</template>

<script setup lang="ts">
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { useI18n } from 'vue-i18n'
  import ChangelogCard from './ChangelogCard.vue'
  import {
    formatRelativeTime,
    getHttpMethodTone,
    isOperLogSuccess,
    shouldShowRoleBadge
  } from './workbenchUtils'
  import { usePageShortcuts } from '@/views/index/usePageShortcuts'
  import { useConsoleData } from './composables/useConsoleData'
  import { useConsoleHeader } from './composables/useConsoleHeader'
  import ConsoleSegmentSwitch from './components/ConsoleSegmentSwitch.vue'
  import ConsoleActivitySummary from './components/ConsoleActivitySummary.vue'
  import ConsoleListFeedback from './components/ConsoleListFeedback.vue'
  import ConsoleOverviewCards from './components/ConsoleOverviewCards.vue'
  import ConsoleQuickEntryDialog from './components/ConsoleQuickEntryDialog.vue'
  import ConsoleRankedList from './components/ConsoleRankedList.vue'
  import ConsoleShortcutGrid from './components/ConsoleShortcutGrid.vue'
  import ConsoleStatusBreakdown from './components/ConsoleStatusBreakdown.vue'

  defineOptions({ name: 'Console' })

  const { t } = useI18n()
  const router = useRouter()
  const go = (path: string) => router.push(path)
  const openTask = (id: string | number) =>
    router.push({ path: '/system/flow-todo', query: { taskId: String(id) } })
  const openNotice = (id: string | number) =>
    router.push({ path: '/system/my-notice', query: { noticeId: String(id) } })

  const canOpen = (path: string) =>
    router.resolve(path).matched.some((r) => r.name && r.name !== 'Exception404')

  const fmtRelative = (raw?: string) => formatRelativeTime(raw, t)

  const {
    overview,
    activityDays,
    selectedDays,
    activityOptions,
    selectDays,
    logUnavailable,
    todayOperCount,
    todayLoginCount,
    activityEmpty,
    pieEmpty,
    userStatusNorm,
    userStatusBreakdown,
    distMode,
    canToggleDist,
    distEmpty,
    distCardTitle,
    activeRankedBars,
    queueTab,
    queueTabs,
    distributionTabs,
    selectQueueTab,
    todoList,
    noticeList,
    recentOpsList,
    todoEmptyAction,
    noticeEmptyAction,
    todoState,
    noticeState,
    overviewState,
    shortcutsState,
    todoLoading,
    noticeLoading,
    overviewLoading,
    shortcutsLoading,
    refreshing,
    updatedAt,
    stale,
    deltas,
    activityDeltas,
    failedWidgets,
    retryFailedWidgets,
    loadTodo,
    loadNotice,
    refreshBusiness,
    invalidatePending,
    shortcuts,
    saving,
    canEditShortcuts,
    selectedPaths,
    editorVisible,
    reachableCatalog,
    selectedShortcuts,
    openShortcutEditor,
    loadShortcuts,
    saveShortcuts,
    trendRef,
    pieRef,
    resizeCharts,
    disposeCharts
  } = useConsoleData(canOpen)
  const {
    displayName,
    userHandle,
    greetingText,
    roleBadge,
    enabledModules,
    todayDateText,
    heroSubline,
    tenantBadgeText
  } = useConsoleHeader(overview)
  const showRoleBadge = computed(() =>
    shouldShowRoleBadge(displayName.value, t(roleBadge.value.labelKey))
  )
  const queueViewAllPath = computed(() => {
    if (queueTab.value === 'todo') return '/system/flow-todo'
    return canOpen('/system/log') ? '/system/log' : ''
  })

  usePageShortcuts({
    r: () => {
      if (!refreshing.value && !saving.value && !editorVisible.value) refreshBusiness(true)
    }
  })

  const pageRef = ref<HTMLElement>()
  let resizeObserver: ResizeObserver | null = null

  onMounted(() => {
    refreshBusiness()
    window.addEventListener('resize', resizeCharts)
    if (typeof ResizeObserver !== 'undefined' && pageRef.value) {
      resizeObserver = new ResizeObserver(() => resizeCharts())
      resizeObserver.observe(pageRef.value)
    }
  })

  onActivated(() => {
    refreshBusiness()
    window.addEventListener('resize', resizeCharts)
    nextTick(resizeCharts)
  })

  onDeactivated(() => {
    invalidatePending()
    editorVisible.value = false
    window.removeEventListener('resize', resizeCharts)
  })

  onUnmounted(() => {
    editorVisible.value = false
    invalidatePending()
    window.removeEventListener('resize', resizeCharts)
    resizeObserver?.disconnect()
    resizeObserver = null
    disposeCharts()
  })
</script>
<style lang="scss" scoped>
  .console-page {
    display: flex;
    flex-direction: column;
    gap: 16px;
    width: 100%;

    // ===== 2:1 非对称主网格 =====
    .console-grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr) clamp(340px, 27%, 460px);
      gap: 16px;
      align-items: start;

      @media (width < 1200px) {
        grid-template-columns: minmax(0, 1fr);
      }
    }

    .console-main,
    .console-rail {
      display: flex;
      flex-direction: column;
      gap: 16px;
      min-width: 0;
    }

    .trend-card .trend-head {
      flex-wrap: wrap;
      gap: 8px;
      height: auto;
      margin-bottom: 8px;
    }

    .trend-head :deep(.el-segmented) {
      max-width: 100%;
    }

    .trend-subhead {
      margin-bottom: 8px;
    }

    @media (width <= 480px) {
      .trend-head :deep(.el-segmented) {
        width: 100%;
        font-size: 12px;
      }

      .trend-head :deep(.el-segmented__item) {
        padding: 0 4px;
      }
    }

    .chart-card {
      display: flex;
      flex-direction: column;
      min-width: 0;
      height: 100%;
      padding: 16px 18px;
      border-radius: 10px !important;
    }

    .list-card {
      display: flex;
      flex-direction: column;
      min-width: 0;
      height: 100%;
      padding: 16px 18px;
      border-radius: 10px !important;
    }

    .console-partial-alert {
      --el-alert-bg-color: color-mix(in srgb, var(--el-color-warning) 10%, var(--el-bg-color));

      border: 1px solid color-mix(in srgb, var(--el-color-warning) 32%, transparent);

      :deep(.el-alert__title),
      :deep(.el-alert__icon) {
        color: color-mix(in srgb, var(--el-color-warning-dark-2) 68%, var(--el-color-black));
      }
    }

    /* 修复双行标题时 [顶] 标签居中悬空问题：顶齐第一行 */
    .notice-title-row {
      display: flex;
      gap: 6px;
      align-items: flex-start;
      min-width: 0;
    }

    .queue-row-btn:focus-visible,
    .notice-row-btn:focus-visible {
      outline: 2px solid var(--el-color-primary);
      outline-offset: -2px;
      background: var(--art-hover-color);
    }
  }

  html.dark .console-page {
    .console-partial-alert {
      --el-alert-bg-color: color-mix(
        in srgb,
        var(--el-color-warning) 14%,
        var(--el-bg-color-overlay)
      );

      border-color: color-mix(in srgb, var(--el-color-warning) 36%, transparent);

      :deep(.el-alert__title),
      :deep(.el-alert__icon) {
        color: color-mix(in srgb, var(--el-color-warning) 62%, var(--el-color-white));
      }
    }

    .art-card {
      box-shadow:
        var(--art-card-shadow),
        inset 0 1px 0 color-mix(in srgb, var(--el-color-white) 4%, transparent) !important;
    }
  }
</style>
<style lang="scss" scoped src="./styles/consoleHero.scss"></style>
<style lang="scss" scoped src="./styles/consoleCards.scss"></style>
<style lang="scss" scoped src="./styles/consoleLists.scss"></style>
