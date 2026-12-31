<!-- 用户细查：用户/访客 + 时间范围（≤7 天）→ 会话分组行为时间线
     （页面/点击/错误/接口混排流式列表，非表格）→ api_request 展开请求详情与响应体
     （JSON 美化，纯文本渲染禁 v-html；读取留痕由后端审计）→ 会话跳回放 -->
<template>
  <div class="track-user-page art-full-height">
    <!-- 工具栏：应用选择（看板共享选中态）+ 用户/访客切换 + 时间范围 + 查询 -->
    <div class="track-toolbar">
      <ElSelect
        v-model="appKey"
        :loading="appsLoading"
        :placeholder="$t('pages.track.shared.appPlaceholder')"
        class="track-app-select"
      >
        <ElOption v-for="o in appOptions" :key="o.value" :label="o.label" :value="o.value" />
      </ElSelect>
      <ElRadioGroup v-model="idMode">
        <ElRadioButton value="user">{{ $t('pages.track.user.modeUser') }}</ElRadioButton>
        <ElRadioButton value="guest">{{ $t('pages.track.user.modeGuest') }}</ElRadioButton>
      </ElRadioGroup>
      <ElSelect
        v-if="idMode === 'user'"
        v-model="userId"
        filterable
        remote
        clearable
        :remote-method="searchUsers"
        :loading="userSearching"
        :placeholder="$t('pages.track.user.userSearchPlaceholder')"
        class="track-user-select"
      >
        <ElOption v-for="u in userOptions" :key="u.id" :label="u.label" :value="u.id" />
      </ElSelect>
      <ElInput
        v-else
        v-model="distinctId"
        clearable
        :placeholder="$t('pages.track.user.guestPlaceholder')"
        class="track-user-select"
      />
      <ElDatePicker
        v-model="timeRange"
        type="datetimerange"
        :range-separator="$t('pages.track.user.rangeSeparator')"
        :start-placeholder="$t('pages.track.user.startPlaceholder')"
        :end-placeholder="$t('pages.track.user.endPlaceholder')"
        :format="narrow ? 'YYYY-MM-DD HH:mm' : 'YYYY-MM-DD HH:mm:ss'"
        class="track-time-range"
      />
      <ElButton data-gate-action="query" type="primary" :loading="loading" @click="search"
        ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
          $t('pages.track.shared.search')
        }}</ElButton
      >
    </div>

    <ElCard class="art-table-card">
      <ElAlert
        v-if="devicesTruncated"
        type="warning"
        show-icon
        :closable="false"
        class="track-devices-truncated"
        data-testid="track-devices-truncated"
        :title="$t('pages.track.user.devicesTruncated', { n: deviceCount })"
      />
      <div v-loading="loading && records.length === 0" class="track-timeline">
        <ElResult
          v-if="loadError && records.length === 0 && !loading"
          icon="error"
          class="track-load-error"
          :sub-title="loadErrorText"
        >
          <template #extra>
            <ElButton data-gate-action="query" type="primary" @click="retryLoad"
              ><ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{
                $t('pages.track.user.loadFailedRetry')
              }}</ElButton
            >
          </template>
        </ElResult>
        <ArtEmptyState
          scene="empty-chart"
          v-else-if="!searched"
          :description="$t('pages.track.user.emptyPrompt')"
        />
        <ArtEmptyState
          scene="empty-chart"
          v-else-if="records.length === 0 && !loading"
          :description="$t('pages.track.user.emptyNoData')"
        />
        <template v-else>
          <!-- 会话分组卡片：头（开始时间/持续/页面数/回放入口）+ 组内事件按时间倒序 -->
          <div v-for="group in sessionGroups" :key="group.key" class="track-session">
            <div class="track-session-head">
              <span class="track-session-start">{{ fmtTrackTime(group.startTs) }}</span>
              <span>{{
                $t('pages.track.user.durationValue', {
                  duration: fmtTrackDuration(group.endTs - group.startTs)
                })
              }}</span>
              <span>{{ $t('pages.track.shared.page') }} {{ group.pageCount }}</span>
              <span class="track-session-id">{{
                $t('pages.track.user.sessionLine', { id: group.sessionId })
              }}</span>
              <ElButton
                data-gate-action="query"
                v-if="group.hasReplay"
                link
                type="primary"
                size="small"
                class="track-session-replay"
                @click="openReplay(group.sessionId)"
              >
                <ArtSvgIcon icon="ri:play-circle-line" class="btn-icon" />
                {{ $t('pages.track.shared.replay') }}
              </ElButton>
            </div>
            <div class="track-event-list">
              <div
                v-for="e in group.events"
                :key="e.eventId"
                class="track-event"
                :class="[`track-event-${meta(e).cls}`, { 'track-event-expandable': isApi(e) }]"
                @click="isApi(e) && toggleExpand(e)"
              >
                <ArtSvgIcon :icon="meta(e).icon" class="track-event-icon" />
                <span class="track-event-time">{{ fmtTrackTime(e.ts) }}</span>
                <span class="track-event-label">
                  <span class="track-event-title">{{ meta(e).title }}</span>
                  <code v-if="meta(e).code" class="track-event-code">{{ meta(e).code }}</code>
                </span>
                <span class="track-event-summary">{{ meta(e).summary }}</span>
                <span v-if="isApi(e)" class="track-event-api-meta">
                  <ElTag :type="statusTagType(propsOf(e).status)" size="small" effect="plain">
                    {{
                      propsOf(e).status === 0 ? $t('pages.track.user.failed') : propsOf(e).status
                    }}
                  </ElTag>
                  <span>{{ fmtTrackDuration(propsOf(e).duration_ms) }}</span>
                  <span>{{ fmtTrackSize(propsOf(e).response_size) }}</span>
                </span>
                <span
                  v-else-if="e.durationMs && e.eventName !== '$pageleave'"
                  class="track-event-duration"
                >
                  {{ fmtTrackDuration(e.durationMs) }}
                </span>
                <span class="track-event-page">{{ e.routePath || e.urlPath || '-' }}</span>

                <!-- api_request 展开详情：请求方法/完整 URL/状态/耗时/响应大小 + 响应体查看 -->
                <div
                  v-if="isApi(e) && expandedId === e.eventId"
                  class="track-api-detail"
                  @click.stop
                >
                  <div class="track-api-grid">
                    <span>{{
                      $t('pages.track.user.methodLine', { value: propsOf(e).method || '-' })
                    }}</span>
                    <span>
                      {{ $t('pages.track.shared.status') }}
                      <ElTag :type="statusTagType(propsOf(e).status)" size="small" effect="plain">
                        {{
                          propsOf(e).status === 0
                            ? $t('pages.track.user.networkFailed')
                            : propsOf(e).status
                        }}
                      </ElTag>
                    </span>
                    <span>{{
                      $t('pages.track.user.elapsedLine', {
                        value: fmtTrackDuration(propsOf(e).duration_ms)
                      })
                    }}</span>
                    <span>{{
                      $t('pages.track.user.responseSizeLine', {
                        value: fmtTrackSize(propsOf(e).response_size)
                      })
                    }}</span>
                  </div>
                  <div class="track-api-url">{{ propsOf(e).url || '-' }}</div>
                  <div v-if="propsOf(e).error_message" class="track-api-error">
                    {{ $t('pages.track.user.networkError', { msg: propsOf(e).error_message }) }}
                  </div>
                  <div class="track-api-body-bar">
                    <ElButton
                      data-gate-action="query"
                      v-if="e.hasApiBody"
                      v-perm="'sys:track-user:view-body'"
                      size="small"
                      class="track-api-body-btn"
                      @click="loadBody(e)"
                    >
                      <ArtSvgIcon icon="ri:eye-line" class="btn-icon" />
                      {{ $t('pages.track.user.viewBody') }}
                    </ElButton>
                    <span v-else class="track-body-hint">
                      {{
                        $t('pages.track.user.bodyNotCollected', {
                          hint: bodySkippedHint(propsOf(e).body_skipped)
                        })
                      }}
                    </span>
                  </div>
                  <div v-if="bodyStates[e.eventId]" class="track-api-body-view">
                    <div v-if="bodyStates[e.eventId].loading" class="track-body-hint">
                      {{ $t('pages.track.user.bodyLoading') }}
                    </div>
                    <div v-else-if="bodyStates[e.eventId].failed" class="track-body-hint">
                      {{ bodyStates[e.eventId].text || $t('pages.track.user.bodyGone') }}
                    </div>
                    <pre v-else class="art-code-pre track-api-body-pre">{{
                      bodyStates[e.eventId].text
                    }}</pre>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div v-if="nextCursor" class="track-load-more">
            <ElButton
              data-gate-action="query"
              :loading="loadingMore"
              class="track-load-more-btn"
              @click="loadMore"
            >
              <ArtSvgIcon icon="ri:arrow-down-s-line" class="btn-icon" />
              {{ $t(moreFailed ? 'common.session.retry' : 'pages.track.user.loadMore') }}
            </ElButton>
          </div>
        </template>
      </div>
    </ElCard>

    <!-- 播放器抽屉（与回放列表页/错误详情共用组件） -->
    <ReplayPlayerDrawer v-model:visible="replayVisible" :session-id="replaySessionId" />
  </div>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, onDeactivated, ref, shallowRef, watch } from 'vue'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { fetchTrackUserApiBody, fetchTrackUserTimeline } from '@/api/track'
  import { useI18n } from 'vue-i18n'
  import { onBeforeRouteLeave, useRoute } from 'vue-router'
  import { fetchUserPage } from '@/api/user'
  import { isNetworkError } from '@/utils/http/error'
  import {
    fmtTrackDuration,
    fmtTrackSize,
    fmtTrackTime,
    useTrackApp
  } from '@/views/track/shared/useTrackApp'
  import { useWindowSize } from '@vueuse/core'
  import ReplayPlayerDrawer from '@/views/track/shared/ReplayPlayerDrawer.vue'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import {
    ElAlert,
    ElButton,
    ElDatePicker,
    ElInput,
    ElMessage,
    ElOption,
    ElRadioButton,
    ElRadioGroup,
    ElSelect,
    ElTag
  } from 'element-plus'

  defineOptions({ name: 'TrackUser' })
  const { width: viewportWidth } = useWindowSize()
  /** 窄屏日期框不显示秒 */
  const narrow = computed(() => viewportWidth.value <= 640)

  const { t, locale } = useI18n()

  /** 时间线查询范围硬限（与后端一致：7 天） */
  const RANGE_MAX_MS = 7 * 24 * 3600 * 1000
  /** 单页事件数（游标分页） */
  const PAGE_SIZE = 50

  const { appOptions, appKey, appsLoading, appsError, loadApps } = useTrackApp()
  /** 时间线查询失败（网络/接口），与应用列表失败一起决定错误态 */
  const searchError = ref<unknown>(null)
  const loadError = computed(() => searchError.value ?? appsError.value)
  const loadErrorText = computed(() => {
    const err = loadError.value
    if (isNetworkError(err)) return t('pages.track.user.loadFailedNetwork')
    const msg = err instanceof Error ? err.message : String(err ?? '')
    return t('pages.track.user.loadFailedOther', { msg })
  })
  const retryLoad = async (): Promise<void> => {
    if (appsError.value) await loadApps()
    if (searched.value && !appsError.value) await search()
    else searchError.value = null
  }

  // ===== 查询条件 =====
  /** 身份口径：user=系统用户（userId，身份归并）；guest=访客 distinctId 直查 */
  const idMode = ref<'user' | 'guest'>('user')
  // 保持 string | number，防止 64 位雪花 userId 经 Number() 截断失真
  const userId = ref<string | number | undefined>(undefined)
  const userOptions = ref<Array<{ id: string | number; label: string }>>([])
  const userSearching = ref(false)
  const distinctId = ref('')
  /** 时间范围（默认近 1 天；查询时硬校验 ≤7 天） */
  const timeRange = ref<[Date, Date]>([new Date(Date.now() - 24 * 3600 * 1000), new Date()])

  // 问题单等入口跳转：?userId= / ?distinctId= / ?appKey= 预填（不自动发起查询）；
  // 路由复用 (:key="route.path") 与 KeepAlive 下切换查询参数时同步更新表单并清旧结果
  const route = useRoute()
  const initialRoutePath = route.path
  const applyRouteQuery = (resetOnChange: boolean): void => {
    if (route.path !== initialRoutePath) return
    const qUserId = route.query.userId
    const qDistinctId = route.query.distinctId
    const qAppKey = route.query.appKey
    let changed = false
    if (typeof qAppKey === 'string' && qAppKey.trim()) {
      const nextApp = qAppKey.trim()
      if (appKey.value !== nextApp) {
        appKey.value = nextApp
        changed = true
      }
    }
    if (typeof qUserId === 'string' && qUserId.trim()) {
      const rawId = qUserId.trim()
      if (/^\d+$/.test(rawId)) {
        if (idMode.value !== 'user' || String(userId.value ?? '') !== rawId) {
          changed = true
        }
        idMode.value = 'user'
        userId.value = rawId
        if (!userOptions.value.some((u) => String(u.id) === rawId)) {
          userOptions.value = [{ id: rawId, label: rawId }, ...userOptions.value]
        }
      }
    } else if (typeof qDistinctId === 'string' && qDistinctId.trim()) {
      const nextDistinct = qDistinctId.trim()
      if (idMode.value !== 'guest' || distinctId.value !== nextDistinct) {
        changed = true
      }
      idMode.value = 'guest'
      distinctId.value = nextDistinct
    }
    if (resetOnChange && changed) {
      resetTimeline()
    }
  }
  applyRouteQuery(false)
  watch(
    () => [route.path, route.query.userId, route.query.distinctId, route.query.appKey],
    () => applyRouteQuery(true)
  )

  /** 用户选择器远程搜索：既有 /system/user/page?username=（records 含 id/username/nickname） */
  const searchUsers = async (keyword: string): Promise<void> => {
    userSearching.value = true
    try {
      const resp: any = await fetchUserPage({
        pageNum: 1,
        pageSize: 20,
        username: keyword || undefined
      })
      userOptions.value = (resp?.records ?? []).map((u: any) => ({
        id: u.id,
        label: t('pages.track.user.userOptionLabel', {
          name: u.nickname || u.username,
          account: `@${u.username}`
        })
      }))
    } finally {
      userSearching.value = false
    }
  }

  // ===== 时间线数据（游标分页） =====
  const records = ref<any[]>([])
  const nextCursor = ref<string | null>(null)
  /** 按 userId 查询时服务端最多归并 1000 台设备；超出时 devicesTruncated=true，提示改按 distinctId 查 */
  const devicesTruncated = ref(false)
  const deviceCount = ref(0)
  const loading = ref(false)
  const loadingMore = ref(false)
  /** 是否已发起过查询（区分「未选用户」与「无数据」空态） */
  const searched = ref(false)

  /** props 为 JSON 原文字符串（后端投影），解析结果按事件对象缓存 */
  const propsCache = new WeakMap<object, Record<string, any>>()
  function propsOf(e: any): Record<string, any> {
    const hit = propsCache.get(e)
    if (hit) return hit
    let p: Record<string, any>
    try {
      p = e.props ? JSON.parse(e.props) : {}
    } catch {
      p = {}
    }
    propsCache.set(e, p)
    return p
  }

  const isApi = (e: any): boolean => e.eventName === 'api_request'

  /** 事件 → 图标/分类/可读标题/可选原始事件代码/摘要（完整覆盖 SDK 系统事件与自定义事件） */
  function meta(e: any): {
    icon: string
    cls: string
    title: string
    code?: string
    summary: string
  } {
    const p = propsOf(e)
    const raw = String(e.eventName || '')
    const isEn = locale.value === 'en'
    switch (raw) {
      case '$pageview':
        return {
          icon: 'ri:window-line',
          cls: 'pv',
          title: t('pages.track.user.eventPageview'),
          code: raw,
          summary: p.page_title || e.routePath || e.urlPath || ''
        }
      case '$pageleave':
        return {
          icon: 'ri:door-open-line',
          cls: 'pv',
          title: t('pages.track.user.eventPageleave'),
          code: raw,
          summary: fmtTrackDuration(p.duration_ms)
        }
      case '$click':
        return {
          icon: 'ri:cursor-line',
          cls: 'click',
          title: t('pages.track.user.eventClick'),
          code: raw,
          summary: p.element_text || p.element_id || p.href || ''
        }
      case '$error':
        return {
          icon: 'ri:bug-line',
          cls: 'error',
          title: t('pages.track.user.eventError'),
          code: raw,
          summary: p.message || ''
        }
      case 'api_request':
        return {
          icon: 'ri:exchange-line',
          cls: 'api',
          title: t('pages.track.user.eventApi'),
          code: raw,
          summary: `${p.method ?? ''} ${shortUrl(p.url)}`
        }
      case '$identify':
        return {
          icon: 'ri:user-line',
          cls: 'custom',
          title: t('pages.track.user.eventIdentify'),
          code: raw,
          summary: p.user_id ? String(p.user_id) : ''
        }
      case '$session_start':
        return {
          icon: 'ri:play-circle-line',
          cls: 'session',
          title: isEn ? 'Session start' : '会话开始',
          code: raw,
          summary: e.routePath || e.urlPath || ''
        }
      case '$session_end':
        return {
          icon: 'ri:door-open-line',
          cls: 'session',
          title: isEn ? 'Session end' : '会话结束',
          code: raw,
          summary: fmtTrackDuration(p.duration_ms ?? e.durationMs)
        }
      case '$web_vitals':
        return {
          icon: 'ri:speed-line',
          cls: 'perf',
          title: isEn ? 'Web vitals' : '性能指标',
          code: raw,
          summary: p.name && p.value != null ? `${p.name}: ${p.value}` : ''
        }
      case '$exposure':
        return {
          icon: 'ri:eye-line',
          cls: 'click',
          title: isEn ? 'Exposure' : '元素曝光',
          code: raw,
          summary: p.element_text || p.element_id || ''
        }
      default:
        if (raw.startsWith('$')) {
          const readable = raw
            .slice(1)
            .replace(/_/g, ' ')
            .replace(/\b\w/g, (c) => c.toUpperCase())
          return {
            icon: 'ri:flashlight-line',
            cls: 'custom',
            title: readable,
            code: raw,
            summary: ''
          }
        }
        return { icon: 'ri:flashlight-line', cls: 'custom', title: raw || '-', summary: '' }
    }
  }

  /** 完整 URL → 去 origin 的短路径（含查询串），行内摘要用 */
  function shortUrl(url?: string): string {
    if (!url) return '-'
    try {
      const u = new URL(url)
      return u.pathname + u.search
    } catch {
      return url
    }
  }

  function statusTagType(status?: number): 'success' | 'warning' | 'danger' | 'info' {
    const s = Number(status)
    if (!s) return 'info'
    if (s >= 500) return 'danger'
    if (s >= 400) return 'warning'
    return 'success'
  }

  function bodySkippedHint(skipped?: string): string {
    if (skipped === 'size') return t('pages.track.user.bodySkippedSize')
    if (skipped === 'credential') return t('pages.track.user.bodySkippedCredential')
    return ''
  }

  // ===== 会话分组（记录按时间倒序，同会话连续归并；跨页追加自然续组） =====
  interface SessionGroup {
    key: string
    sessionId: string
    events: any[]
    startTs: number
    endTs: number
    pageCount: number
    hasReplay: boolean
  }

  const sessionGroups = computed<SessionGroup[]>(() => {
    const groups: SessionGroup[] = []
    for (const e of records.value) {
      const ts = Number(e.ts) || 0
      const last = groups[groups.length - 1]
      if (last && last.sessionId === (e.sessionId || '-')) {
        last.events.push(e)
        last.startTs = Math.min(last.startTs, ts)
        last.endTs = Math.max(last.endTs, ts)
        if (e.eventName === '$pageview') last.pageCount++
        if (e.hasReplay === 1) last.hasReplay = true
      } else {
        groups.push({
          key: `${e.sessionId}-${e.eventId}`,
          sessionId: e.sessionId || '-',
          events: [e],
          startTs: ts,
          endTs: ts,
          pageCount: e.eventName === '$pageview' ? 1 : 0,
          hasReplay: e.hasReplay === 1
        })
      }
    }
    return groups
  })

  /** 最近一次已校验并提交的查询快照，供 loadMore 游标翻页复用，防脏表单条件绕过校验 */
  type TimelineQuery = Readonly<Record<string, string | number>>
  const committedQuery = shallowRef<TimelineQuery | null>(null)
  const moreFailed = ref(false)
  let queryGeneration = 0

  /** 查询（重置）：条件校验（用户/访客二选一 + 范围 ≤7 天）→ 首页时间线 */
  const search = async (): Promise<void> => {
    if (!appKey.value) {
      ElMessage.warning(t('pages.track.user.needApp'))
      return
    }
    const target = idMode.value === 'user' ? userId.value : distinctId.value.trim()
    if (!target) {
      ElMessage.warning(
        idMode.value === 'user'
          ? t('pages.track.user.selectUserWarn')
          : t('pages.track.user.inputGuestWarn')
      )
      return
    }
    const [start, end] = timeRange.value ?? []
    if (!start || !end) {
      ElMessage.warning(t('pages.track.user.selectRangeWarn'))
      return
    }
    if (end.getTime() - start.getTime() > RANGE_MAX_MS) {
      ElMessage.warning(t('pages.track.user.rangeTooLongWarn'))
      return
    }
    const snapshot = Object.freeze({
      appKey: appKey.value,
      startTs: start.getTime(),
      endTs: end.getTime(),
      pageSize: PAGE_SIZE,
      [idMode.value === 'user' ? 'userId' : 'distinctId']: target
    })
    resetTimeline()
    committedQuery.value = snapshot
    searched.value = true
    await fetchTimeline(snapshot, null)
  }

  const loadMore = async (): Promise<void> => {
    if (loading.value || loadingMore.value || !nextCursor.value || !committedQuery.value) return
    await fetchTimeline(committedQuery.value, nextCursor.value)
  }

  async function fetchTimeline(snapshot: TimelineQuery, cursor: string | null): Promise<void> {
    const generation = queryGeneration
    const current = () =>
      generation === queryGeneration &&
      snapshot === committedQuery.value &&
      cursor === nextCursor.value
    const pending = cursor ? loadingMore : loading
    pending.value = true
    moreFailed.value = false
    let resp: {
      records?: Record<string, unknown>[]
      nextCursor?: string | null
      devicesTruncated?: boolean
      deviceCount?: number
    }
    try {
      resp = await fetchTrackUserTimeline(cursor ? { ...snapshot, cursor } : { ...snapshot })
    } catch (err) {
      if (!current()) return
      // 翻页失败保留已加载的记录与游标，允许原位重试。
      if (cursor) moreFailed.value = true
      else searchError.value = err
      return
    } finally {
      if (current()) pending.value = false
    }
    if (!current()) return
    records.value = [...records.value, ...(resp?.records ?? [])]
    nextCursor.value = resp?.nextCursor ?? null
    if (!cursor) {
      devicesTruncated.value = resp?.devicesTruncated === true
      deviceCount.value = Number(resp?.deviceCount ?? 0)
    }
  }

  const resetTimeline = (): void => {
    queryGeneration++
    loading.value = false
    loadingMore.value = false
    moreFailed.value = false
    searchError.value = null
    records.value = []
    nextCursor.value = null
    committedQuery.value = null
    devicesTruncated.value = false
    deviceCount.value = 0
    searched.value = false
    expandedId.value = ''
    bodyStates.value = {}
    replayVisible.value = false
  }

  // 应用或身份口径切换：旧时间线结果与翻页快照立即作废，防误导展示及脏参数翻页
  watch([appKey, idMode, userId, distinctId], resetTimeline, { flush: 'sync' })
  onBeforeUnmount(resetTimeline)

  // ===== api_request 展开 + 响应体查看 =====
  const expandedId = ref('')
  /** 响应体查看状态（eventId → 加载中/美化文本/未采集占位），纯文本插值渲染（禁 v-html） */
  const bodyStates = ref<Record<string, { loading?: boolean; text?: string; failed?: boolean }>>({})

  const toggleExpand = (e: any): void => {
    expandedId.value = expandedId.value === e.eventId ? '' : e.eventId
  }

  const loadBody = async (e: any): Promise<void> => {
    const id = e.eventId
    const states = bodyStates.value
    if (states[id]?.loading) return
    states[id] = { loading: true }
    try {
      const data = await fetchTrackUserApiBody({ eventId: id })
      states[id] = {
        text: typeof data === 'string' ? data : JSON.stringify(data, null, 2)
      }
    } catch (err: unknown) {
      const data = (err as { data?: { msg?: unknown } })?.data
      const msg = typeof data?.msg === 'string' ? data.msg : ''
      states[id] = { failed: true, text: msg || undefined }
    }
  }

  // ===== 回放抽屉 =====
  const replayVisible = ref(false)
  const replaySessionId = ref('')
  const openReplay = (sessionId: string): void => {
    replaySessionId.value = sessionId
    replayVisible.value = true
  }

  const closeOverlays = (): void => {
    replayVisible.value = false
  }

  onDeactivated(closeOverlays)
  onBeforeRouteLeave(() => {
    closeOverlays()
  })
