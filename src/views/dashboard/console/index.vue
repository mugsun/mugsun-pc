<!-- 工作台：登录落地页——概览统计 + echarts 图表 + 我的待办/通知/更新日志卡（ChangelogCard）+ 可配置快捷入口 -->
<template>
  <div class="console-page">
    <!-- 概览统计瓦片（上置指标标签 + 右上双色几何图标 + 等宽大数字） -->
    <ElRow :gutter="16" class="stat-row">
      <ElCol v-for="s in statTiles" :key="s.key" :xs="12" :sm="12" :md="6">
        <div class="art-card stat-tile" @click="s.path && go(s.path)">
          <div class="stat-top">
            <span class="stat-label">{{ s.label }}</span>
            <ArtKpiIcon :name="s.icon" :tint="s.color" />
          </div>
          <div class="stat-bottom">
            <div class="stat-count tabular-nums">
              <ElSkeleton v-if="overviewLoading" :rows="1" animated class="stat-skeleton" />
              <ArtCountTo v-else :target="Number(s.count || 0)" :duration="520" />
            </div>
            <ArtSvgIcon v-if="s.path" icon="ri:arrow-right-s-line" class="stat-arrow" />
          </div>
        </div>
      </ElCol>
    </ElRow>

    <!-- 图表：租户分布仅平台超管/查看全部下发；普通租户不渲染该卡，饼图占满行 -->
    <ElRow :gutter="16" class="mt-4">
      <ElCol :xs="24" :lg="showTenantChart ? 12 : 24">
        <div class="art-card chart-card" v-loading="overviewLoading">
          <p class="card-title">{{ $t('pages.dashboard.console.userStatusChart') }}</p>
          <!-- 与柱状图同款：空数据时 echarts 只画空环，以 ElEmpty 替代；v-show 保挂载 -->
          <ArtEmptyState
            v-if="pieEmpty"
            scene="empty-chart"
            size="compact"
            :description="$t('pages.dashboard.console.noData')"
          />
          <div v-show="!pieEmpty" ref="pieRef" class="chart-box"></div>
        </div>
      </ElCol>
      <ElCol v-if="showTenantChart" :xs="24" :lg="12" class="mt-4 mt-lg-0">
        <div class="art-card chart-card" v-loading="overviewLoading">
          <p class="card-title">{{ $t('pages.dashboard.console.tenantUserChart') }}</p>
          <!-- 空数据时 echarts 只画一条轴线，以 ElEmpty 替代；图表容器 v-show 保挂载，有数据后再 init -->
          <ArtEmptyState
            v-if="barEmpty"
            scene="empty-chart"
            size="compact"
            :description="$t('pages.dashboard.console.noData')"
          />
          <div v-show="!barEmpty" ref="barRef" class="chart-box"></div>
        </div>
      </ElCol>
    </ElRow>

    <!-- 卡片：待办 / 通知 / 更新日志 -->
    <ElRow :gutter="16" class="mt-4">
      <ElCol :xs="24" :lg="8">
        <div class="art-card list-card" v-loading="todoLoading">
          <div class="card-head">
            <span class="card-title">{{ $t('pages.dashboard.console.myTodo') }}</span>
            <ElButton
              data-gate-action="query"
              link
              type="primary"
              class="card-action-link"
              @click="go('/system/flow-todo')"
            >
              {{ $t('pages.dashboard.console.viewAll') }}
            </ElButton>
          </div>
          <ArtEmptyState
            v-if="!todoList.length"
            scene="empty-todo"
            size="compact"
            :description="$t('pages.dashboard.console.noTodo')"
          />
          <ul v-else class="mini-list">
            <li v-for="t in todoList" :key="t.taskId" @click="go('/system/flow-todo')">
              <span class="mini-title">{{ t.flowName }} · {{ t.nodeName }}</span>
              <span class="mini-sub">{{ fmt(t.createTime) }}</span>
            </li>
          </ul>
        </div>
      </ElCol>

      <ElCol :xs="24" :lg="8" class="mt-4 mt-lg-0">
        <div class="art-card list-card" v-loading="noticeLoading">
          <div class="card-head">
            <span class="card-title">
              {{ $t('pages.dashboard.console.notice') }}
              <ElBadge
                v-if="overview.noticeUnread"
                :value="overview.noticeUnread"
                class="unread-badge"
              />
            </span>
            <ElButton
              data-gate-action="query"
              link
              type="primary"
              class="card-action-link"
              @click="go('/system/my-notice')"
              >{{ $t('pages.dashboard.console.viewAll') }}</ElButton
            >
          </div>
          <ArtEmptyState
            v-if="!noticeList.length"
            scene="empty-notice"
            size="compact"
            :description="$t('pages.dashboard.console.noNotice')"
          />
          <ul v-else class="mini-list">
            <li v-for="n in noticeList" :key="n.id" @click="go('/system/my-notice')">
              <span class="mini-title">
                <ElTag v-if="n.isTop === 1" type="danger" size="small" class="top-tag">{{
                  $t('pages.dashboard.console.topTag')
                }}</ElTag>
                {{ n.title }}
              </span>
              <span class="mini-sub">{{ fmt(n.releaseTime || n.createTime) }}</span>
            </li>
          </ul>
        </div>
      </ElCol>

      <ElCol :xs="24" :lg="8" class="mt-4 mt-lg-0">
        <ChangelogCard />
      </ElCol>
    </ElRow>

    <!-- 可配置快捷入口 -->
    <div class="art-card shortcuts-card mt-4">
      <div class="card-head">
        <span class="card-title">{{ $t('pages.dashboard.console.shortcuts') }}</span>
        <ElButton
          data-gate-action="edit"
          link
          type="primary"
          class="card-action-link"
          @click="openShortcutEditor"
          >{{ $t('pages.dashboard.console.edit') }}</ElButton
        >
      </div>
      <ArtEmptyState
        v-if="!shortcuts.length"
        scene="empty-data"
        size="compact"
        :description="$t('pages.dashboard.console.shortcutsEmpty')"
      />
      <div v-else class="quick-grid">
        <div v-for="q in shortcuts" :key="q.path" class="quick-item" @click="go(q.path)">
          <ArtSvgIcon :icon="shortcutIcon(q.path)" class="quick-icon" />
          <span class="quick-name">{{ q.name }}</span>
        </div>
      </div>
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
  import { echarts } from '@/plugins/echarts'
  import { fetchFlowMyTodo, fetchMyNoticePage, fetchTenantList } from '@/api/system-manage'
  import {
    fetchWorkbenchOverview,
    fetchWorkbenchShortcuts,
    saveWorkbenchShortcuts
  } from '@/api/workbench'
  import { useSettingStore } from '@/store/modules/setting'
  import { useI18n } from 'vue-i18n'
  import ChangelogCard from './ChangelogCard.vue'
  import ArtCountTo from '@/components/core/text-effect/art-count-to/index.vue'
  import ArtKpiIcon, { type KpiIconName } from '@/components/core/base/art-kpi-icon/index.vue'

  defineOptions({ name: 'Console' })

  const { t, locale } = useI18n()

  const router = useRouter()
  const go = (path: string) => router.push(path)
  const { isDark } = storeToRefs(useSettingStore())

  // ===== 快捷入口候选目录（真实路由，验证过 path）=====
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
    { name: t('pages.dashboard.console.catalog.codegen'), path: '/system/gen' },
    { name: t('pages.dashboard.console.catalog.job'), path: '/system/job' },
    { name: t('pages.dashboard.console.catalog.report'), path: '/system/report' },
    { name: t('pages.dashboard.console.catalog.flowTodo'), path: '/system/flow-todo' },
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

  const SHORTCUT_ICONS: Record<string, string> = {
    '/system/user': 'ri:user-3-line',
    '/system/role': 'ri:key-2-line',
    '/system/menu': 'ri:menu-line',
    '/system/dept': 'ri:building-line',
    '/system/post': 'ri:user-settings-line',
    '/system/dict': 'ri:book-2-line',
    '/system/param': 'ri:settings-3-line',
    '/saas/tenant': 'ri:community-line',
    '/system/notice': 'ri:notification-2-line',
    '/system/my-notice': 'ri:mail-line',
    '/system/gen': 'ri:code-box-line',
    '/system/job': 'ri:time-line',
    '/system/report': 'ri:bar-chart-2-line',
    '/system/flow-todo': 'ri:file-list-3-line',
    '/system/help-doc': 'ri:question-line',
    '/system/changelog': 'ri:history-line'
  }
  const shortcutIcon = (path: string) => SHORTCUT_ICONS[path] || 'ri:apps-2-line'

  const fmt = (t?: string) => (t || '').replace('T', ' ').slice(0, 16)

  // ===== 概览统计 =====
  const overview = reactive<any>({
    userCount: 0,
    deptCount: 0,
    roleCount: 0,
    todoCount: 0,
    noticeUnread: 0
  })
  const statTiles = computed<
    Array<{
      key: string
      label: string
      count: number
      path: string
      color: string
      icon: KpiIconName
    }>
  >(() => [
    {
      key: 'user',
      label: t('pages.dashboard.console.statUserCount'),
      count: overview.userCount,
      path: '/system/user',
      color: 'var(--el-color-primary)',
      icon: 'users'
    },
    {
      key: 'dept',
      label: t('pages.dashboard.console.statDeptCount'),
      count: overview.deptCount,
      path: '/system/dept',
      color: 'var(--el-color-success)',
      icon: 'dept'
    },
    {
      key: 'role',
      label: t('pages.dashboard.console.statRoleCount'),
      count: overview.roleCount,
      path: '/system/role',
      color: 'var(--el-color-warning)',
      icon: 'role'
    },
    {
      key: 'todo',
      label: t('pages.dashboard.console.myTodo'),
      count: overview.todoCount,
      path: '/system/flow-todo',
      color: 'var(--el-color-danger)',
      icon: 'todo'
    }
  ])

  // ===== echarts =====
  const pieRef = ref<HTMLElement>()
  const barRef = ref<HTMLElement>()
  const pieEmpty = ref(false)
  const barEmpty = ref(false)
  /** 后端未下发 tenantUser（普通租户）时隐藏整卡，避免「暂无数据」误导 */
  const showTenantChart = ref(false)
  let pieChart: echarts.ECharts | null = null
  let barChart: echarts.ECharts | null = null
  // 缓存最近一次图表数据：主题切换时按明暗重建 option（track/funnel 同款）
  let pieData: any[] = []
  let barData: any[] = []
  const LIGHT_COLORS = ['#2B5AE0', '#10B981', '#D97706', '#E11D48', '#6366F1', '#0891B2']
  const DARK_COLORS = ['#5B8AF9', '#34D399', '#FBBF24', '#F87171', '#818CF8', '#38BDF8']

  const buildTooltip = (trigger: 'item' | 'axis') => ({
    trigger,
    backgroundColor: isDark.value ? '#1E2330' : '#FFFFFF',
    borderColor: isDark.value ? 'rgba(255, 255, 255, 0.12)' : '#E5E9F0',
    borderWidth: 1,
    textStyle: { color: isDark.value ? '#F1F5F9' : '#1D2129', fontSize: 13 },
    ...(trigger === 'axis'
      ? {
          axisPointer: {
            type: 'shadow',
            shadowStyle: {
              color: isDark.value ? 'rgba(91, 138, 249, 0.08)' : 'rgba(43, 90, 224, 0.05)'
            }
          }
        }
      : { formatter: '{b}: {c} ({d}%)' })
  })

  const formatUserStatusLabel = (item: { key?: unknown; name?: unknown }): string => {
    const key = String(item?.key ?? '')
      .trim()
      .toLowerCase()
    const raw = String(item?.name ?? '').trim()
    if (key === 'enabled' || raw === '启用' || raw.toLowerCase() === 'enabled') {
      return t('pages.system.user.status.enabled')
    }
    if (
      key === 'disabled' ||
      raw === '停用' ||
      raw === '禁用' ||
      raw.toLowerCase() === 'disabled'
    ) {
      return t('pages.system.user.status.disabled')
    }
    return raw
  }

  const formatTenantLabel = (item: { name?: unknown }): string => {
    const raw = String(item?.name ?? '').trim()
    if (raw === '000000' || (locale.value === 'en' && raw === '平台租户')) {
      return t('pages.dashboard.console.platformTenant')
    }
    return raw
  }

  const renderPie = (data: any[]) => {
    if (!pieRef.value) return
    if (!pieChart) pieChart = echarts.init(pieRef.value)
    const palette = isDark.value ? DARK_COLORS : LIGHT_COLORS
    const textColor = isDark.value ? '#CBD5E1' : '#4E5969'
    const borderColor = isDark.value ? '#141720' : '#FFFFFF'
    const labelLineColor = isDark.value ? 'rgba(148, 163, 184, 0.45)' : '#CBD5E1'
    const activeSlices = data.filter((d) => Number(d.value) > 0).length
    pieChart.setOption({
      color: palette,
      tooltip: buildTooltip('item'),
      legend: {
        bottom: 4,
        itemGap: 18,
        icon: 'circle',
        itemWidth: 8,
        itemHeight: 8,
        textStyle: { color: textColor, fontSize: 12 }
      },
      series: [
        {
          type: 'pie',
          radius: ['56%', '76%'],
          center: ['50%', '45%'],
          padAngle: activeSlices > 1 ? 3 : 0,
          itemStyle: {
            borderColor,
            borderWidth: activeSlices > 1 ? 2 : 0,
            borderRadius: activeSlices > 1 ? 6 : 0
          },
          emphasis: { scale: true, scaleSize: 4 },
          data: data.map((d) => ({ name: formatUserStatusLabel(d), value: Number(d.value) })),
          label: {
            formatter: '{b}  {c}',
            color: textColor,
            fontSize: 12
          },
          labelLine: {
            length: 12,
            length2: 10,
            smooth: true,
            lineStyle: { color: labelLineColor }
          }
        }
      ]
    })
  }

  const renderBar = (data: any[]) => {
    if (!barRef.value) return
    if (!barChart) barChart = echarts.init(barRef.value)
    const palette = isDark.value ? DARK_COLORS : LIGHT_COLORS
    const axisText = isDark.value ? '#94A3B8' : '#5C667A'
    const axisLineColor = isDark.value ? 'rgba(255, 255, 255, 0.1)' : '#E5E9F0'
    const splitLine = isDark.value ? 'rgba(255, 255, 255, 0.07)' : '#EDF0F5'
    barChart.setOption({
      color: palette,
      tooltip: buildTooltip('axis'),
      grid: { left: 40, right: 20, top: 20, bottom: 32 },
      xAxis: {
        type: 'category',
        data: data.map((d) => formatTenantLabel(d)),
        axisLine: { lineStyle: { color: axisLineColor } },
        axisTick: { show: false },
        axisLabel: { interval: 0, color: axisText, fontSize: 12, margin: 10 }
      },
      yAxis: {
        type: 'value',
        minInterval: 1,
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { lineStyle: { type: 'dashed', color: splitLine } },
        axisLabel: { color: axisText, fontSize: 12 }
      },
      series: [
        {
          type: 'bar',
          barMaxWidth: 28,
          itemStyle: {
            borderRadius: [6, 6, 2, 2],
            color: {
              type: 'linear',
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: isDark.value ? '#5B8AF9' : '#2B5AE0' },
                { offset: 1, color: isDark.value ? '#3B6BF0' : '#4C7BF3' }
              ]
            }
          },
          data: data.map((d) => Number(d.value))
        }
      ]
    })
  }

  const resize = () => {
    pieChart?.resize()
    barChart?.resize()
  }

  // ===== 各卡片数据 =====
  const todoList = ref<any[]>([])
  const todoLoading = ref(false)
  const noticeList = ref<any[]>([])
  const noticeLoading = ref(false)
  /** 初始即 loading：统计瓦片先 skeleton，不让未加载的 0 看起来像真实数据 */
  const overviewLoading = ref(true)

  /**
   * 租户图表横轴显示租户名：接口直接在 name 里返回租户名称（无名称时仍为编号）；
   * 当 name 为纯数字编号（如 000000）时通过租户列表反查。
   * 取租户列表失败或没对上时保留编号，不影响图表。
   */
  const isTenantCode = (v: unknown) => /^\d+$/.test(String(v ?? ''))
  const withTenantNames = async (rows: any[]) => {
    if (!rows.length) return rows
    // 平台租户 000000 无 sys_tenant 行时单独补名称
    const platform = (r: any) =>
      String(r.name) === '000000' ? { ...r, name: t('pages.dashboard.console.platformTenant') } : r
    // 接口已给名称：不再请求租户列表
    if (!rows.some((r) => isTenantCode(r.name))) return rows
    try {
      const tenants = (await fetchTenantList()) || []
      const names = new Map<string, string>()
      for (const t of tenants) {
        if (!t?.tenantName) continue
        for (const k of [t.tenantId, t.tenantCode])
          if (k != null) names.set(String(k), t.tenantName)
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
      Object.assign(overview, {
        userCount: d.userCount ?? 0,
        deptCount: d.deptCount ?? 0,
        roleCount: d.roleCount ?? 0,
        todoCount: d.todoCount ?? 0,
        noticeUnread: d.noticeUnread ?? 0
      })
      pieData = d.charts?.userStatus || []
      // 键缺失=无权限看平台分布；键存在但空数组才走空态
      showTenantChart.value = Object.prototype.hasOwnProperty.call(d.charts || {}, 'tenantUser')
      barData = showTenantChart.value ? await withTenantNames(d.charts.tenantUser || []) : []
      pieEmpty.value = pieData.length === 0
      barEmpty.value = showTenantChart.value && barData.length === 0
      await nextTick()
      if (!pieEmpty.value) renderPie(pieData)
      if (showTenantChart.value && !barEmpty.value) renderBar(barData)
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      overviewLoading.value = false
    }
  }

  // 主题或语言切换重绘：明暗色板与状态/租户国际化标签同步刷新
  watch([isDark, locale], () => {
    if (pieData.length) renderPie(pieData)
    if (barData.length) renderBar(barData)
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
      const resp: any = await fetchMyNoticePage({ pageNum: 1, pageSize: 6 })
      noticeList.value = resp?.records ?? []
    } catch {
      noticeList.value = []
    } finally {
      noticeLoading.value = false
    }
  }

  // ===== 快捷入口 =====
  const shortcuts = ref<Array<{ name: string; path: string }>>([])
  const editorVisible = ref(false)
  const selectedPaths = ref<string[]>([])
  const saving = ref(false)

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

  const canOpen = (path: string) =>
    router.resolve(path).matched.some((r) => r.name && r.name !== 'Exception404')

  const reachableCatalog = computed(() => CATALOG.value.filter((c) => canOpen(c.path)))

  // 只保留当前账号实际能打开的入口，避免点进去是 404
  const applyShortcuts = (paths: string[]) => {
    shortcuts.value = reachableCatalog.value.filter((c) => paths.includes(c.path))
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
    window.addEventListener('resize', resize)
  })

  onActivated(() => {
    window.addEventListener('resize', resize)
    nextTick(resize)
  })

  onDeactivated(() => {
    editorVisible.value = false
    window.removeEventListener('resize', resize)
  })

  onUnmounted(() => {
    window.removeEventListener('resize', resize)
    pieChart?.dispose()
    barChart?.dispose()
    pieChart = null
    barChart = null
  })
