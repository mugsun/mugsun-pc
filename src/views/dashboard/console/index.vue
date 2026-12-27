<!-- 工作台：Option A 非对称 2:1 现代编辑式工作台（顶部身份语境条 + 左主画布 4 语义 KPI / 7日活跃趋势 / 用户状态环+租户部门排行 / 待办与操作标签卡 + 右 360px 实用轨道：首屏快捷入口 / 通知公告 / 更新日志） -->
<template>
  <div ref="pageRef" class="console-page">
    <!-- 顶部身份与上下文条（~68px，冷蓝微晕轻质感） -->
    <section class="art-card hero-strip" data-test="console-hero">
      <div class="hero-identity">
        <ArtAvatar :src="userInfo.avatar" :name="displayName" :size="40" />
        <div class="hero-copy">
          <div class="hero-greeting-row">
            <h1 class="hero-greeting">{{ greetingText }}</h1>
            <span class="role-badge" :class="`role-badge--${roleBadge.tone}`">
              {{ $t(roleBadge.labelKey) }}
            </span>
            <div v-if="enabledModules.length" class="module-pills">
              <span v-for="mod in enabledModules" :key="mod.key" class="module-pill">
                <ArtSvgIcon :icon="mod.icon" class="module-pill__icon" />
                {{ mod.label }}
              </span>
            </div>
          </div>
          <p class="hero-meta tabular-nums">{{ heroSubline }}</p>
        </div>
      </div>

      <div class="hero-actions">
        <button
          type="button"
          class="status-pill"
          :class="{ 'is-alert': Number(overview.todoCount || 0) > 0 }"
          data-test="hero-todo-pill"
          @click="go('/system/flow-todo')"
        >
          <span class="status-pill__dot" aria-hidden="true"></span>
          <span class="tabular-nums">{{
            $t('pages.dashboard.console.heroTodoPill', { count: Number(overview.todoCount || 0) })
          }}</span>
        </button>

        <button
          type="button"
          class="status-pill"
          :class="{ 'is-info': totalUnreadCount > 0 }"
          data-test="hero-unread-pill"
          @click="go(unreadTargetPath)"
        >
          <span class="status-pill__dot" aria-hidden="true"></span>
          <span class="tabular-nums">{{
            $t('pages.dashboard.console.heroUnreadPill', { count: totalUnreadCount })
          }}</span>
        </button>

        <button
          type="button"
          class="hero-search-btn"
          data-test="hero-search-btn"
          @click="openGlobalSearch"
        >
          <ArtSvgIcon icon="ri:search-line" class="hero-search-btn__icon" />
          <span class="hero-search-btn__text">{{ $t('pages.dashboard.console.quickSearch') }}</span>
          <kbd class="hero-search-btn__kbd">⌘K</kbd>
        </button>
      </div>
    </section>

    <!-- 2:1 非对称主网格：左主画布（fluid）+ 右侧实用轨道（360px） -->
    <div class="console-grid">
      <!-- 左侧主画布 (~68%) -->
      <div class="console-main">
        <!-- Row 1: 4 语义上下文 KPI 瓦片 -->
        <div class="kpi-grid" data-test="console-kpi-grid">
          <div
            v-for="s in statTiles"
            :key="s.key"
            class="art-card stat-tile"
            :class="{ 'stat-tile--alert': s.alert }"
            :data-test="`kpi-tile-${s.key}`"
            @click="s.path && go(s.path)"
          >
            <div class="stat-top">
              <span class="stat-label">{{ s.label }}</span>
              <ArtKpiIcon :name="s.icon" :tint="s.color" class="stat-icon" />
            </div>

            <div class="stat-bottom">
              <div class="stat-count tabular-nums">
                <ElSkeleton v-if="overviewLoading" :rows="1" animated class="stat-skeleton" />
                <ArtCountTo v-else :target="Number(s.count || 0)" :duration="520" />
              </div>
              <ArtSvgIcon v-if="s.path" icon="ri:arrow-right-s-line" class="stat-arrow" />
            </div>

            <div class="stat-footer">
              <div class="stat-footer-row">
                <span class="stat-sub" :class="s.subClass">{{ s.subText }}</span>
                <span v-if="s.rateText" class="stat-rate tabular-nums">{{ s.rateText }}</span>
              </div>
              <div v-if="s.progress !== undefined" class="stat-progress" aria-hidden="true">
                <span class="stat-progress__bar" :style="{ width: `${s.progress}%` }"></span>
              </div>
            </div>
          </div>
        </div>

        <!-- Row 2: 近 7 天系统活跃趋势卡 -->
        <section
          class="art-card chart-card trend-card"
          v-loading="overviewLoading"
          data-test="console-trend-card"
        >
          <div class="card-head">
            <span class="card-title">{{ $t('pages.dashboard.console.activityTrendTitle') }}</span>
            <div v-if="!activityEmpty" class="trend-summary tabular-nums">
              <span class="trend-metric">
                <span class="metric-dot metric-dot--oper" aria-hidden="true"></span>
                <span class="trend-metric__label">{{
                  $t('pages.dashboard.console.todayOperLabel')
                }}</span>
                <strong class="trend-metric__val">{{ todayOperCount }}</strong>
              </span>
              <span class="trend-metric">
                <span class="metric-dot metric-dot--login" aria-hidden="true"></span>
                <span class="trend-metric__label">{{
                  $t('pages.dashboard.console.todayLoginLabel')
                }}</span>
                <strong class="trend-metric__val">{{ todayLoginCount }}</strong>
              </span>
            </div>
          </div>

          <ArtEmptyState
            v-if="activityEmpty"
            scene="empty-chart"
            size="compact"
            :description="$t('pages.dashboard.console.activityEmpty')"
          />
          <div v-show="!activityEmpty" ref="trendRef" class="trend-chart-box"></div>
        </section>

        <!-- Row 3: 分布双卡（等高 2 列：用户状态中空环+明细 | 租户/部门横向排名条） -->
        <div class="dist-grid">
          <!-- 左：用户状态分布 -->
          <section
            class="art-card chart-card dist-card"
            v-loading="overviewLoading"
            data-test="console-user-status-card"
          >
            <div class="card-head">
              <span class="card-title">{{ $t('pages.dashboard.console.userStatusChart') }}</span>
            </div>

            <ArtEmptyState
              v-if="pieEmpty"
              scene="empty-chart"
              size="compact"
              :description="$t('pages.dashboard.console.noData')"
            />
            <div v-show="!pieEmpty" class="donut-split">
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

              <ul class="donut-breakdown">
                <li
                  v-for="item in userStatusBreakdown"
                  :key="item.key"
                  class="donut-breakdown__item"
                >
                  <div class="donut-breakdown__top">
                    <span class="donut-breakdown__label">
                      <span
                        class="donut-breakdown__dot"
                        :style="{ backgroundColor: item.color }"
                        aria-hidden="true"
                      ></span>
                      {{ item.label }}
                    </span>
                    <span class="donut-breakdown__val tabular-nums">
                      <strong>{{ item.value }}</strong>
                      <span class="donut-breakdown__pct">{{ item.percent }}%</span>
                    </span>
                  </div>
                  <div class="donut-breakdown__track" aria-hidden="true">
                    <span
                      class="donut-breakdown__fill"
                      :style="{ width: `${item.percent}%`, backgroundColor: item.color }"
                    ></span>
                  </div>
                </li>
              </ul>
            </div>
          </section>

          <!-- 右：租户分布 / 部门人员分布（横向排名进度条，彻底消灭 28px 牙签柱） -->
          <section
            class="art-card chart-card dist-card"
            v-loading="overviewLoading"
            data-test="console-dist-card"
          >
            <div class="card-head">
              <span class="card-title">{{ distCardTitle }}</span>
              <div
                v-if="canToggleDist"
                class="seg-switch"
                role="tablist"
                data-test="dist-mode-switch"
              >
                <button
                  type="button"
                  role="tab"
                  class="seg-switch__btn"
                  :class="{ 'is-active': distMode === 'tenant' }"
                  :aria-selected="distMode === 'tenant'"
                  @click="distMode = 'tenant'"
                >
                  {{ $t('pages.dashboard.console.distTenantTab') }}
                </button>
                <button
                  type="button"
                  role="tab"
                  class="seg-switch__btn"
                  :class="{ 'is-active': distMode === 'dept' }"
                  :aria-selected="distMode === 'dept'"
                  @click="distMode = 'dept'"
                >
                  {{ $t('pages.dashboard.console.distDeptTab') }}
                </button>
              </div>
            </div>

            <ArtEmptyState
              v-if="distEmpty"
              scene="empty-chart"
              size="compact"
              :description="$t('pages.dashboard.console.noData')"
            />
            <ul v-else class="ranked-list" data-test="ranked-dist-list">
              <li v-for="bar in activeRankedBars" :key="bar.key" class="ranked-row">
                <div class="ranked-row__head">
                  <span class="ranked-row__name-wrap">
                    <span class="ranked-badge" :class="{ 'is-top': bar.rank <= 3 }">{{
                      bar.rank
                    }}</span>
                    <span class="ranked-row__name" :title="bar.name">{{ bar.name }}</span>
                  </span>
                  <span class="ranked-row__metric tabular-nums">
                    <strong>{{ bar.value }}</strong>
                    <span class="ranked-row__pct">{{ bar.sharePercent }}%</span>
                  </span>
                </div>
                <div class="ranked-track" aria-hidden="true">
                  <span
                    class="ranked-track__fill"
                    :class="{ 'is-primary': bar.rank === 1 }"
                    :style="{ width: `${bar.barPercent}%` }"
                  ></span>
                </div>
              </li>
            </ul>
          </section>
        </div>

        <!-- Row 4: 工作事务标签卡（我的待办 / 最近操作） -->
        <section
          class="art-card list-card queue-card"
          v-loading="queueTab === 'todo' ? todoLoading : overviewLoading"
          data-test="console-queue-card"
        >
          <div class="card-head">
            <div class="seg-switch seg-switch--lg" role="tablist">
              <button
                type="button"
                role="tab"
                class="seg-switch__btn"
                :class="{ 'is-active': queueTab === 'todo' }"
                :aria-selected="queueTab === 'todo'"
                data-test="queue-tab-todo"
                @click="queueTab = 'todo'"
              >
                <span>{{ $t('pages.dashboard.console.myTodo') }}</span>
                <span class="seg-count tabular-nums">{{ todoList.length }}</span>
              </button>
              <button
                type="button"
                role="tab"
                class="seg-switch__btn"
                :class="{ 'is-active': queueTab === 'ops' }"
                :aria-selected="queueTab === 'ops'"
                data-test="queue-tab-ops"
                @click="queueTab = 'ops'"
              >
                <span>{{ $t('pages.dashboard.console.recentOps') }}</span>
                <span class="seg-count tabular-nums">{{ recentOpsList.length }}</span>
              </button>
            </div>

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
            <ArtEmptyState
              v-if="!todoList.length"
              scene="empty-todo"
              size="compact"
              :description="$t('pages.dashboard.console.noTodo')"
            >
              <template v-if="todoEmptyAction" #actions>
                <ElButton
                  data-gate-action="query"
                  size="small"
                  plain
                  type="primary"
                  @click="go(todoEmptyAction.path)"
                >
                  {{ todoEmptyAction.label }}
                </ElButton>
              </template>
            </ArtEmptyState>
            <ul v-else class="queue-list" data-test="todo-list">
              <li v-for="item in todoList" :key="item.taskId" @click="go('/system/flow-todo')">
                <div class="queue-item__main">
                  <span class="queue-dot queue-dot--todo" aria-hidden="true"></span>
                  <span class="queue-item__title">{{ item.flowName }} · {{ item.nodeName }}</span>
                  <span v-if="item.businessId" class="mono-chip">#{{ item.businessId }}</span>
                </div>
                <span class="queue-item__meta tabular-nums">{{
                  fmtRelative(item.createTime)
                }}</span>
              </li>
            </ul>
          </template>

          <template v-else>
            <ArtEmptyState
              v-if="!recentOpsList.length"
              scene="empty-data"
              size="compact"
              :description="$t('pages.dashboard.console.noRecentOps')"
            />
            <ul v-else class="queue-list ops-list" data-test="recent-ops-list">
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

      <!-- 右侧实用轨道（360px，快捷入口直达首屏！） -->
      <aside class="console-rail">
        <!-- Top: 快捷入口 Launchpad（首屏可见！） -->
        <section class="art-card shortcuts-card" data-test="console-shortcuts-card">
          <div class="card-head">
            <span class="card-title">{{ $t('pages.dashboard.console.shortcuts') }}</span>
            <ElButton
              data-gate-action="edit"
              link
              type="primary"
              class="card-action-link"
              @click="openShortcutEditor"
            >
              {{ $t('pages.dashboard.console.edit') }}
            </ElButton>
          </div>
          <ArtEmptyState
            v-if="!shortcuts.length"
            scene="empty-data"
            size="compact"
            :description="$t('pages.dashboard.console.shortcutsEmpty')"
          />
          <div v-else class="quick-grid">
            <button
              v-for="q in shortcuts"
              :key="q.path"
              type="button"
              class="quick-item"
              @click="go(q.path)"
            >
              <span
                class="quick-badge"
                :style="{ '--badge-tint': shortcutMeta(q.path).tint }"
                aria-hidden="true"
              >
                <ArtSvgIcon :icon="shortcutMeta(q.path).icon" class="quick-icon" />
              </span>
              <span class="quick-name" :title="q.name">{{ q.name }}</span>
            </button>
          </div>
        </section>

        <!-- Middle: 通知公告卡 -->
        <section
          class="art-card list-card notice-card"
          v-loading="noticeLoading"
          data-test="console-notice-card"
        >
          <div class="card-head">
            <span class="card-title">
              {{ $t('pages.dashboard.console.notice') }}
              <span v-if="overview.noticeUnread" class="unread-pill tabular-nums">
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
          <ArtEmptyState
            v-if="!noticeList.length"
            scene="empty-notice"
            size="compact"
            :description="$t('pages.dashboard.console.noNotice')"
          >
            <template v-if="noticeEmptyAction" #actions>
              <ElButton
                data-gate-action="query"
                size="small"
                plain
                type="primary"
                @click="go(noticeEmptyAction.path)"
              >
                {{ noticeEmptyAction.label }}
              </ElButton>
            </template>
          </ArtEmptyState>
          <ul v-else class="notice-list" data-test="notice-list">
            <li v-for="n in noticeList" :key="n.id" @click="go('/system/my-notice')">
              <div class="notice-title-row">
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
              </div>
              <span class="notice-time tabular-nums">{{
                fmtRelative(n.releaseTime || n.createTime)
              }}</span>
            </li>
          </ul>
        </section>

        <!-- Bottom: 更新日志卡（保留全部 data-test="changelog-*" 契约） -->
        <ChangelogCard />
      </aside>
    </div>

    <!-- 快捷入口编辑弹窗 -->
    <ElDialog
      v-model="editorVisible"
      :title="$t('pages.dashboard.console.shortcutsDialogTitle')"
      width="min(560px, 94vw)"
      align-center
      :close-on-click-modal="false"
    >
      <p class="editor-tip">{{ $t('pages.dashboard.console.shortcutsDialogTip') }}</p>
      <ElCheckboxGroup v-model="selectedPaths" class="catalog-grid">
        <ElCheckbox v-for="c in reachableCatalog" :key="c.path" :value="c.path" :label="c.path">
          {{ c.name }}
        </ElCheckbox>
      </ElCheckboxGroup>
      <template #footer>
        <ElButton data-gate-ignore="shell" @click="editorVisible = false">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton data-gate-action="edit" type="primary" :loading="saving" @click="saveShortcuts">{{
          $t('pages.dashboard.console.save')
        }}</ElButton>
      </template>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import ArtAvatar from '@/components/core/base/art-avatar/index.vue'
  import ArtCountTo from '@/components/core/text-effect/art-count-to/index.vue'
  import ArtKpiIcon, { type KpiIconName } from '@/components/core/base/art-kpi-icon/index.vue'
  import { echarts } from '@/plugins/echarts'
  import { fetchFlowMyTodo, fetchMyNoticePage, fetchTenantList } from '@/api/system-manage'
  import {
    fetchWorkbenchOverview,
    fetchWorkbenchShortcuts,
    saveWorkbenchShortcuts,
    type WorkbenchActivityDay,
    type WorkbenchChartItem,
    type WorkbenchLastLogin,
    type WorkbenchRecentOp
  } from '@/api/workbench'
  import { useSettingStore } from '@/store/modules/setting'
  import { useUserStore } from '@/store/modules/user'
  import { useMessageStore } from '@/store/modules/message'
  import { isAiRuntimeOn, isGisRuntimeOn, isTrackRuntimeOn } from '@/modules/flags'
  import mittBus from '@/utils/sys/mittBus'
  import { useI18n } from 'vue-i18n'
  import ChangelogCard from './ChangelogCard.vue'
  import {
    buildRankedBars,
    calcAvgUsersPerDept,
    formatLastLoginMeta,
    formatRelativeTime,
    formatTodayDate,
    getGreetingKey,
    getHttpMethodTone,
    getUserStatusColor,
    isOperLogSuccess,
    normalizeUserStatus,
    resolveRoleBadge
  } from './workbenchUtils'

  defineOptions({ name: 'Console' })

  const { t, locale } = useI18n()
  const router = useRouter()
  const go = (path: string) => router.push(path)

  const { isDark } = storeToRefs(useSettingStore())
  const userStore = useUserStore()
  const messageStore = useMessageStore()
  const userInfo = computed(() => userStore.info || {})

  // ===== 顶部身份语境条 =====
  const displayName = computed(
    () =>
      userInfo.value.nickName || userInfo.value.userName || t('pages.dashboard.console.defaultUser')
  )
  const greetingText = computed(() =>
    t(getGreetingKey(new Date().getHours()), { name: displayName.value })
  )
  const roleBadge = computed(() => resolveRoleBadge(userInfo.value.roles))
  const enabledModules = computed(() => {
    const mods: Array<{ key: string; label: string; icon: string }> = []
    if (isAiRuntimeOn(userInfo.value)) {
      mods.push({
        key: 'ai',
        label: t('pages.dashboard.console.moduleAi'),
        icon: 'ri:robot-2-line'
      })
    }
    if (isGisRuntimeOn(userInfo.value)) {
      mods.push({
        key: 'gis',
        label: t('pages.dashboard.console.moduleGis'),
        icon: 'ri:earth-line'
      })
    }
    if (isTrackRuntimeOn(userInfo.value)) {
      mods.push({
        key: 'track',
        label: t('pages.dashboard.console.moduleTrack'),
        icon: 'ri:line-chart-line'
      })
    }
    return mods
  })

  const openGlobalSearch = () => {
    mittBus.emit('openSearchDialog')
  }

  // ===== 路由可达性检查 =====
  const canOpen = (path: string) =>
    router.resolve(path).matched.some((r) => r.name && r.name !== 'Exception404')

  // ===== 快捷入口候选目录（含核心模块 + AI / GIS / 埋点 / 流程中心 / 站内信 / 节假日）=====
  const CATALOG = computed(() => [
    { name: t('pages.dashboard.console.catalog.user'), path: '/system/user' },
    { name: t('pages.dashboard.console.catalog.role'), path: '/system/role' },
    { name: t('pages.dashboard.console.catalog.menu'), path: '/system/menu' },
    { name: t('pages.dashboard.console.catalog.dept'), path: '/system/dept' },
    { name: t('pages.dashboard.console.catalog.post'), path: '/system/post' },
    { name: t('pages.dashboard.console.catalog.dict'), path: '/system/dict' },
    { name: t('pages.dashboard.console.catalog.param'), path: '/system/param' },
    { name: t('pages.dashboard.console.catalog.tenant'), path: '/saas/tenant' },
    { name: t('pages.dashboard.console.catalog.notice'), path: '/system/notice' },
    { name: t('pages.dashboard.console.catalog.myNotice'), path: '/system/my-notice' },
    { name: t('pages.dashboard.console.catalog.message'), path: '/system/message' },
    { name: t('pages.dashboard.console.catalog.flowTodo'), path: '/system/flow-todo' },
    { name: t('pages.dashboard.console.catalog.flowCenter'), path: '/system/flow-center' },
    { name: t('pages.dashboard.console.catalog.holiday'), path: '/system/holiday' },
    { name: t('pages.dashboard.console.catalog.codegen'), path: '/system/gen' },
    { name: t('pages.dashboard.console.catalog.job'), path: '/system/job' },
    { name: t('pages.dashboard.console.catalog.report'), path: '/system/report' },
    { name: t('pages.dashboard.console.catalog.aiAssistant'), path: '/ai/assistant' },
    { name: t('pages.dashboard.console.catalog.gisWorkspace'), path: '/gis/workspace' },
    { name: t('pages.dashboard.console.catalog.trackOverview'), path: '/track/overview' },
    { name: t('pages.dashboard.console.catalog.helpDoc'), path: '/system/help-doc' },
    { name: t('pages.dashboard.console.catalog.changelog'), path: '/system/changelog' }
  ])
  const DEFAULT_PATHS = [
    '/system/user',
    '/system/role',
    '/system/menu',
    '/system/dict',
    '/system/notice',
    '/system/changelog'
  ]

  const SHORTCUT_META: Record<string, { icon: string; tint: string }> = {
    '/system/user': { icon: 'ri:user-3-line', tint: '#2B5AE0' },
    '/system/role': { icon: 'ri:shield-keyhole-line', tint: '#D97706' },
    '/system/menu': { icon: 'ri:menu-line', tint: '#4F46E5' },
    '/system/dept': { icon: 'ri:building-line', tint: '#0E7A56' },
    '/system/post': { icon: 'ri:user-settings-line', tint: '#0F766E' },
    '/system/dict': { icon: 'ri:book-2-line', tint: '#0284C7' },
    '/system/param': { icon: 'ri:settings-3-line', tint: '#475569' },
    '/saas/tenant': { icon: 'ri:community-line', tint: '#2B5AE0' },
    '/system/notice': { icon: 'ri:notification-2-line', tint: '#EA580C' },
    '/system/my-notice': { icon: 'ri:mail-open-line', tint: '#2B5AE0' },
    '/system/message': { icon: 'ri:message-3-line', tint: '#4F46E5' },
    '/system/flow-todo': { icon: 'ri:task-line', tint: '#D97706' },
    '/system/flow-center': { icon: 'ri:git-branch-line', tint: '#0E7A56' },
    '/system/holiday': { icon: 'ri:calendar-line', tint: '#0284C7' },
    '/system/gen': { icon: 'ri:code-box-line', tint: '#475569' },
    '/system/job': { icon: 'ri:timer-line', tint: '#B45309' },
    '/system/report': { icon: 'ri:bar-chart-2-line', tint: '#0284C7' },
    '/ai/assistant': { icon: 'ri:chat-ai-line', tint: '#7C3AED' },
    '/gis/workspace': { icon: 'ri:map-2-line', tint: '#0D9488' },
    '/track/overview': { icon: 'ri:line-chart-line', tint: '#0284C7' },
    '/system/help-doc': { icon: 'ri:question-line', tint: '#475569' },
    '/system/changelog': { icon: 'ri:history-line', tint: '#6366F1' }
  }
  const shortcutMeta = (path: string) =>
    SHORTCUT_META[path] || { icon: 'ri:apps-2-line', tint: '#2B5AE0' }

  const fmtRelative = (raw?: string) => formatRelativeTime(raw, t)

  // ===== 概览与 Tier-2 聚合数据 =====
  const overview = reactive<{
    userCount: number
    deptCount: number
    roleCount: number
    todoCount: number
    noticeUnread: number
    todayLoginCount: number | null
    todayOperCount: number | null
    myLastLogin: WorkbenchLastLogin | null
  }>({
    userCount: 0,
    deptCount: 0,
    roleCount: 0,
    todoCount: 0,
    noticeUnread: 0,
    todayLoginCount: null,
    todayOperCount: null,
    myLastLogin: null
  })

  const userStatusRaw = ref<WorkbenchChartItem[]>([])
  const tenantRaw = ref<WorkbenchChartItem[]>([])
  const deptRaw = ref<WorkbenchChartItem[]>([])
  const hasTenantField = ref(false)
  const hasDeptField = ref(false)
  const activityData = ref<WorkbenchActivityDay[]>([])
  const recentOpsList = ref<WorkbenchRecentOp[]>([])

  const heroSubline = computed(() => {
    const loginLine = formatLastLoginMeta(
      overview.myLastLogin,
      t('pages.dashboard.console.lastLoginPrefix')
    )
    return loginLine || formatTodayDate(locale.value)
  })

  const totalUnreadCount = computed(
    () => Number(overview.noticeUnread || 0) + Number(messageStore.unreadCount || 0)
  )

  const unreadTargetPath = computed(() => {
    if (Number(overview.noticeUnread || 0) > 0) return '/system/my-notice'
    if (Number(messageStore.unreadCount || 0) > 0 && canOpen('/system/message')) {
      return '/system/message'
    }
    return '/system/my-notice'
  })

  // ===== 用户状态语义规范化（KPI 启用率条 + 中空环形图 + 右侧明细共源）=====
  const userStatusNorm = computed(() => normalizeUserStatus(userStatusRaw.value))
  const pieEmpty = computed(() => userStatusNorm.value.slices.length === 0)

  const formatUserStatusLabel = (
    kind: 'enabled' | 'disabled' | 'other',
    rawName: string
  ): string => {
    if (kind === 'enabled') return t('pages.system.user.status.enabled')
    if (kind === 'disabled') return t('pages.system.user.status.disabled')
    return rawName
  }

  const userStatusBreakdown = computed(() =>
    userStatusNorm.value.breakdown.map((item) => ({
      ...item,
      label: formatUserStatusLabel(item.kind, item.rawName),
      color: getUserStatusColor(item.kind, isDark.value)
    }))
  )

  // ===== 4 个语义上下文 KPI 瓦片 =====
  const todayOperCount = computed(() => {
    if (overview.todayOperCount != null) return Number(overview.todayOperCount)
    const last = activityData.value[activityData.value.length - 1]
    return Number(last?.operCount || 0)
  })
  const todayLoginCount = computed(() => {
    if (overview.todayLoginCount != null) return Number(overview.todayLoginCount)
    const last = activityData.value[activityData.value.length - 1]
    return Number(last?.loginCount || 0)
  })

  const statTiles = computed<
    Array<{
      key: string
      label: string
      count: number
      path: string
      color: string
      icon: KpiIconName
      subText: string
      subClass?: string
      rateText?: string
      progress?: number
      alert?: boolean
    }>
  >(() => {
    const todoNum = Number(overview.todoCount || 0)
    const avgDept = calcAvgUsersPerDept(overview.userCount, overview.deptCount)
    const hasStatus = userStatusNorm.value.total > 0
    return [
      {
        key: 'user',
        label: t('pages.dashboard.console.statUserCount'),
        count: overview.userCount,
        path: '/system/user',
        color: 'var(--el-color-primary)',
        icon: 'users',
        subText: hasStatus
          ? t('pages.dashboard.console.kpiUserSummary', {
              enabled: userStatusNorm.value.enabled,
              disabled: userStatusNorm.value.disabled
            })
          : t('pages.dashboard.console.kpiUserSummary', {
              enabled: overview.userCount,
              disabled: 0
            }),
        rateText: hasStatus ? `${userStatusNorm.value.activeRate}%` : undefined,
        progress: hasStatus ? userStatusNorm.value.activeRate : overview.userCount > 0 ? 100 : 0
      },
      {
        key: 'dept',
        label: t('pages.dashboard.console.statDeptCount'),
        count: overview.deptCount,
        path: '/system/dept',
        color: 'var(--el-color-success)',
        icon: 'dept',
        subText: avgDept
          ? t('pages.dashboard.console.kpiDeptAvg', { avg: avgDept })
          : t('pages.dashboard.console.kpiOrgStructure')
      },
      {
        key: 'role',
        label: t('pages.dashboard.console.statRoleCount'),
        count: overview.roleCount,
        path: '/system/role',
        color: isDark.value ? '#818CF8' : '#4F46E5',
        icon: 'role',
        subText:
          todayOperCount.value > 0
            ? t('pages.dashboard.console.kpiTodayOper', { count: todayOperCount.value })
            : t('pages.dashboard.console.kpiRolePerm')
      },
      {
        key: 'todo',
        label: t('pages.dashboard.console.myTodo'),
        count: todoNum,
        path: '/system/flow-todo',
        color:
          todoNum === 0
            ? 'var(--art-gray-500)'
            : todoNum >= 10
              ? 'var(--el-color-danger)'
              : 'var(--el-color-warning)',
        icon: 'todo',
        subText:
          todoNum > 0
            ? t('pages.dashboard.console.kpiTodoPending')
            : t('pages.dashboard.console.kpiTodoCalm'),
        subClass: todoNum > 0 ? 'stat-sub--alert' : 'stat-sub--calm',
        alert: todoNum > 0
      }
    ]
  })

  // ===== 7 天活跃趋势 ECharts =====
  const pageRef = ref<HTMLElement>()
  const trendRef = ref<HTMLElement>()
  const pieRef = ref<HTMLElement>()
  let trendChart: echarts.ECharts | null = null
  let pieChart: echarts.ECharts | null = null
  let resizeObserver: ResizeObserver | null = null

  const activityEmpty = computed(
    () =>
      activityData.value.length === 0 ||
      !activityData.value.some(
        (d) => Number(d?.loginCount || 0) > 0 || Number(d?.operCount || 0) > 0
      )
  )

  const buildTooltip = (trigger: 'item' | 'axis') => ({
    trigger,
    backgroundColor: isDark.value ? '#1E2330' : '#FFFFFF',
    borderColor: isDark.value ? 'rgba(255, 255, 255, 0.12)' : '#E5E9F0',
    borderWidth: 1,
    padding: [8, 12],
    textStyle: { color: isDark.value ? '#F1F5F9' : '#1D2129', fontSize: 12.5 },
    ...(trigger === 'axis'
      ? {
          axisPointer: {
            type: 'line',
            lineStyle: {
              color: isDark.value ? 'rgba(148, 163, 184, 0.35)' : 'rgba(100, 116, 139, 0.28)',
              type: 'dashed'
            }
          }
        }
      : { formatter: '{b}: {c} ({d}%)' })
  })

  const renderTrend = () => {
    if (!trendRef.value || activityEmpty.value) return
    if (!trendChart) trendChart = echarts.init(trendRef.value)

    const axisText = isDark.value ? '#94A3B8' : '#5C667A'
    const axisLineColor = isDark.value ? 'rgba(255, 255, 255, 0.08)' : '#E5E9F0'
    const splitLine = isDark.value ? 'rgba(255, 255, 255, 0.06)' : '#EDF0F5'
    const primary = isDark.value ? '#5B8AF9' : '#2B5AE0'
    const emerald = isDark.value ? '#34D399' : '#0E9F6E'
    const operValues = activityData.value.map((d) => Number(d.operCount || 0))
    const loginValues = activityData.value.map((d) => Number(d.loginCount || 0))
    const activePoints = activityData.value.filter(
      (d) => Number(d.operCount || 0) > 0 || Number(d.loginCount || 0) > 0
    ).length
    const showPointDots = activePoints <= 2

    trendChart.setOption(
      {
        tooltip: buildTooltip('axis'),
        grid: { left: 36, right: 16, top: 18, bottom: 26 },
        xAxis: {
          type: 'category',
          boundaryGap: false,
          data: activityData.value.map((d) => String(d.date || '').slice(5)),
          axisLine: { lineStyle: { color: axisLineColor } },
          axisTick: { show: false },
          axisLabel: { color: axisText, fontSize: 11.5, margin: 10 }
        },
        yAxis: {
          type: 'value',
          minInterval: 1,
          splitNumber: 4,
          axisLine: { show: false },
          axisTick: { show: false },
          splitLine: { lineStyle: { type: 'dashed', color: splitLine } },
          axisLabel: { color: axisText, fontSize: 11.5 }
        },
        series: [
          {
            name: t('pages.dashboard.console.seriesOper'),
            type: 'line',
            smooth: 0.35,
            showSymbol: showPointDots,
            symbol: 'circle',
            symbolSize: 6,
            lineStyle: { width: 2.2, color: primary },
            itemStyle: { color: primary },
            areaStyle: {
              color: {
                type: 'linear',
                x: 0,
                y: 0,
                x2: 0,
                y2: 1,
                colorStops: [
                  {
                    offset: 0,
                    color: isDark.value ? 'rgba(91, 138, 249, 0.24)' : 'rgba(43, 90, 224, 0.16)'
                  },
                  {
                    offset: 1,
                    color: isDark.value ? 'rgba(91, 138, 249, 0.01)' : 'rgba(43, 90, 224, 0.01)'
                  }
                ]
              }
            },
            data: operValues
          },
          {
            name: t('pages.dashboard.console.seriesLogin'),
            type: 'line',
            smooth: 0.35,
            showSymbol: showPointDots,
            symbol: 'circle',
            symbolSize: 6,
            lineStyle: { width: 2, color: emerald },
            itemStyle: { color: emerald },
            areaStyle: {
              color: {
                type: 'linear',
                x: 0,
                y: 0,
                x2: 0,
                y2: 1,
                colorStops: [
                  {
                    offset: 0,
                    color: isDark.value ? 'rgba(52, 211, 153, 0.16)' : 'rgba(14, 159, 110, 0.11)'
                  },
                  {
                    offset: 1,
                    color: isDark.value ? 'rgba(52, 211, 153, 0.00)' : 'rgba(14, 159, 110, 0.00)'
                  }
                ]
              }
            },
            data: loginValues
          }
        ]
      },
      true
    )
  }

  const renderPie = () => {
    if (!pieRef.value || pieEmpty.value) return
    if (!pieChart) pieChart = echarts.init(pieRef.value)

    const borderColor = isDark.value ? '#141720' : '#FFFFFF'
    const slices = userStatusNorm.value.slices
    const multi = slices.length > 1

    pieChart.setOption(
      {
        tooltip: buildTooltip('item'),
        series: [
          {
            type: 'pie',
            radius: ['70%', '90%'],
            center: ['50%', '50%'],
            padAngle: multi ? 3 : 0,
            avoidLabelOverlap: false,
            label: { show: false },
            labelLine: { show: false },
            emphasis: { scale: true, scaleSize: 3 },
            itemStyle: {
              borderColor,
              borderWidth: multi ? 2 : 0,
              borderRadius: multi ? 5 : 0
            },
            data: slices.map((s) => ({
              name: formatUserStatusLabel(s.kind, s.rawName),
              value: s.value,
              itemStyle: { color: getUserStatusColor(s.kind, isDark.value) }
            }))
          }
        ]
      },
      true
    )
  }

  const resizeCharts = () => {
    trendChart?.resize()
    pieChart?.resize()
  }

  // ===== 租户 / 部门分布（横向排名进度条 + 超管切换）=====
  const distMode = ref<'tenant' | 'dept'>('tenant')
  const canToggleDist = computed(() => hasTenantField.value && hasDeptField.value)

  const formatTenantLabel = (item: WorkbenchChartItem): WorkbenchChartItem => {
    const raw = String(item?.name ?? '').trim()
    if (raw === '000000' || (locale.value === 'en' && raw === '平台租户')) {
      return { ...item, name: t('pages.dashboard.console.platformTenant') }
    }
    return item
  }

  const activeRankedBars = computed(() => {
    if (distMode.value === 'tenant' && hasTenantField.value) {
      return buildRankedBars(tenantRaw.value.map(formatTenantLabel), 6)
    }
    return buildRankedBars(deptRaw.value, 6)
  })

  const distEmpty = computed(() => activeRankedBars.value.length === 0)
  const distCardTitle = computed(() =>
    distMode.value === 'tenant' && hasTenantField.value
      ? t('pages.dashboard.console.tenantDistTitle')
      : t('pages.dashboard.console.deptUserChart')
  )

  // ===== 工作事务标签卡（待办 / 最近操作）=====
  const queueTab = ref<'todo' | 'ops'>('todo')
  const todoList = ref<any[]>([])
  const todoLoading = ref(false)
  const noticeList = ref<any[]>([])
  const noticeLoading = ref(false)
  const overviewLoading = ref(true)

  const queueViewAllPath = computed(() => {
    if (queueTab.value === 'todo') return '/system/flow-todo'
    return canOpen('/system/log') ? '/system/log' : ''
  })

  const todoEmptyAction = computed(() => {
    if (canOpen('/system/flow-center')) {
      return { path: '/system/flow-center', label: t('pages.dashboard.console.goFlowCenter') }
    }
    if (canOpen('/system/flow-todo')) {
      return { path: '/system/flow-todo', label: t('pages.dashboard.console.goFlowTodo') }
    }
    return null
  })

  const noticeEmptyAction = computed(() => {
    if (canOpen('/system/notice')) {
      return { path: '/system/notice', label: t('pages.dashboard.console.goPublishNotice') }
    }
    if (canOpen('/system/my-notice')) {
      return { path: '/system/my-notice', label: t('pages.dashboard.console.goViewNotice') }
    }
    return null
  })

  /** 租户名称反查：后端返回纯数字编号（如 000000）时补名称，失败保留编号 */
  const isTenantCode = (v: unknown) => /^\d+$/.test(String(v ?? ''))
  const withTenantNames = async (rows: WorkbenchChartItem[]): Promise<WorkbenchChartItem[]> => {
    if (!rows.length) return rows
    const platform = (r: WorkbenchChartItem) =>
      String(r.name) === '000000' ? { ...r, name: t('pages.dashboard.console.platformTenant') } : r
    if (!rows.some((r) => isTenantCode(r.name))) return rows
    try {
      const tenants = (await fetchTenantList()) || []
      const names = new Map<string, string>()
      for (const item of tenants) {
        if (!item?.tenantName) continue
        for (const k of [item.tenantId, item.tenantCode]) {
          if (k != null) names.set(String(k), item.tenantName)
        }
      }
      return rows.map((r) =>
        isTenantCode(r.name) ? platform({ ...r, name: names.get(String(r.name)) ?? r.name }) : r
      )
    } catch {
      return rows.map(platform)
    }
  }

  const loadOverview = async () => {
    overviewLoading.value = true
    try {
      const d = (await fetchWorkbenchOverview()) || {}
      overview.userCount = Number(d.userCount ?? 0)
      overview.deptCount = Number(d.deptCount ?? 0)
      overview.roleCount = Number(d.roleCount ?? 0)
      overview.todoCount = Number(d.todoCount ?? 0)
      overview.noticeUnread = Number(d.noticeUnread ?? 0)
      overview.todayLoginCount = d.todayLoginCount != null ? Number(d.todayLoginCount) : null
      overview.todayOperCount = d.todayOperCount != null ? Number(d.todayOperCount) : null
      overview.myLastLogin = d.myLastLogin ?? null

      const charts = d.charts || {}
      userStatusRaw.value = Array.isArray(charts.userStatus) ? charts.userStatus : []
      activityData.value = Array.isArray(charts.activity7d) ? charts.activity7d : []
      recentOpsList.value = Array.isArray(d.myRecentOps) ? d.myRecentOps.slice(0, 6) : []

      hasTenantField.value = Object.prototype.hasOwnProperty.call(charts, 'tenantUser')
      hasDeptField.value = Object.prototype.hasOwnProperty.call(charts, 'deptUser')
      tenantRaw.value = hasTenantField.value
        ? await withTenantNames(Array.isArray(charts.tenantUser) ? charts.tenantUser : [])
        : []
      deptRaw.value = Array.isArray(charts.deptUser) ? charts.deptUser : []

      if (!hasTenantField.value) {
        distMode.value = 'dept'
      } else if (tenantRaw.value.length === 0 && deptRaw.value.length > 0) {
        distMode.value = 'dept'
      } else {
        distMode.value = 'tenant'
      }

      await nextTick()
      if (!activityEmpty.value) renderTrend()
      if (!pieEmpty.value) renderPie()
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      overviewLoading.value = false
    }
  }

  watch([isDark, locale], () => {
    if (!activityEmpty.value) renderTrend()
    if (!pieEmpty.value) renderPie()
  })

  const loadTodo = async () => {
    todoLoading.value = true
    try {
      todoList.value = ((await fetchFlowMyTodo()) || []).slice(0, 6)
    } catch {
      todoList.value = []
    } finally {
      todoLoading.value = false
    }
  }

  const loadNotice = async () => {
    noticeLoading.value = true
    try {
      const resp: any = await fetchMyNoticePage({ pageNum: 1, pageSize: 5 })
      noticeList.value = resp?.records ?? []
    } catch {
      noticeList.value = []
    } finally {
      noticeLoading.value = false
    }
  }

  // ===== 快捷入口 =====
  const shortcuts = ref<Array<{ name: string; path: string }>>([])
  const savedShortcutPaths = ref<string[]>(DEFAULT_PATHS)
  const editorVisible = ref(false)
  const selectedPaths = ref<string[]>([])
  const saving = ref(false)

  const reachableCatalog = computed(() => CATALOG.value.filter((c) => canOpen(c.path)))

  const applyShortcuts = (paths: string[]) => {
    savedShortcutPaths.value = paths
    shortcuts.value = reachableCatalog.value.filter((c) => paths.includes(c.path))
  }

  // 切换中英文时自动同步快捷入口译文
  watch(locale, () => {
    applyShortcuts(savedShortcutPaths.value)
  })

  const loadShortcuts = async () => {
    let paths = DEFAULT_PATHS
    try {
      const json = await fetchWorkbenchShortcuts()
      if (json) {
        paths = (JSON.parse(json) as Array<{ path: string }>).map((s) => s.path)
      }
    } catch {
      paths = DEFAULT_PATHS
    }
    applyShortcuts(paths)
  }

  const openShortcutEditor = () => {
    selectedPaths.value = shortcuts.value.map((s) => s.path)
    editorVisible.value = true
  }

  const saveShortcuts = async () => {
    saving.value = true
    try {
      const list = reachableCatalog.value.filter((c) => selectedPaths.value.includes(c.path))
      await saveWorkbenchShortcuts(JSON.stringify(list))
      savedShortcutPaths.value = list.map((s) => s.path)
      shortcuts.value = list
      editorVisible.value = false
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      saving.value = false
    }
  }

  onMounted(() => {
    loadOverview()
    loadTodo()
    loadNotice()
    loadShortcuts()
    window.addEventListener('resize', resizeCharts)
    if (typeof ResizeObserver !== 'undefined' && pageRef.value) {
      resizeObserver = new ResizeObserver(() => resizeCharts())
      resizeObserver.observe(pageRef.value)
    }
  })

  onActivated(() => {
    window.addEventListener('resize', resizeCharts)
    nextTick(resizeCharts)
  })

  onDeactivated(() => {
    editorVisible.value = false
    window.removeEventListener('resize', resizeCharts)
  })

  onUnmounted(() => {
    window.removeEventListener('resize', resizeCharts)
    resizeObserver?.disconnect()
    resizeObserver = null
    trendChart?.dispose()
    pieChart?.dispose()
    trendChart = null
    pieChart = null
  })
