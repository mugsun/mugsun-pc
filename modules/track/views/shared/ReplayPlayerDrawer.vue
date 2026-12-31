<!-- 会话回放播放器抽屉（回放列表页/错误详情共用）：
     按 detail 块清单按 segmentId 分组、组内逐 seq 拉取块内容（R 信封外裸 JSON，skipEnvelope），
     按分段独立拼接后交由 rrweb-player 渲染（避免多标签/刷新跨段 DOM 节点号碰撞）；多段时提供分段切换。
     播放器下方提供会话事件打点条（事件流按 ts 定位圆点，点击 goto seek）。
     rrweb-player 动态导入独立 chunk，不进入页面首包。 -->
<template>
  <ElDrawer
    v-model="drawerVisible"
    size="min(960px, 100vw)"
    :title="$t('pages.track.shared.drawerTitle', { id: sessionId })"
    destroy-on-close
    @opened="onOpened"
    @closed="onClosed"
  >
    <div v-loading="loading" class="replay-player-wrap">
      <!-- 会话元数据头 -->
      <div v-if="meta" class="replay-meta">
        <ElTag v-if="meta.hasError === 1" size="small" type="danger" effect="plain">{{
          $t('pages.track.shared.hasError')
        }}</ElTag>
        <span>{{ $t('pages.track.shared.visitor') }} {{ meta.distinctId || '-' }}</span>
        <span>{{ $t('pages.track.shared.entry') }} {{ meta.entryPath || '-' }}</span>
        <span
          >{{ $t('pages.track.shared.start') }}
          {{ fmtTrackTime(meta.startTime ?? undefined) }}</span
        >
        <span>{{ $t('pages.track.shared.duration') }} {{ fmtTrackDuration(meta.durationMs) }}</span>
        <span>{{ $t('pages.track.shared.eventsCount', { count: loadedEvents }) }}</span>
        <span>{{ fmtTrackSize(meta.sizeBytes) }}</span>
      </div>
      <div v-if="segments.length > 1" class="replay-segment-bar" data-test="replay-segment-bar">
        <ElRadioGroup v-model="activeSegmentIndex" size="small" @change="onSegmentChange">
          <ElRadioButton v-for="(seg, idx) in segments" :key="seg.segmentId || idx" :value="idx">
            {{ $t('pages.track.shared.segmentLabel', { index: idx + 1 }) }}
          </ElRadioButton>
        </ElRadioGroup>
        <span class="replay-segment-hint">
          {{ $t('pages.track.shared.segmentsHint', { count: segments.length }) }}
        </span>
      </div>
      <ElAlert
        v-if="skippedBlocks > 0 && !errorMsg"
        type="warning"
        :closable="false"
        show-icon
        class="replay-skip-tip"
        :title="$t('pages.track.shared.skippedBlocksTip', { count: skippedBlocks })"
      />
      <ElAlert
        v-if="incompleteTail && !errorMsg"
        type="error"
        :closable="false"
        show-icon
        class="replay-skip-tip"
        :title="$t('pages.track.shared.incompleteTail')"
      />

      <!-- 播放器挂载点（rrweb-player 自建 DOM，禁 v-html） -->
      <div v-show="playerReady" ref="playerRef" class="replay-player"></div>

      <!-- 会话事件打点条：按事件 ts 在会话墙钟区间定位，hover 摘要，点击 seek -->
      <div v-if="eventDots.length" class="track-replay-event-track">
        <ElTooltip
          v-for="(dot, i) in eventDots"
          :key="`${dot.ts}-${i}`"
          placement="top"
          :content="`${dot.eventName} · ${fmtTrackClock(dot.ts)}${dot.urlPath ? ' · ' + dot.urlPath : ''}`"
        >
          <button
            type="button"
            class="track-replay-event-dot"
            :class="`track-replay-event-dot--${dot.cls}`"
            :style="{ left: `${dot.left}%` }"
            @click="gotoEvent(dot)"
          ></button>
        </ElTooltip>
      </div>

      <ArtEmptyState
        scene="empty-chart"
        v-if="!loading && !playerReady && !errorMsg"
        :description="$t('pages.track.shared.emptyReplay')"
      />
      <ElResult v-if="errorMsg" icon="error" :title="errorMsg" />
    </div>
  </ElDrawer>