</script>

<style lang="scss" scoped>
  .console-page {
    .mt-4 {
      margin-top: 16px;
    }

    .card-title {
      display: inline-flex;
      gap: 6px;
      align-items: center;
      font-size: 15px;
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
      margin-bottom: 14px;
    }

    .card-action-link {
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
    }

    .stat-row {
      row-gap: 12px;
    }

    // 统计瓦片指标卡布局（边框与阴影遵循全局 [data-box-mode] .art-card 约定）
    .stat-tile {
      display: flex;
      flex-direction: column;
      gap: 12px;
      padding: 16px 20px;
      cursor: pointer;
      border-radius: 10px !important;
      transition:
        transform 0.2s cubic-bezier(0.16, 1, 0.3, 1),
        border-color 0.2s ease,
        box-shadow 0.2s ease;

      &:hover {
        border-color: color-mix(in srgb, var(--el-color-primary) 36%, #cbd5e1) !important;
        box-shadow: var(--art-card-shadow-hover) !important;
        transform: translateY(-1px);

        :deep(.art-kpi-icon) {
          transform: scale(1.04);
        }

        .stat-arrow {
          color: var(--theme-color);
          opacity: 1;
          transform: translateX(3px);
        }
      }

      .stat-top {
        display: flex;
        gap: 12px;
        align-items: center;
        justify-content: space-between;
      }

      .stat-bottom {
        display: flex;
        gap: 8px;
        align-items: baseline;
        justify-content: space-between;
      }

      .stat-arrow {
        font-size: 16px;
        color: var(--art-gray-400);
        opacity: 0.45;
        transition:
          transform 0.18s cubic-bezier(0.16, 1, 0.3, 1),
          opacity 0.18s ease,
          color 0.18s ease;
      }

      .stat-count {
        font-size: 28px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        line-height: 1.15;
        color: var(--art-gray-900);
        letter-spacing: -0.02em;
      }

      .stat-skeleton {
        width: 72px;
      }

      .stat-label {
        font-size: 13px;
        font-weight: 500;
        color: var(--art-gray-500);
      }
    }

    // 图表
    .chart-card {
      display: flex;
      flex-direction: column;
      height: 100%;
      padding: 18px 20px;
      border-radius: 10px !important;

      .chart-box {
        width: 100%;
        height: 280px;
        margin-top: 8px;
      }

      :deep(.art-empty-state) {
        min-height: 280px;
        margin-top: 8px;
      }
    }

    // 列表卡
    .list-card {
      display: flex;
      flex-direction: column;
      height: 100%;
      min-height: 340px;
      padding: 18px 20px;
      border-radius: 10px !important;

      .unread-badge {
        display: inline-flex;
        align-items: center;
      }

      .mini-list {
        li {
          display: flex;
          flex-direction: column;
          gap: 4px;
          padding: 10px 8px;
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

            .mini-title {
              color: var(--theme-color);
            }
          }
        }

        .mini-title {
          display: flex;
          gap: 6px;
          align-items: center;
          font-size: 13.5px;
          font-weight: 500;
          line-height: 1.45;
          color: var(--art-gray-800);
          transition: color 0.15s ease;
        }

        .mini-sub {
          font-size: 12px;
          font-variant-numeric: tabular-nums;
          color: var(--art-gray-500);
        }

        .top-tag {
          flex-shrink: 0;
        }
      }
    }

    .shortcuts-card {
      display: flex;
      flex-direction: column;
      padding: 18px 20px;
      border-radius: 10px !important;
    }

    // 快捷入口
    .quick-grid {
      display: grid;
      grid-template-columns: repeat(6, 1fr);
      gap: 12px;

      @media (width <= 768px) {
        grid-template-columns: repeat(3, 1fr);
      }
    }

    .quick-item {
      display: flex;
      gap: 8px;
      align-items: center;
      justify-content: center;
      padding: 11px 12px;
      color: var(--art-gray-800);
      cursor: pointer;
      background: var(--art-surface-subtle);
      border: 1px solid var(--default-border);
      border-radius: 8px;
      transition:
        color 0.15s ease,
        background-color 0.15s ease,
        border-color 0.15s ease;

      &:hover {
        color: var(--theme-color);
        background: color-mix(in srgb, var(--el-color-primary) 9%, var(--default-box-color));
        border-color: color-mix(in srgb, var(--el-color-primary) 30%, var(--default-border));
      }

      .quick-icon {
        flex-shrink: 0;
        font-size: 16px;
        color: var(--theme-color);
      }

      .quick-name {
        font-size: 13px;
        font-weight: 500;
      }
    }

    .editor-tip {
      margin-bottom: 14px;
      font-size: 13px;
      color: var(--el-text-color-secondary);
    }

    .catalog-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(130px, 1fr));
      gap: 8px;
    }

    .mt-lg-0 {
      @media (width >= 992px) {
        margin-top: 0;
      }
    }
  }

  .dark .console-page .stat-tile:hover {
    border-color: color-mix(
      in srgb,
      var(--el-color-primary) 34%,
      var(--art-card-border)
    ) !important;
    box-shadow: var(--art-card-shadow-hover) !important;
  }
</style>