</script>

<style lang="scss" scoped>
  .console-page {
    display: flex;
    flex-direction: column;
    gap: 16px;
    width: 100%;
    max-width: 1560px;
    margin-inline: auto;

    // 卡片公共头部与标题节奏
    .card-title {
      display: inline-flex;
      gap: 6px;
      align-items: center;
      font-size: 14.5px;
      font-weight: 600;
      color: var(--art-gray-900);
      letter-spacing: -0.01em;
    }

    .card-head {
      display: flex;
      flex-shrink: 0;
      gap: 8px;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 12px;
    }

    .card-action-link {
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
    }

    // ===== 顶部身份语境条（~68px）=====
    .hero-strip {
      display: flex;
      flex-wrap: wrap;
      gap: 12px 16px;
      align-items: center;
      justify-content: space-between;
      padding: 13px 18px;
      background: linear-gradient(
        110deg,
        color-mix(in srgb, var(--el-color-primary) 5.5%, var(--default-box-color)) 0%,
        var(--default-box-color) 46%,
        var(--default-box-color) 100%
      );
      border-radius: 10px !important;
    }

    .hero-identity {
      display: flex;
      gap: 12px;
      align-items: center;
      min-width: 0;
    }

    .hero-copy {
      display: flex;
      flex-direction: column;
      gap: 3px;
      min-width: 0;
    }

    .hero-greeting-row {
      display: flex;
      flex-wrap: wrap;
      gap: 6px 8px;
      align-items: center;
    }

    .hero-greeting {
      margin: 0;
      font-size: 15.5px;
      font-weight: 600;
      line-height: 1.3;
      color: var(--art-gray-900);
      letter-spacing: -0.015em;
    }

    .role-badge {
      display: inline-flex;
      align-items: center;
      height: 20px;
      padding: 0 8px;
      font-size: 11px;
      font-weight: 600;
      line-height: 1;
      border-radius: 999px;

      &--super {
        color: var(--art-primary-text);
        background: color-mix(in srgb, var(--el-color-primary) 11%, transparent);
        border: 1px solid color-mix(in srgb, var(--el-color-primary) 22%, transparent);
      }

      &--admin {
        color: var(--el-color-success);
        background: color-mix(in srgb, var(--el-color-success) 11%, transparent);
        border: 1px solid color-mix(in srgb, var(--el-color-success) 22%, transparent);
      }

      &--member {
        color: var(--art-gray-600);
        background: var(--art-surface-subtle);
        border: 1px solid var(--default-border);
      }
    }

    .module-pills {
      display: inline-flex;
      flex-wrap: wrap;
      gap: 5px;
      align-items: center;
    }

    .module-pill {
      display: inline-flex;
      gap: 3px;
      align-items: center;
      height: 20px;
      padding: 0 7px;
      font-size: 11px;
      font-weight: 500;
      color: var(--art-gray-600);
      background: var(--art-surface-subtle);
      border: 1px solid var(--default-border);
      border-radius: 999px;

      &__icon {
        font-size: 11px;
        color: var(--art-primary-text);
      }
    }

    .hero-meta {
      margin: 0;
      overflow: hidden;
      font-size: 12px;
      line-height: 1.4;
      color: var(--art-gray-500);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .hero-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
    }

    .status-pill {
      display: inline-flex;
      gap: 6px;
      align-items: center;
      height: 30px;
      padding: 0 10px;
      font-size: 12.5px;
      font-weight: 500;
      color: var(--art-gray-600);
      cursor: pointer;
      background: var(--art-surface-subtle);
      border: 1px solid var(--default-border);
      border-radius: 999px;
      transition:
        border-color 0.15s ease,
        background-color 0.15s ease,
        color 0.15s ease;

      &:hover {
        color: var(--art-gray-900);
        border-color: color-mix(in srgb, var(--el-color-primary) 34%, var(--default-border));
      }

      &:focus-visible {
        outline: 2px solid var(--el-color-primary);
        outline-offset: 2px;
      }

      &__dot {
        width: 6px;
        height: 6px;
        background: var(--art-gray-400);
        border-radius: 999px;
      }

      &.is-alert {
        color: var(--el-color-warning);
        background: color-mix(in srgb, var(--el-color-warning) 9%, var(--default-box-color));
        border-color: color-mix(in srgb, var(--el-color-warning) 28%, transparent);

        .status-pill__dot {
          background: var(--el-color-warning);
        }
      }

      &.is-info {
        color: var(--art-primary-text);
        background: color-mix(in srgb, var(--el-color-primary) 9%, var(--default-box-color));
        border-color: color-mix(in srgb, var(--el-color-primary) 26%, transparent);

        .status-pill__dot {
          background: var(--el-color-primary);
        }
      }
    }

    .hero-search-btn {
      display: inline-flex;
      gap: 7px;
      align-items: center;
      height: 30px;
      padding: 0 10px;
      font-size: 12.5px;
      font-weight: 500;
      color: var(--art-gray-600);
      cursor: pointer;
      background: var(--default-box-color);
      border: 1px solid var(--default-border);
      border-radius: 7px;
      box-shadow: var(--art-shadow-xs);
      transition:
        border-color 0.15s ease,
        color 0.15s ease,
        background-color 0.15s ease;

      &:hover {
        color: var(--art-gray-900);
        background: var(--art-surface-subtle);
        border-color: color-mix(in srgb, var(--el-color-primary) 36%, var(--default-border));
      }

      &:focus-visible {
        outline: 2px solid var(--el-color-primary);
        outline-offset: 2px;
      }

      &__icon {
        font-size: 14px;
        color: var(--art-gray-500);
      }

      &__kbd {
        padding: 1px 5px;
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        font-size: 11px;
        font-weight: 600;
        line-height: 1.3;
        color: var(--art-gray-500);
        background: var(--art-surface-subtle);
        border: 1px solid var(--default-border);
        border-radius: 4px;
      }
    }

    // ===== 2:1 非对称主网格 =====
    .console-grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 360px;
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

    // ===== Row 1: 4 语义上下文 KPI 瓦片 =====
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 14px;

      @media (width < 768px) {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 12px;
      }
    }

    .stat-tile {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      min-width: 0;
      padding: 15px 16px 13px;
      cursor: pointer;
      border-radius: 10px !important;
      transition:
        transform 0.2s cubic-bezier(0.16, 1, 0.3, 1),
        border-color 0.2s ease,
        box-shadow 0.2s ease;

      &--alert {
        border-color: color-mix(
          in srgb,
          var(--el-color-warning) 36%,
          var(--art-card-border)
        ) !important;
      }

      &:hover {
        border-color: color-mix(in srgb, var(--el-color-primary) 36%, #cbd5e1) !important;
        box-shadow: var(--art-card-shadow-hover) !important;
        transform: translateY(-1px);

        :deep(.art-kpi-icon) {
          transform: scale(1.04);
        }

        .stat-arrow {
          color: var(--art-primary-text);
          opacity: 1;
          transform: translateX(3px);
        }
      }

      .stat-top {
        display: flex;
        gap: 8px;
        align-items: center;
        justify-content: space-between;
      }

      .stat-icon {
        width: 34px;
        height: 34px;

        :deep(.art-kpi-icon__svg) {
          width: 18px;
          height: 18px;
        }
      }

      .stat-label {
        font-size: 13px;
        font-weight: 500;
        color: var(--art-gray-500);
      }

      .stat-bottom {
        display: flex;
        gap: 8px;
        align-items: baseline;
        justify-content: space-between;
        margin-top: 8px;
      }

      .stat-count {
        font-size: 28px;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        line-height: 1.15;
        color: var(--art-gray-900);
        letter-spacing: -0.025em;
      }

      .stat-skeleton {
        width: 64px;
      }

      .stat-arrow {
        font-size: 16px;
        color: var(--art-gray-500);
        opacity: 0.65;
        transition:
          transform 0.18s cubic-bezier(0.16, 1, 0.3, 1),
          opacity 0.18s ease,
          color 0.18s ease;
      }

      .stat-footer {
        display: flex;
        flex-direction: column;
        gap: 6px;
        padding-top: 10px;
        margin-top: 10px;
        border-top: 1px solid var(--default-border);
      }

      .stat-footer-row {
        display: flex;
        gap: 6px;
        align-items: center;
        justify-content: space-between;
        min-width: 0;
      }

      .stat-sub {
        overflow: hidden;
        font-size: 12px;
        font-variant-numeric: tabular-nums;
        line-height: 1.3;
        color: var(--art-gray-500);
        text-overflow: ellipsis;
        white-space: nowrap;

        &--alert {
          font-weight: 600;
          color: var(--el-color-warning);
        }

        &--calm {
          color: var(--art-gray-500);
        }
      }

      .stat-rate {
        flex-shrink: 0;
        font-size: 11.5px;
        font-weight: 600;
        color: var(--art-primary-text);
      }

      .stat-progress {
        height: 3px;
        overflow: hidden;
        background: var(--art-gray-200);
        border-radius: 999px;

        &__bar {
          display: block;
          height: 100%;
          background: var(--el-color-primary);
          border-radius: 999px;
          transition: width 0.35s ease;
        }
      }
    }

    // ===== 图表卡片公共契约（保留 ui-consistency.test.ts 纵向 Flex 等高守卫）=====
    .chart-card {
      display: flex;
      flex-direction: column;
      min-width: 0;
      height: 100%;
      padding: 16px 18px;
      border-radius: 10px !important;
    }

    // ===== Row 2: 近 7 天活跃趋势 =====
    .trend-card {
      min-height: 268px;

      .trend-chart-box {
        width: 100%;
        height: 220px;
      }
    }

    .trend-summary {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      align-items: center;
    }

    .trend-metric {
      display: inline-flex;
      gap: 5px;
      align-items: center;
      font-size: 12px;

      &__label {
        color: var(--art-gray-500);
      }

      &__val {
        font-weight: 600;
        color: var(--art-gray-900);
      }
    }

    .metric-dot {
      width: 7px;
      height: 7px;
      border-radius: 999px;

      &--oper {
        background: var(--el-color-primary);
      }

      &--login {
        background: var(--el-color-success);
      }
    }

    // ===== Row 3: 分布双卡（等高 2 列）=====
    .dist-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 16px;
      align-items: stretch;

      @media (width < 768px) {
        grid-template-columns: minmax(0, 1fr);
      }
    }

    .dist-card {
      min-height: 244px;
    }

    // 中空环形图 + 右侧明细
    .donut-split {
      display: flex;
      flex: 1;
      gap: 20px;
      align-items: center;
      min-height: 176px;

      @media (width < 460px) {
        flex-direction: column;
        gap: 14px;
      }
    }

    .donut-stage {
      position: relative;
      flex-shrink: 0;
      width: 152px;
      height: 152px;
    }

    .donut-chart-box {
      width: 100%;
      height: 100%;
    }

    .donut-center {
      position: absolute;
      inset: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
      align-items: center;
      justify-content: center;
      text-align: center;
      pointer-events: none;

      &__num {
        font-size: 24px;
        font-weight: 700;
        line-height: 1.1;
        color: var(--art-gray-900);
        letter-spacing: -0.02em;
      }

      &__sub {
        font-size: 11px;
        font-weight: 500;
        color: var(--art-gray-500);
      }
    }

    .donut-breakdown {
      display: flex;
      flex: 1;
      flex-direction: column;
      gap: 14px;
      justify-content: center;
      min-width: 0;
      padding: 0;
      margin: 0;
      list-style: none;

      &__item {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      &__top {
        display: flex;
        gap: 8px;
        align-items: center;
        justify-content: space-between;
        font-size: 13px;
      }

      &__label {
        display: inline-flex;
        gap: 7px;
        align-items: center;
        color: var(--art-gray-700);
      }

      &__dot {
        flex-shrink: 0;
        width: 8px;
        height: 8px;
        border-radius: 999px;
      }

      &__val {
        display: inline-flex;
        gap: 6px;
        align-items: baseline;
        color: var(--art-gray-900);
      }

      &__pct {
        min-width: 34px;
        font-size: 12px;
        color: var(--art-gray-500);
        text-align: right;
      }

      &__track {
        height: 4px;
        overflow: hidden;
        background: var(--art-gray-200);
        border-radius: 999px;
      }

      &__fill {
        display: block;
        height: 100%;
        border-radius: 999px;
        transition: width 0.35s ease;
      }
    }

    // 分段切换器（租户/部门 + 待办/最近操作共用）
    .seg-switch {
      display: inline-flex;
      gap: 2px;
      padding: 2px;
      background: var(--art-surface-subtle);
      border: 1px solid var(--default-border);
      border-radius: 7px;

      &__btn {
        display: inline-flex;
        gap: 5px;
        align-items: center;
        height: 24px;
        padding: 0 9px;
        font-size: 12px;
        font-weight: 500;
        color: var(--art-gray-500);
        cursor: pointer;
        background: transparent;
        border: none;
        border-radius: 5px;
        transition:
          background-color 0.15s ease,
          color 0.15s ease,
          box-shadow 0.15s ease;

        &:hover {
          color: var(--art-gray-900);
        }

        &:focus-visible {
          outline: 2px solid var(--el-color-primary);
          outline-offset: 1px;
        }

        &.is-active {
          font-weight: 600;
          color: var(--art-gray-900);
          background: var(--default-box-color);
          box-shadow: 0 1px 2px rgb(15 23 42 / 8%);
        }
      }

      &--lg {
        .seg-switch__btn {
          height: 26px;
          padding: 0 10px;
          font-size: 13px;
        }
      }
    }

    .seg-count {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 18px;
      height: 17px;
      padding: 0 5px;
      font-size: 11px;
      font-weight: 600;
      color: var(--art-gray-600);
      background: var(--art-gray-200);
      border-radius: 999px;
    }

    .seg-switch__btn.is-active .seg-count {
      color: var(--art-primary-text);
      background: color-mix(in srgb, var(--el-color-primary) 12%, transparent);
    }

    // 横向排名进度条
    .ranked-list {
      display: flex;
      flex: 1;
      flex-direction: column;
      gap: 11px;
      justify-content: center;
      min-height: 176px;
      padding: 0;
      margin: 0;
      list-style: none;
    }

    .ranked-row {
      display: flex;
      flex-direction: column;
      gap: 5px;

      &__head {
        display: flex;
        gap: 10px;
        align-items: center;
        justify-content: space-between;
        min-width: 0;
        font-size: 12.5px;
      }

      &__name-wrap {
        display: inline-flex;
        flex: 1;
        gap: 7px;
        align-items: center;
        min-width: 0;
      }

      &__name {
        overflow: hidden;
        font-weight: 500;
        color: var(--art-gray-800);
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      &__metric {
        display: inline-flex;
        flex-shrink: 0;
        gap: 6px;
        align-items: baseline;
        color: var(--art-gray-900);
      }

      &__pct {
        min-width: 34px;
        font-size: 11.5px;
        color: var(--art-gray-500);
        text-align: right;
      }
    }

    .ranked-badge {
      display: inline-flex;
      flex-shrink: 0;
      align-items: center;
      justify-content: center;
      width: 18px;
      height: 18px;
      font-size: 11px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      color: var(--art-gray-500);
      background: var(--art-surface-subtle);
      border-radius: 5px;

      &.is-top {
        color: var(--art-primary-text);
        background: color-mix(in srgb, var(--el-color-primary) 11%, transparent);
      }
    }

    .ranked-track {
      height: 6px;
      overflow: hidden;
      background: var(--art-gray-200);
      border-radius: 999px;

      &__fill {
        display: block;
        height: 100%;
        background: color-mix(in srgb, var(--el-color-primary) 65%, #94a3b8);
        border-radius: 999px;
        transition: width 0.35s ease;

        &.is-primary {
          background: linear-gradient(90deg, var(--el-color-primary), #5b8af9);
        }
      }
    }

    // ===== 列表卡片公共契约（保留 ui-consistency.test.ts 纵向 Flex 等高守卫）=====
    .list-card {
      display: flex;
      flex-direction: column;
      min-width: 0;
      height: 100%;
      padding: 16px 18px;
      border-radius: 10px !important;
    }

    .queue-card {
      min-height: 224px;
    }

    .queue-list {
      padding: 0;
      margin: 0;
      list-style: none;

      li {
        display: flex;
        gap: 12px;
        align-items: center;
        justify-content: space-between;
        padding: 9px 8px;
        margin: 0 -8px;
        cursor: pointer;
        border-bottom: 1px solid var(--default-border);
        border-radius: 6px;
        transition:
          background-color 0.15s ease,
          border-color 0.15s ease;

        &:last-child {
          border-bottom: none;
        }

        &:hover {
          background-color: var(--art-hover-color);
          border-bottom-color: transparent;

          .queue-item__title {
            color: var(--art-primary-text);
          }
        }
      }

      &.ops-list li {
        cursor: default;

        &:hover .queue-item__title {
          color: var(--art-gray-800);
        }
      }
    }

    .queue-item__main {
      display: flex;
      flex: 1;
      gap: 8px;
      align-items: center;
      min-width: 0;
    }

    .queue-item__title {
      overflow: hidden;
      font-size: 13px;
      font-weight: 500;
      color: var(--art-gray-800);
      text-overflow: ellipsis;
      white-space: nowrap;
      transition: color 0.15s ease;
    }

    .queue-item__right {
      display: inline-flex;
      flex-shrink: 0;
      gap: 8px;
      align-items: center;
    }

    .queue-item__meta {
      flex-shrink: 0;
      font-size: 12px;
      color: var(--art-gray-500);
      white-space: nowrap;
    }

    .queue-dot {
      flex-shrink: 0;
      width: 6px;
      height: 6px;
      border-radius: 999px;

      &--todo {
        background: var(--el-color-warning);
      }

      &--ok {
        background: var(--el-color-success);
      }

      &--fail {
        background: var(--el-color-danger);
      }
    }

    .mono-chip {
      flex-shrink: 0;
      padding: 1px 6px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 11px;
      color: var(--art-gray-600);
      background: var(--art-surface-subtle);
      border: 1px solid var(--default-border);
      border-radius: 4px;
    }

    .duration-chip {
      padding: 1px 6px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 11px;
      color: var(--art-gray-500);
      background: var(--art-surface-subtle);
      border-radius: 4px;
    }

    .method-pill {
      display: inline-flex;
      flex-shrink: 0;
      align-items: center;
      justify-content: center;
      min-width: 44px;
      height: 18px;
      padding: 0 5px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 10.5px;
      font-weight: 600;
      border-radius: 4px;

      &--get {
        color: var(--art-primary-text);
        background: color-mix(in srgb, var(--el-color-primary) 12%, transparent);
      }

      &--post {
        color: var(--el-color-success);
        background: color-mix(in srgb, var(--el-color-success) 12%, transparent);
      }

      &--put {
        color: var(--el-color-warning);
        background: color-mix(in srgb, var(--el-color-warning) 12%, transparent);
      }

      &--delete {
        color: var(--el-color-danger);
        background: color-mix(in srgb, var(--el-color-danger) 12%, transparent);
      }

      &--other {
        color: var(--art-gray-600);
        background: var(--art-surface-subtle);
      }
    }

    // ===== 右轨：快捷入口 Launchpad（首屏可见！）=====
    .shortcuts-card {
      display: flex;
      flex-direction: column;
      padding: 16px 18px;
      border-radius: 10px !important;
    }

    .quick-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }

    .quick-item {
      display: flex;
      gap: 9px;
      align-items: center;
      min-width: 0;
      padding: 8px 10px;
      color: var(--art-gray-800);
      text-align: left;
      cursor: pointer;
      background: var(--art-surface-subtle);
      border: 1px solid var(--default-border);
      border-radius: 8px;
      transition:
        transform 0.16s cubic-bezier(0.16, 1, 0.3, 1),
        color 0.15s ease,
        background-color 0.15s ease,
        border-color 0.15s ease,
        box-shadow 0.15s ease;

      &:hover {
        color: var(--art-primary-text);
        background: var(--default-box-color);
        border-color: color-mix(in srgb, var(--el-color-primary) 34%, var(--default-border));
        box-shadow: var(--art-shadow-xs);
        transform: translateY(-1px);
      }

      &:focus-visible {
        outline: 2px solid var(--el-color-primary);
        outline-offset: 2px;
      }
    }

    .quick-badge {
      display: inline-flex;
      flex-shrink: 0;
      align-items: center;
      justify-content: center;
      width: 30px;
      height: 30px;
      color: var(--badge-tint);
      background: color-mix(in srgb, var(--badge-tint) 11%, transparent);
      border: 1px solid color-mix(in srgb, var(--badge-tint) 20%, transparent);
      border-radius: 7px;
    }

    .quick-icon {
      font-size: 15px;
    }

    .quick-name {
      overflow: hidden;
      font-size: 12.5px;
      font-weight: 500;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    // ===== 右轨：通知公告卡 =====
    .notice-card {
      min-height: 224px;
    }

    .unread-pill {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 19px;
      height: 18px;
      padding: 0 5px;
      font-size: 11px;
      font-weight: 600;
      line-height: 1;
      color: #fff;
      background: var(--el-color-danger);
      border-radius: 999px;
    }

    .notice-list {
      padding: 0;
      margin: 0;
      list-style: none;

      li {
        display: flex;
        flex-direction: column;
        gap: 4px;
        padding: 9px 8px;
        margin: 0 -8px;
        cursor: pointer;
        border-bottom: 1px solid var(--default-border);
        border-radius: 6px;
        transition:
          background-color 0.15s ease,
          border-color 0.15s ease;

        &:last-child {
          border-bottom: none;
        }

        &:hover {
          background-color: var(--art-hover-color);
          border-bottom-color: transparent;

          .notice-title-text {
            color: var(--art-primary-text);
          }
        }
      }
    }

    /* 修复双行标题时 [顶] 标签居中悬空问题：顶齐第一行 */
    .notice-title-row {
      display: flex;
      gap: 6px;
      align-items: flex-start;
      min-width: 0;
    }

    .top-tag {
      flex-shrink: 0;
      height: 18px;
      padding: 0 5px;
      margin-top: 1px;
      font-size: 11px;
      line-height: 16px;
    }

    .notice-title-text {
      display: -webkit-box;
      overflow: hidden;
      font-size: 13px;
      font-weight: 500;
      line-height: 1.45;
      color: var(--art-gray-800);
      transition: color 0.15s ease;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
    }

    .notice-time {
      font-size: 11.5px;
      color: var(--art-gray-500);
    }

    // ===== 快捷入口编辑弹窗 =====
    .editor-tip {
      margin-bottom: 14px;
      font-size: 13px;
      color: var(--el-text-color-secondary);
    }

    .catalog-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(136px, 1fr));
      gap: 8px;
    }

    @media (width <= 640px) {
      .hero-strip {
        padding: 12px 14px;
      }

      .hero-actions {
        width: 100%;
      }

      .hero-search-btn {
        margin-left: auto;

        &__kbd {
          display: none;
        }
      }

      .stat-tile .stat-count {
        font-size: 24px;
      }
    }
  }

  // 暗黑模式精细顶部高光与悬停轮廓校准
  html.dark .console-page {
    .art-card {
      box-shadow:
        var(--art-card-shadow),
        inset 0 1px 0 rgb(255 255 255 / 4%) !important;
    }

    .hero-strip {
      background: linear-gradient(
        110deg,
        color-mix(in srgb, var(--el-color-primary) 12%, var(--default-box-color)) 0%,
        var(--default-box-color) 52%,
        var(--default-box-color) 100%
      );
    }

    .stat-tile:hover {
      border-color: color-mix(
        in srgb,
        var(--el-color-primary) 38%,
        var(--art-card-border)
      ) !important;
      box-shadow:
        var(--art-card-shadow-hover),
        inset 0 1px 0 rgb(255 255 255 / 6%) !important;
    }

    .quick-badge {
      color: color-mix(in srgb, var(--badge-tint) 68%, #fff);
      background: color-mix(in srgb, var(--badge-tint) 18%, transparent);
      border-color: color-mix(in srgb, var(--badge-tint) 32%, transparent);
    }

    .unread-pill {
      background: #dc2626;
    }

    .stat-tile .stat-progress__bar {
      background: var(--art-primary-text);
    }

    .ranked-track__fill.is-primary {
      background: linear-gradient(90deg, #4b7cf5, #7da4f8);
    }
  }
</style>