</script>

<style lang="scss" scoped>
  .track-user-page {
    overflow-y: auto;

    .track-toolbar {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      align-items: center;
      margin-bottom: 16px;

      .track-app-select {
        width: 220px;
      }

      .track-user-select {
        width: 240px;
      }

      .track-time-range {
        width: 360px;
      }

      // 窄屏：日期框占满整行、去掉秒，避免时间文本被截断
      @media screen and (width <= 640px) {
        .track-time-range {
          width: 100%;
        }
      }
    }

    > .art-table-card {
      :deep(.el-card__body) {
        display: flex;
        flex-direction: column;
      }
    }

    .track-timeline {
      // 时间线为自由增长内容，须自备滚动：全局 .art-table-card .el-card__body 是
      // height:100% + overflow:hidden 裁剪，内部不提供滚动则长列表整体够不到
      display: flex;
      flex: 1;
      flex-direction: column;
      min-height: 240px;
      overflow-y: auto;

      :deep(.art-empty-state),
      .track-load-error {
        margin: auto;
      }

      .track-session {
        flex-shrink: 0;
        margin-bottom: 16px;
        overflow: hidden;
        border: 1px solid var(--el-border-color-lighter);
        border-radius: 8px;

        .track-session-head {
          display: flex;
          flex-wrap: wrap;
          gap: 8px 16px;
          align-items: center;
          padding: 10px 14px;
          font-size: 13px;
          color: var(--el-text-color-secondary);
          background: var(--el-fill-color-light);

          .track-session-start {
            font-weight: 600;
            color: var(--el-text-color-primary);
          }

          .track-session-id {
            font-size: 12px;
          }
        }

        .track-event-list {
          .track-event {
            position: relative;
            display: flex;
            flex-wrap: wrap;
            gap: 4px 12px;
            align-items: center;
            padding: 8px 14px;
            font-size: 13px;
            border-top: 1px solid var(--el-border-color-extra-light);

            .track-event-icon {
              width: 18px;
              font-size: 15px;
              color: var(--el-text-color-secondary);
            }

            .track-event-time {
              width: 130px;
              font-family: monospace;
              color: var(--el-text-color-secondary);
            }

            .track-event-label {
              display: inline-flex;
              flex-shrink: 0;
              gap: 6px;
              align-items: center;
              min-width: 172px;
            }

            .track-event-title {
              font-weight: 600;
              white-space: nowrap;
            }

            .track-event-code {
              padding: 1px 6px;
              font-family: var(--art-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
              font-size: 11px;
              line-height: 1.5;
              color: var(--el-text-color-secondary);
              background: var(--el-fill-color-light);
              border-radius: 4px;
            }

            .track-event-summary {
              flex: 1;
              min-width: 160px;
              overflow: hidden;
              text-overflow: ellipsis;
              white-space: nowrap;
            }

            .track-event-api-meta {
              display: inline-flex;
              gap: 8px;
              align-items: center;
              color: var(--el-text-color-secondary);
            }

            .track-event-duration {
              color: var(--el-text-color-secondary);
            }

            .track-event-page {
              max-width: 220px;
              overflow: hidden;
              text-overflow: ellipsis;
              font-size: 12px;
              color: var(--el-text-color-placeholder);
              white-space: nowrap;
            }

            &.track-event-error .track-event-title,
            &.track-event-error .track-event-icon {
              color: var(--el-color-danger);
            }

            &.track-event-api .track-event-icon {
              color: var(--el-color-primary);
            }

            &.track-event-expandable {
              cursor: pointer;

              &:hover {
                background: var(--el-fill-color-light);
              }
            }

            .track-api-detail {
              flex-basis: 100%;
              padding: 10px 12px;
              margin-top: 4px;
              cursor: default;
              background: var(--el-fill-color-lighter);
              border-radius: 6px;

              .track-api-grid {
                display: flex;
                flex-wrap: wrap;
                gap: 6px 20px;
                align-items: center;
                color: var(--el-text-color-regular);
              }

              .track-api-url {
                margin-top: 6px;
                font-family: monospace;
                font-size: 12px;
                color: var(--el-text-color-secondary);
                word-break: break-all;
              }

              .track-api-error {
                margin-top: 6px;
                color: var(--el-color-danger);
              }

              .track-api-body-bar {
                margin-top: 8px;
              }

              .track-body-hint {
                font-size: 12px;
                color: var(--el-text-color-placeholder);
              }

              .track-api-body-view {
                margin-top: 8px;

                .track-api-body-pre {
                  max-height: 320px;
                }
              }
            }
          }
        }
      }

      .track-load-more {
        flex-shrink: 0;
        padding: 8px 0 4px;
        text-align: center;
      }
    }
  }

  .track-devices-truncated {
    margin-bottom: 12px;
  }
</style>
