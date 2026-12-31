<!-- 用户细查：用户/访客 + 时间范围（≤7 天）→ 会话分组行为时间线
     （页面/点击/错误/接口混排流式列表，非表格）→ api_request 展开请求详情与响应体
     （JSON 美化，纯文本渲染；读取留痕由后端审计）→ 会话跳回放 -->
<template>
  <div class="track-user-page art-full-height rr-block" data-track-mask>
    <!-- 工具栏：应用选择（看板共享选中态）+ 用户/访客切换 + 时间范围 + 查询 -->
    <div class="track-toolbar">
      <div class="track-field">
        <ElSelect
          v-model="appKey"
          :loading="appsLoading"
          :placeholder="$t('pages.track.shared.appPlaceholder')"
          class="track-app-select"
        >
          <ElOption v-for="o in appOptions" :key="o.value" :label="o.label" :value="o.value" />
        </ElSelect>
        <span v-if="submitted && appHint" role="alert">{{ appHint }}</span>
      </div>
      <ElRadioGroup v-model="idMode">
        <ElRadioButton value="user">{{ $t('pages.track.user.modeUser') }}</ElRadioButton>
        <ElRadioButton value="guest">{{ $t('pages.track.user.modeGuest') }}</ElRadioButton>
      </ElRadioGroup>
      <div class="track-field">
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
        <span v-if="submitted && targetHint" role="alert">{{ targetHint }}</span>
      </div>
      <div class="track-field">
        <ElDatePicker
          v-model="timeRange"
          type="datetimerange"
          :range-separator="$t('pages.track.user.rangeSeparator')"
          :start-placeholder="$t('pages.track.user.startPlaceholder')"
          :end-placeholder="$t('pages.track.user.endPlaceholder')"
          :format="narrow ? 'YYYY-MM-DD HH:mm' : 'YYYY-MM-DD HH:mm:ss'"
          class="track-time-range"
        />
        <span v-if="submitted && rangeHint" role="alert">{{ rangeHint }}</span>
      </div>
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
          <div v-if="records.length" class="quick-filter">
            <div class="filter-buttons" role="group" :aria-label="t('c6TrackRum.user.filter')">
              <ElButton
                v-for="filter in quickFilters"
                :key="filter.value"
                size="small"
                data-gate-action="query"
                :aria-pressed="filterName === filter.value"
                :type="filterName === filter.value ? 'primary' : 'default'"
                @click="filterName = filter.value"
                >{{ filter.label }}</ElButton
              >
            </div>
            <ElInput
              v-model="keyword"
              clearable
              :maxlength="128"
              :placeholder="t('c6TrackRum.user.search')"
              :aria-label="t('c6TrackRum.user.search')"
              @keydown.esc="keyword = ''"
            >
              <template #prefix><ArtSvgIcon icon="ri:search-line" /></template>
            </ElInput>
          </div>
          <ArtEmptyState
            v-if="records.length && !sessionGroups.length"
            scene="empty-chart"
            :description="t('c6TrackRum.user.noMatch')"
          >
            <template #actions
              ><ElButton data-gate-action="query" @click="clearFilters">{{
                t('c6TrackRum.user.clear')
              }}</ElButton></template
            >
          </ArtEmptyState>
          <!-- 会话分组卡片：头（开始时间/持续/页面数/回放入口）+ 组内事件按时间倒序 -->
          <div
            v-for="group in sessionGroups"
            :key="group.key"
            class="track-session rr-block"
            data-track-mask
          >
            <div class="track-session-head">
              <span class="track-session-start">{{ fmtTrackTime(group.startTs) }}</span>
              <span>{{
                $t('pages.track.user.durationValue', {
                  duration: fmtTrackDuration(group.endTs - group.startTs)
                })
              }}</span>
              <span>{{ $t('pages.track.shared.page') }} {{ group.pageCount }}</span>
              <span class="track-session-id rr-block" data-track-mask>{{
                $t('pages.track.user.sessionLine', { id: group.sessionId })
              }}</span>
              <ElButton
                data-gate-action="query"
                v-if="
                  group.hasReplay && group.sessionId !== '-' && hasPerm('sys:track-replay:view')
                "
                link
                type="primary"
                size="small"
                class="track-session-replay"
                @click="openReplay(group.sessionId)"
              >
                <ArtSvgIcon icon="ri:play-circle-line" class="btn-icon" />
                {{ t('pages.track.errorIssue.openReplay') }}
              </ElButton>
              <ElButton
                v-if="
                  group.hasReplay && group.sessionId !== '-' && hasPerm('sys:track-replay:view')
                "
                data-gate-action="query"
                type="primary"
                link
                size="small"
                @click="goReplay(group.sessionId)"
              >
                {{ t('c6TrackRum.user.replayPage') }}
              </ElButton>
            </div>

            <div class="track-event-list">
              <TimelineEvent
                v-for="item in group.events"
                :key="item.event.eventId"
                :item="item"
                :keyword="keyword"
                :expanded="expandedId === item.event.eventId"
                @toggle="toggleExpand(item.event.eventId)"
              />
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
    <ReplayPlayerDrawer
      v-model:visible="replayVisible"
      :session-id="replaySessionId"
      :app-key="appKey"
    />
  </div>