</template>

<script setup lang="ts">
  import { computed, nextTick, ref, watch, onBeforeUnmount } from 'vue'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import {
    type TrackReplayRow,
    fetchTrackReplayData,
    fetchTrackReplayDetail,
    fetchTrackReplayEvents
  } from '@/api/track'
  import {
    fmtTrackClock,
    fmtTrackDuration,
    fmtTrackSize,
    fmtTrackTime
  } from '@/views/track/shared/useTrackApp'
  import {
    ElAlert,
    ElDrawer,
    ElRadioButton,
    ElRadioGroup,
    ElResult,
    ElTag,
    ElTooltip
  } from 'element-plus'
  import { useI18n } from 'vue-i18n'
  import 'rrweb-player/dist/style.css'
  import {
    assembleReplayBlocks,
    fillSeqGaps,
    groupReplayBlocksBySegment,
    type ReplayEventLike
  } from './replayEvents'

  interface Props {
    visible: boolean
    sessionId: string
    appKey?: string
    errorTs?: number
  }

  interface Emits {
    (e: 'update:visible', value: boolean): void
  }

  const props = defineProps<Props>()
  const emit = defineEmits<Emits>()

  const { t } = useI18n()

  const drawerVisible = computed({
    get: () => props.visible,
    set: (value) => emit('update:visible', value)
  })

  interface LoadedReplaySegment {
    segmentId: string
    events: ReplayEventLike[]
    skippedBlocks: number
    incompleteTail: boolean
    errorMsg: string
    firstTs: number | null
    lastTs: number | null
  }

  const loading = ref(false)
  const playerReady = ref(false)
  const errorMsg = ref('')
  /** 缺块之后再没有全量快照：后续录制不完整 */
  const incompleteTail = ref(false)
  const meta = ref<TrackReplayRow | null>(null)
  const skippedBlocks = ref(0)
  const loadedEvents = ref(0)
  const segments = ref<LoadedReplaySegment[]>([])
  const activeSegmentIndex = ref(0)
  const playerRef = ref<HTMLElement>()
  /** rrweb-player 实例（Svelte 组件，$destroy 卸载；goto 为实例方法，见 dist/rrweb-player.d.ts） */
  let player: {
    $destroy?: () => void
    pause?: () => void
    goto?: (timeOffset: number, play?: boolean) => void
  } | null = null
  /** 加载代际：抽屉快速开合/切换会话时丢弃过期异步结果 */
  let loadGen = 0
  let mountSeq = 0
  // 首次打开按需加载，后续切段仅等待宿主更新。
  let playerClass: (typeof import('rrweb-player'))['default'] | undefined

  // ===== 会话事件打点：事件流按 ts 在墙钟区间定位圆点，点击 goto seek =====
  /** 打点事件流（[{eventName, ts(epochMs), urlPath}] 升序；失败静默降级为空数组不渲染） */
  const replayEvents = ref<Array<{ eventName: string; ts: number; urlPath?: string }>>([])
  /** detail 投影的会话首/末事件时间（epoch ms，可能为 null → 兜底回放起止） */
  const firstEventTs = ref<number | null>(null)
  const lastEventTs = ref<number | null>(null)

  const activeSegment = computed<LoadedReplaySegment | null>(
    () => segments.value[activeSegmentIndex.value] ?? null
  )

  /** 打点区间锚点：多段时优先取当前分段起止时间，单段沿用后端投影或回放 startTime/durationMs */
  const trackFirstTs = computed<number | null>(() => {
    if (segments.value.length > 1 && activeSegment.value?.firstTs != null) {
      return activeSegment.value.firstTs
    }
    return firstEventTs.value ?? activeSegment.value?.firstTs ?? meta.value?.startTime ?? null
  })
  const trackLastTs = computed<number | null>(() => {
    if (segments.value.length > 1 && activeSegment.value?.lastTs != null) {
      return activeSegment.value.lastTs
    }
    if (lastEventTs.value != null) return lastEventTs.value
    if (activeSegment.value?.lastTs != null) return activeSegment.value.lastTs
    const start = meta.value?.startTime
    const duration = meta.value?.durationMs
    return start != null && duration != null ? start + duration : null
  })

  interface EventDot {
    eventName: string
    ts: number
    urlPath?: string
    /** 定位百分比（0..100；可视区间外事件已过滤不打点，钳制仅防御） */
    left: number
    cls: string
  }

  /** 事件名 → 圆点着色类（与细查时间线同色系 el-color 族） */
  const dotClass = (name?: string): string => {
    switch (name) {
      case '$pageview':
        return 'pv'
      case '$click':
        return 'click'
      case '$error':
        return 'error'
      case 'api_request':
        return 'api'
      default:
        return 'other'
    }
  }

  /** 打点圆点集：lastTs<=firstTs 或无事件时为空（打点条不渲染） */
  const eventDots = computed<EventDot[]>(() => {
    const first = trackFirstTs.value
    const last = trackLastTs.value
    if (first == null || last == null || last <= first || replayEvents.value.length === 0) return []
    const span = last - first
    return (
      replayEvents.value
        // 窗内事件才打点：回放可视区间外（SDK 初始化早于 rrweb 开录等）的事件无法 seek 到可见时刻，
        // 钳到两端会堆出一排重叠点（浏览器审查实证：53 事件仅 10 在窗内时 42 点堆 0% 形同损坏），宁可不显示
        .filter((e) => typeof e?.ts === 'number' && e.ts >= first && e.ts <= last)
        .map((e) => ({
          ...e,
          left: Math.min(100, Math.max(0, ((e.ts - first) / span) * 100)),
          cls: dotClass(e.eventName)
        }))
    )
  })

  /** 点击圆点：rrweb 偏移锚 = 区间首事件时间戳，clamp [0, durationMs]，跳转后继续播放 */
  const gotoEvent = (dot: EventDot): void => {
    const first = trackFirstTs.value
    if (!player?.goto || first == null) return
    const segSpan =
      segments.value.length > 1 && trackLastTs.value != null ? trackLastTs.value - first : null
    const durationMs = segSpan ?? meta.value?.durationMs ?? (trackLastTs.value ?? first) - first
    const offsetMs = Math.min(Math.max(dot.ts - first, 0), Math.max(durationMs, 0))
    player.goto(offsetMs, true)
  }

  const destroyPlayer = (): void => {
    try {
      player?.pause?.()
    } catch {
      // 暂停失败时仍需卸载播放器
    }
    try {
      player?.$destroy?.()
    } catch {
      /* 播放器卸除失败无妨 */
    }
    player = null
    playerReady.value = false
    if (playerRef.value) playerRef.value.replaceChildren()
  }

  const mountSegment = async (index: number, gen: number, seekMs?: number): Promise<void> => {
    const seg = segments.value[index]
    if (gen !== loadGen) return
    destroyPlayer()
    if (!seg) return
    activeSegmentIndex.value = index
    skippedBlocks.value = seg.skippedBlocks
    incompleteTail.value = seg.incompleteTail
    loadedEvents.value = seg.events.length
    errorMsg.value = seg.errorMsg
    if (seg.errorMsg || seg.events.length === 0) return

    const seq = ++mountSeq
    const current = () => gen === loadGen && seq === mountSeq && index === activeSegmentIndex.value
    try {
      const Player = (playerClass ??= (await import('rrweb-player')).default)
      if (!current() || !playerRef.value) return
      // v-show 解除 display:none 后再测量，避免播放器按隐藏容器初始化。
      playerReady.value = true
      await nextTick()
      const target = playerRef.value
      if (!current() || !target) return
      // 播放器尺寸随抽屉内容宽自适应（纵向按 16:10 收口，超高会话滚动播放区由播放器内部处理）
      const width = target.clientWidth || target.parentElement?.clientWidth || 880
      player = new Player({
        target,
        props: {
          events: seg.events as NonNullable<
            ConstructorParameters<typeof Player>[0]['data']
          >['events'],
          width,
          height: Math.round(width * 0.62),
          autoPlay: seekMs == null,
          skipInactive: true,
          speedOption: [1, 2, 4, 8]
        }
      })
      if (seekMs != null) player.goto?.(seekMs, true)
    } catch (error) {
      if (!current()) return
      destroyPlayer()
      errorMsg.value =
        error instanceof Error && error.message ? error.message : t('pages.track.shared.loadFailed')
    }
  }

  const onSegmentChange = (val: string | number | boolean | undefined): void => {
    const idx = Number(val)
    if (!Number.isInteger(idx) || idx < 0 || idx >= segments.value.length) return
    void mountSegment(idx, loadGen)
  }

  /** 打开：拉 detail 块清单 → 按 segmentId 分组并逐 seq 拉块 → 分段独立拼接挂载播放器 */
  let opened = false
  let playing = ''
  const identity = () =>
    props.visible && props.sessionId
      ? JSON.stringify([props.appKey, props.sessionId, props.errorTs])
      : ''
  const onOpened = async (): Promise<void> => {
    if (!props.visible) return
    opened = true
    const key = identity()
    if (!key || key === playing) return
    resetPlayer()
    playing = key
    const gen = loadGen
    const sessionId = props.sessionId
    if (!sessionId) return
    loading.value = true
    errorMsg.value = ''
    incompleteTail.value = false
    segments.value = []
    activeSegmentIndex.value = 0
    try {
      const detail = await fetchTrackReplayDetail({ sessionId })
      if (gen !== loadGen) return
      if (props.appKey && detail?.replay?.appKey && props.appKey !== detail.replay.appKey) {
        errorMsg.value = t('pages.track.shared.loadFailed')
        return
      }
      meta.value = detail?.replay ?? null
      firstEventTs.value = detail?.replay?.firstEventTs ?? null
      lastEventTs.value = detail?.replay?.lastEventTs ?? null
      // 打点事件流与块加载并行发起（showErrorMessage 已关，失败静默降级空数组不显示打点条）；
      // appKey 为后端必填参数（@RequestParam），取自 detail 投影
      const eventsPromise = fetchTrackReplayEvents({
        appKey: detail?.replay?.appKey,
        sessionId
      }).catch(() => [])
      const groups = groupReplayBlocksBySegment(detail?.blocks ?? [])
      if (groups.length === 0) {
        errorMsg.value = t('pages.track.shared.noBlocks')
        return
      }

      const loaded: LoadedReplaySegment[] = []
      for (const group of groups) {
        const perBlock: Array<ReplayEventLike[] | null> = []
        let rawCount = 0
        let skipped = 0
        let blockMsg = ''
        for (const seq of fillSeqGaps(group.seqs)) {
          if (seq === null) {
            perBlock.push(null)
            skipped++
            continue
          }
          try {
            const chunk = await fetchTrackReplayData({
              sessionId,
              seq,
              ...(group.segmentId ? { segmentId: group.segmentId } : {})
            })
            // skipEnvelope 下后端错误信封也会原样返回，须按数组形态甄别
            if (Array.isArray(chunk)) {
              rawCount += chunk.length
              perBlock.push(chunk)
            } else {
              perBlock.push(null)
              skipped++
              if (!blockMsg && typeof chunk?.msg === 'string') blockMsg = chunk.msg
            }
          } catch (err: unknown) {
            perBlock.push(null)
            skipped++
            const msg = (err as { data?: { msg?: unknown } })?.data?.msg
            if (!blockMsg && typeof msg === 'string') blockMsg = msg
          }
          if (gen !== loadGen) return
        }
        if (rawCount === 0) {
          loaded.push({
            segmentId: group.segmentId,
            events: [],
            skippedBlocks: skipped,
            incompleteTail: false,
            errorMsg: blockMsg || t('pages.track.shared.allBlocksMissing'),
            firstTs: null,
            lastTs: null
          })
          continue
        }
        const assembled = assembleReplayBlocks(perBlock)
        if (assembled.noSnapshot) {
          loaded.push({
            segmentId: group.segmentId,
            events: [],
            skippedBlocks: skipped,
            incompleteTail: false,
            errorMsg: t('pages.track.shared.noSnapshot'),
            firstTs: null,
            lastTs: null
          })
          continue
        }
        const timestamps = assembled.events
          .map((e) => e.timestamp)
          .filter((ts): ts is number => typeof ts === 'number')
        loaded.push({
          segmentId: group.segmentId,
          events: assembled.events,
          skippedBlocks: skipped,
          incompleteTail: assembled.incompleteTail,
          errorMsg: '',
          firstTs: timestamps.length ? timestamps[0] : null,
          lastTs: timestamps.length ? timestamps[timestamps.length - 1] : null
        })
      }

      segments.value = loaded
      // 错误发生时可能已刷新页面。优先选时间覆盖错误的可播放段，落在缺口时定位到最近边界。
      const anchor = props.errorTs
      let index = loaded.findIndex((seg) => !seg.errorMsg && seg.events.length > 0)
      let seekMs: number | undefined
      let nearest = Infinity
      if (anchor != null && Number.isFinite(anchor)) {
        loaded.forEach((seg, i) => {
          if (seg.errorMsg || seg.firstTs == null || seg.lastTs == null) return
          const target = Math.max(seg.firstTs, Math.min(anchor, seg.lastTs))
          const distance = Math.abs(anchor - target)
          if (distance < nearest) {
            nearest = distance
            index = i
            seekMs = target - seg.firstTs
          }
        })
      }
      await mountSegment(Math.max(0, index), gen, seekMs)
      if (gen !== loadGen) return

      // 汇合打点事件流（与块加载并行发起；过期代际结果丢弃）
      const sessionEvents = await eventsPromise
      if (gen !== loadGen) return
      replayEvents.value = Array.isArray(sessionEvents) ? sessionEvents : []
    } catch (e: unknown) {
      if (gen !== loadGen) return
      errorMsg.value =
        e instanceof Error && e.message ? e.message : t('pages.track.shared.loadFailed')
    } finally {
      if (gen === loadGen) loading.value = false
    }
  }

  /** 关闭：销毁播放器（iframe/计时器释放）+ 复位状态，下次打开重新拉取 */
  const resetPlayer = (): void => {
    playing = ''
    loadGen++
    destroyPlayer()
    loading.value = false
    errorMsg.value = ''
    meta.value = null
    skippedBlocks.value = 0
    incompleteTail.value = false
    loadedEvents.value = 0
    segments.value = []
    activeSegmentIndex.value = 0
    replayEvents.value = []
    firstEventTs.value = null
    lastEventTs.value = null
  }
  const onClosed = () => {
    if (props.visible) return
    opened = false
    resetPlayer()
  }
  watch(
    identity,
    (key) => {
      if (!props.visible) onClosed()
      else if (!key) resetPlayer()
      else if (opened) void onOpened()
    },
    { flush: 'pre' }
  )
  onBeforeUnmount(resetPlayer)
