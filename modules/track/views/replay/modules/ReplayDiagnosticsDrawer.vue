<template>
  <ElDrawer
    class="rr-block"
    data-track-mask
    v-model="drawerVisible"
    size="min(960px, 100vw)"
    :title="$t('pages.track.shared.drawerTitle', { id: sessionId })"
    destroy-on-close
    @opened="onOpened"
    @closed="onClosed"
  >
    <div v-loading="loading" class="replay-player-wrap rr-block" data-track-mask>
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
        <span>{{
          $t('pages.track.shared.eventsCount', { count: active?.events.length ?? 0 })
        }}</span>
        <span>{{ fmtTrackSize(meta.sizeBytes) }}</span>
      </div>
      <div v-if="segments.length > 1" class="replay-segment-bar" data-test="replay-segment-bar">
        <ElRadioGroup :model-value="activeSegmentIndex" size="small" @change="onSegmentChange">
          <ElRadioButton v-for="(_, idx) in segments" :key="idx" :value="idx">
            {{ $t('pages.track.shared.segmentLabel', { index: idx + 1 }) }}
          </ElRadioButton>
        </ElRadioGroup>
        <span class="replay-segment-hint">
          {{ $t('pages.track.shared.segmentsHint', { count: segments.length }) }}
        </span>
      </div>
      <ElAlert
        v-if="active && active.skipped > 0 && !errorMsg"
        type="warning"
        :closable="false"
        show-icon
        class="replay-skip-tip"
        :title="$t('pages.track.shared.skippedBlocksTip', { count: active.skipped })"
      />
      <ElAlert
        v-if="active?.incomplete && !errorMsg"
        type="error"
        :closable="false"
        show-icon
        class="replay-skip-tip"
        :title="$t('pages.track.shared.incompleteTail')"
      />

      <div v-show="ready" ref="host" class="replay-player rr-block" data-track-mask />
      <template v-if="ready">
        <div class="control-row">
          <ElButton data-gate-action="query" size="small" @click="togglePlay">
            {{ playing ? t('c6TrackRum.replay.pause') : t('pages.track.replay.play') }}
          </ElButton>
          <span class="clock">{{ offsetLabel(position) }} / {{ offsetLabel(duration) }}</span>
          <input
            type="range"
            min="0"
            :max="duration"
            :value="position"
            :aria-label="t('c6TrackRum.replay.seek')"
            @input="seek(Number(($event.target as HTMLInputElement).value), playing)"
          />
        </div>
        <div class="control-row">
          <ElRadioGroup
            size="small"
            :model-value="options.speed"
            :aria-label="t('c6TrackRum.replay.speed')"
            @change="setSpeed"
          >
            <ElRadioButton v-for="speed in speeds" :key="speed" :value="speed"
              >{{ speed }}×</ElRadioButton
            >
          </ElRadioGroup>
          <ElSwitch
            :model-value="options.skipInactive"
            :active-text="t('c6TrackRum.replay.skip')"
            @change="setSkip"
          />
          <ElButton data-gate-action="query" size="small" @click="share">
            <ArtSvgIcon icon="ri:file-copy-line" class="btn-icon" />{{
              t('c6TrackRum.replay.share')
            }}
          </ElButton>
        </div>
        <div v-if="markers.length" class="track-replay-event-track">
          <button
            v-for="(dot, i) in markers"
            :key="i"
            type="button"
            data-gate-action="query"
            class="track-replay-event-dot"
            :class="`track-replay-event-dot--${dot.kind}`"
            :style="{ left: dot.left + '%' }"
            :title="dot.eventName + ' · ' + fmtTrackClock(dot.ts)"
            :aria-label="dot.eventName + ' ' + offsetLabel(dot.offset)"
            @click="seek(dot.offset)"
          />
        </div>
        <div
          v-if="diagnostics.length"
          class="diagnostics"
          :aria-label="t('c6TrackRum.replay.markers')"
          role="group"
        >
          <ElButton
            v-for="(dot, i) in diagnostics"
            :key="i"
            data-gate-action="query"
            plain
            round
            size="small"
            :type="dot.kind === 'error' ? 'danger' : dot.kind === 'click' ? 'success' : 'primary'"
            @click="seek(dot.offset)"
          >
            <ArtSvgIcon
              :icon="
                dot.kind === 'error'
                  ? 'ri:bug-line'
                  : dot.kind === 'click'
                    ? 'ri:cursor-line'
                    : 'ri:window-line'
              "
              class="btn-icon"
            />
            {{ t('c6TrackRum.replay.' + dot.kind) }} · {{ offsetLabel(dot.offset) }}
          </ElButton>
        </div>
        <ElAlert
          v-if="markersFailed"
          :title="t('c6TrackRum.replay.eventsFailed')"
          type="warning"
          :closable="false"
        >
          <ElButton data-gate-action="query" size="small" @click="loadMarkers(generation)">{{
            t('common.session.retry')
          }}</ElButton>
        </ElAlert>
      </template>
      <ElResult v-if="errorMsg" icon="error" :title="errorMsg">
        <template #extra>
          <ElButton data-gate-action="query" @click="retry">{{
            t('common.session.retry')
          }}</ElButton>
        </template>
      </ElResult>
      <ArtEmptyState
        v-else-if="!loading && !ready"
        scene="empty-chart"
        :description="t('pages.track.shared.emptyReplay')"
      />
    </div>
  </ElDrawer>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { useRouter } from 'vue-router'
  import {
    ElAlert,
    ElButton,
    ElDrawer,
    ElMessage,
    ElRadioGroup,
    ElRadioButton,
    ElResult,
    ElSwitch,
    ElTag
  } from 'element-plus'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { copyText } from '@/utils/clipboard'
  import { fetchTrackReplayDetail, fetchTrackReplayEvents, type TrackReplayRow } from '@/api/track'
  import {
    fmtTrackTime,
    fmtTrackClock,
    fmtTrackDuration,
    fmtTrackSize
  } from '../../shared/useTrackApp'
  import { loadSegments, type ReplaySegment } from './load-segments'
  import {
    speeds,
    playbackOptions,
    clampOffset,
    offsetLabel,
    replayLink,
    replayTarget,
    replayPosition,
    replayMarkers,
    type SessionEvent
  } from './replay-helpers'
  import 'rrweb-player/dist/style.css'

  const props = defineProps<{
    visible: boolean
    appKey?: string
    sessionId: string
    offset?: number
    segment?: number
    errorTs?: number
  }>()
  const emit = defineEmits<{ 'update:visible': [value: boolean] }>()
  const drawerVisible = computed({
    get: () => props.visible,
    set: (value) => emit('update:visible', value)
  })
  const { t } = useI18n()
  const router = useRouter()
  const meta = shallowRef<TrackReplayRow>()
  const segments = shallowRef<ReplaySegment[]>([])
  const events = shallowRef<SessionEvent[]>([])
  const activeSegmentIndex = ref(0)
  const active = computed(() => segments.value[activeSegmentIndex.value])
  const duration = computed(() => (active.value ? active.value.last - active.value.first : 0))
  const markers = computed(() =>
    active.value ? replayMarkers(events.value, active.value.first, active.value.last) : []
  )
  const diagnostics = computed(() =>
    markers.value.filter(({ kind }) => kind !== 'api' && kind !== 'other')
  )
  const host = ref<HTMLElement>()
  const options = ref(playbackOptions())
  const ready = ref(false)
  const loading = ref(false)
  const playing = ref(false)
  const position = ref(0)
  const errorMsg = ref('')
  const markersFailed = ref(false)
  let player: InstanceType<typeof import('rrweb-player').default> | undefined
  let timer: ReturnType<typeof setInterval> | undefined
  let generation = 0
  let mountId = 0
  let opened = false
  let loaded = ''

  function setSpeed(speed: unknown) {
    options.value = playbackOptions(speed, options.value.skipInactive)
    player?.setSpeed(options.value.speed)
  }

  function setSkip(skip: unknown) {
    options.value = playbackOptions(options.value.speed, skip)
    player?.getReplayer().setConfig({ skipInactive: options.value.skipInactive })
  }

  function currentTime() {
    return clampOffset(player?.getReplayer?.().getCurrentTime() ?? position.value, duration.value)
  }

  function seek(ms: number, play = true) {
    if (!player) return
    position.value = clampOffset(ms, duration.value)
    player.goto(position.value, play)
    playing.value = play
  }

  function togglePlay() {
    if (playing.value) {
      position.value = currentTime()
      player?.pause()
      playing.value = false
    } else seek(position.value >= duration.value ? 0 : position.value)
  }

  async function share() {
    if (!meta.value?.appKey || !ready.value) return
    const target = replayTarget(
      meta.value.appKey,
      props.sessionId,
      currentTime(),
      activeSegmentIndex.value
    )
    const url = replayLink(window.location.href, router.resolve(target).href)
    if (await copyText(url)) ElMessage.success(t('c6TrackRum.copied'))
    else ElMessage.error(t('c6TrackRum.copyFailed'))
  }

  function dispose() {
    mountId++
    clearInterval(timer)
    ready.value = false
    playing.value = false
    position.value = 0
    try {
      player?.pause?.()
    } catch {
      /* continue teardown */
    }
    try {
      if (player && '$destroy' in player && typeof player.$destroy === 'function') player.$destroy()
      else if (player && 'destroy' in player && typeof player.destroy === 'function')
        player.destroy()
    } finally {
      player = undefined
      host.value?.replaceChildren()
    }
  }

  async function mountSegment(index: number, time = 0) {
    const segment = segments.value[index]
    if (!segment) return
    dispose()
    const id = mountId
    activeSegmentIndex.value = index
    errorMsg.value = segment.error ? t('pages.track.shared.' + segment.error) : ''
    if (segment.error) return
    try {
      const { default: Player } = await import('rrweb-player')
      if (id !== mountId || !host.value) return
      const width = host.value.parentElement?.clientWidth || 880
      type PlayerProps = NonNullable<ConstructorParameters<typeof Player>[0]['props']>
      player = new Player({
        target: host.value,
        props: {
          events: segment.events as PlayerProps['events'],
          width,
          height: Math.round(width * 0.62),
          autoPlay: !time,
          showController: false,
          speedOption: [...speeds],
          ...options.value
        }
      })
      ready.value = true
      playing.value = true
      if (time) seek(time)
      player.getReplayer?.().on('finish', () => {
        if (id !== mountId) return
        playing.value = false
        position.value = duration.value
      })
      timer = setInterval(() => {
        if (playing.value) position.value = currentTime()
      }, 200)
    } catch {
      if (id === mountId) {
        dispose()
        errorMsg.value = t('pages.track.shared.loadFailed')
      }
    }
  }

  function onSegmentChange(value: unknown) {
    if (typeof value === 'number') void mountSegment(value)
  }

  async function loadMarkers(gen: number) {
    if (!meta.value?.appKey) return
    markersFailed.value = false
    try {
      const result = await fetchTrackReplayEvents({
        appKey: meta.value.appKey,
        sessionId: props.sessionId
      })
      if (gen === generation) events.value = Array.isArray(result) ? result : []
    } catch {
      if (gen === generation) markersFailed.value = true
    }
  }

  function reset() {
    generation++
    loaded = ''
    dispose()
    loading.value = false
    errorMsg.value = ''
    events.value = []
    segments.value = []
    activeSegmentIndex.value = 0
    meta.value = undefined
    markersFailed.value = false
  }

  const identity = computed(() =>
    props.visible && props.sessionId ? JSON.stringify([props.appKey, props.sessionId]) : ''
  )

  async function applyPosition() {
    const { index, time } = replayPosition(
      segments.value,
      props.segment,
      props.offset,
      props.errorTs
    )
    if (ready.value && index === activeSegmentIndex.value) seek(time)
    else await mountSegment(index, time)
  }

  async function onOpened() {
    if (!identity.value) return
    opened = true
    if (loaded === identity.value) return
    reset()
    loaded = identity.value
    loading.value = true
    const gen = generation
    const sessionId = props.sessionId
    try {
      const detail = await fetchTrackReplayDetail({ sessionId })
      if (gen !== generation) return
      if (
        !detail?.replay?.appKey ||
        (props.appKey && detail.replay.appKey !== props.appKey) ||
        (detail.replay.sessionId && detail.replay.sessionId !== sessionId)
      ) {
        errorMsg.value = t('pages.track.shared.loadFailed')
        return
      }
      meta.value = detail.replay
      void loadMarkers(gen)
      const result = await loadSegments(sessionId, detail.blocks ?? [], () => gen === generation)
      if (gen !== generation) return
      segments.value = result
      if (!result.length) errorMsg.value = t('pages.track.shared.noBlocks')
      else await applyPosition()
    } catch {
      if (gen === generation) errorMsg.value = t('pages.track.shared.loadFailed')
    } finally {
      if (gen === generation) loading.value = false
    }
  }

  function retry() {
    loaded = ''
    void onOpened()
  }

  function onClosed() {
    if (props.visible) return
    opened = false
    reset()
  }

  watch(identity, (key) => {
    if (!key) {
      if (props.visible) reset()
      else onClosed()
    } else if (opened) void onOpened()
  })
  watch(
    () => [props.offset, props.segment, props.errorTs],
    () => {
      if (loaded === identity.value && segments.value.length) void applyPosition()
    }
  )
  onBeforeUnmount(reset)
</script>
<style lang="scss" scoped>
  .replay-player-wrap {
    display: flex;
    flex-direction: column;
    min-height: 100%;
    overflow-wrap: anywhere;

    .control-row,
    .diagnostics {
      display: flex;
      flex-wrap: wrap;
      gap: 8px 12px;
      align-items: center;
      margin: 12px 0 0;

      .el-button {
        margin: 0;
      }

      .clock {
        font-size: 13px;
        font-variant-numeric: tabular-nums;
      }

      input {
        flex: 1;
        min-width: 100px;
        accent-color: var(--el-color-primary);
      }
    }

    .diagnostics {
      max-height: 144px;
      padding: 4px;
      overflow-y: auto;
    }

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

        &--route {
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