</template>

<script setup lang="ts">
  import { useTrackQuery } from '../shared/useTrackQuery'
  import { computed, onBeforeUnmount, onDeactivated, ref, shallowRef, watch } from 'vue'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import {
    fetchTrackUserTimeline,
    type TrackUserTimelineQuery,
    type TrackUserTimelineResult
  } from '@/api/track'
  import { useI18n } from 'vue-i18n'
  import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
  import { fetchUserPage } from '@/api/user'
  import { isNetworkError } from '@/utils/http/error'
  import { fmtTrackDuration, fmtTrackTime, useTrackApp } from '@/views/track/shared/useTrackApp'
  import { hasPerm } from '@/utils/permission'
  import { replayTarget } from '../replay/modules/replay-helpers'
  import TimelineEvent from './modules/TimelineEvent.vue'
  import {
    describeEvent,
    groupSessions,
    filterSessions,
    type TimelineEvent as EventRow
  } from './modules/timeline-helpers'
  import { useWindowSize } from '@vueuse/core'
  import ReplayPlayerDrawer from '../replay/modules/ReplayDiagnosticsDrawer.vue'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import {
    ElAlert,
    ElButton,
    ElDatePicker,
    ElInput,
    ElOption,
    ElRadioButton,
    ElRadioGroup,
    ElSelect
  } from 'element-plus'

  defineOptions({ name: 'TrackUser' })
  const { width: viewportWidth } = useWindowSize()
  /** 窄屏日期框不显示秒 */
  const narrow = computed(() => viewportWidth.value <= 640)

  const { t } = useI18n()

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
  const userSearch = useTrackQuery(
    () => JSON.stringify([appKey.value, idMode.value]),
    () => {
      userOptions.value = []
    }
  )
  const { loading: userSearching } = userSearch
  const distinctId = ref('')
  /** 时间范围（默认近 1 天；查询时硬校验 ≤7 天） */
  const timeRange = ref<[Date, Date]>([new Date(Date.now() - 24 * 3600 * 1000), new Date()])

  const route = useRoute()
  const initialRoutePath = route.path

  /** 用户选择器远程搜索：既有 /system/user/page?username=（records 含 id/username/nickname） */
  const searchUsers = async (keyword: string): Promise<void> => {
    await userSearch.run(
      () => fetchUserPage({ pageNum: 1, pageSize: 20, username: keyword || undefined }),
      (resp) => {
        userOptions.value = (resp?.records ?? []).flatMap((u) =>
          u.id == null
            ? []
            : [
                {
                  id: u.id,
                  label: t('pages.track.user.userOptionLabel', {
                    name: u.nickname || u.username,
                    account: `@${u.username}`
                  })
                }
              ]
        )
      },
      () => {
        userOptions.value = []
      }
    )
  }

  const records = shallowRef<EventRow[]>([])
  const nextCursor = ref<string | null>(null)
  /** 按 userId 查询时服务端最多归并 1000 台设备；超出时 devicesTruncated=true，提示改按 distinctId 查 */
  const devicesTruncated = ref(false)
  const deviceCount = ref(0)
  const loading = ref(false)
  const loadingMore = ref(false)
  /** 是否已发起过查询（区分「未选用户」与「无数据」空态） */
  const searched = ref(false)

  const filterName = ref('')
  const keyword = ref('')
  const quickFilters = computed(() => [
    { value: '', label: t('pages.track.shared.all') },
    { value: '$error', label: t('pages.track.user.eventError') },
    { value: 'api_request', label: t('pages.track.user.eventApi') },
    { value: '$click', label: t('pages.track.user.eventClick') },
    { value: '$pageview', label: t('pages.track.user.eventPageview') }
  ])
  function clearFilters() {
    filterName.value = ''
    keyword.value = ''
  }
  const sessions = computed(() => groupSessions(records.value.map((e) => describeEvent(e, t))))
  const sessionGroups = computed(() =>
    filterSessions(sessions.value, filterName.value, keyword.value)
  )

  /** 最近一次已校验并提交的查询快照，供 loadMore 游标翻页复用，防脏表单条件绕过校验 */
  type TimelineQuery = Readonly<TrackUserTimelineQuery>
  const committedQuery = shallowRef<TimelineQuery | null>(null)
  const moreFailed = ref(false)
  let queryGeneration = 0

  const submitted = ref(false)
  const appHint = computed(() => (appKey.value ? '' : t('pages.track.user.needApp')))
  const identity = computed(() =>
    idMode.value === 'user' ? userId.value : distinctId.value.trim()
  )
  const targetHint = computed(() => {
    if (identity.value != null && identity.value !== '') return ''
    return t(
      idMode.value === 'user'
        ? 'pages.track.user.selectUserWarn'
        : 'pages.track.user.inputGuestWarn'
    )
  })
  const rangeHint = computed(() => {
    const [start, end] = timeRange.value ?? []
    const span = end?.getTime() - start?.getTime()
    if (!Number.isFinite(span) || span < 0) return t('pages.track.user.selectRangeWarn')
    return span > RANGE_MAX_MS ? t('pages.track.user.rangeTooLongWarn') : ''
  })

  const search = async (): Promise<void> => {
    submitted.value = true
    const target = identity.value
    if (appHint.value || target == null || targetHint.value || rangeHint.value) return
    submitted.value = false
    const [start, end] = timeRange.value
    const snapshot = Object.freeze({
      appKey: appKey.value,
      startTs: start.getTime(),
      endTs: end.getTime(),
      pageSize: PAGE_SIZE,
      ...(idMode.value === 'user' ? { userId: target } : { distinctId: String(target) })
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
    let resp: TrackUserTimelineResult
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
    expandedId.value = undefined
    clearFilters()
    replayVisible.value = false
  }

  // 应用或身份口径切换：旧时间线结果与翻页快照立即作废，防误导展示及脏参数翻页
  watch([appKey, idMode, userId, distinctId, timeRange], resetTimeline, { flush: 'sync' })
  onBeforeUnmount(resetTimeline)

  const expandedId = ref<EventRow['eventId']>()
  function toggleExpand(id: EventRow['eventId']) {
    expandedId.value = expandedId.value === id ? undefined : id
  }

  const router = useRouter()
  function goReplay(sessionId: string) {
    if (sessionId.trim() && hasPerm('sys:track-replay:view')) {
      void router.push(replayTarget(appKey.value, sessionId))
    }
  }

  // ===== 回放抽屉 =====
  const replayVisible = ref(false)
  const replaySessionId = ref('')
  const openReplay = (sessionId: string): void => {
    if (!sessionId.trim() || !hasPerm('sys:track-replay:view')) return
    replaySessionId.value = sessionId
    replayVisible.value = true
  }

  const closeOverlays = (): void => {
    replayVisible.value = false
  }

  // 初始化完成后再应用深链，兼容 KeepAlive 下复用同一路由和切换访客。
  watch(
    () => [route.path, route.query.userId, route.query.distinctId, route.query.appKey],
    () => {
      if (route.path !== initialRoutePath) return
      const { appKey: app, userId: uid, distinctId: visitor } = route.query
      const key = typeof app === 'string' ? app.trim() : ''
      const rawId = typeof uid === 'string' ? uid.trim() : ''
      const guest = typeof visitor === 'string' ? visitor.trim() : ''
      if (key) appKey.value = key
      if (!rawId && !guest) {
        userId.value = undefined
        distinctId.value = ''
        resetTimeline()
        return
      }
      // timeline 的 userId 为 Long；访客标识不能被转成数值或丢失前导字符。
      distinctId.value = guest
      if (/^\d+$/.test(rawId)) {
        idMode.value = 'user'
        userId.value = rawId
        if (!userOptions.value.some((u) => String(u.id) === rawId)) {
          userOptions.value = [{ id: rawId, label: rawId }, ...userOptions.value]
        }
      } else if (guest) {
        idMode.value = 'guest'
        userId.value = undefined
      } else {
        userId.value = undefined
        resetTimeline()
        return
      }
      if (key) {
        const end = Date.now()
        timeRange.value = [new Date(end - RANGE_MAX_MS), new Date(end)]
        void search()
      }
    },
    { immediate: true }
  )

  onDeactivated(closeOverlays)
  onBeforeRouteLeave(() => {
    closeOverlays()
  })
</script>

<style lang="scss" scoped>
  .track-user-page {
    overflow-y: auto;

    .track-field {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
      max-width: 100%;

      [role='alert'] {
        font-size: 12px;
        color: var(--el-color-danger);
        overflow-wrap: anywhere;
      }
    }

    .track-toolbar {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      align-items: center;
      margin-bottom: 16px;

      .track-field > * {
        max-width: 100%;
      }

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
        .track-field,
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

    .quick-filter,
    .filter-buttons {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;

      .el-button {
        margin: 0;
      }
    }

    .quick-filter {
      margin-bottom: 12px;

      .el-input {
        flex: 1 1 220px;
        max-width: 360px;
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
            overflow-wrap: anywhere;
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