</script>

<style lang="scss" scoped>
  .replay-player-wrap {
    display: flex;
    flex-direction: column;
    min-height: 100%;

    .replay-meta {
      display: flex;
      flex-wrap: wrap;
      gap: 8px 16px;
      align-items: center;
      margin-bottom: 12px;
      font-size: 13px;
      color: var(--el-text-color-secondary);
    }

    .replay-segment-bar {
      display: flex;
      flex-wrap: wrap;
      gap: 8px 12px;
      align-items: center;
      margin-bottom: 12px;

      .replay-segment-hint {
        font-size: 12px;
        color: var(--el-text-color-secondary);
      }
    }

    .replay-skip-tip {
      margin-bottom: 12px;
    }

    .replay-player {
      width: 100%;
      overflow: hidden;
      border: 1px solid var(--el-border-color-lighter);
      border-radius: 8px;

      // rrweb-player 自带深色控制条，此处仅约束整体不溢出抽屉
      :deep(.rr-player) {
        width: 100% !important;
      }
    }

    // 会话事件打点条：28px 横向 track，圆点按事件类型着色（el-color 族，明暗双兼容）
    .track-replay-event-track {
      position: relative;
      height: 28px;
      margin-top: 8px;
      background: var(--el-fill-color-light);
      border: 1px solid var(--el-border-color-lighter);
      border-radius: 6px;

      .track-replay-event-dot {
        position: absolute;
        top: 50%;
        width: 8px;
        height: 8px;
        padding: 0;
        cursor: pointer;
        background: var(--el-color-info);
        border: none;
        border-radius: 50%;
        transform: translate(-50%, -50%);
        transition: transform 0.15s;

        &:hover {
          transform: translate(-50%, -50%) scale(1.6);
        }

        &--pv {
          background: var(--el-color-primary);
        }

        &--click {
          background: var(--el-color-success);
        }

        &--error {
          background: var(--el-color-danger);
        }

        &--api {
          background: var(--el-color-warning);
        }

        &--other {
          background: var(--el-color-info);
        }
      }
    }
  }
</style>
