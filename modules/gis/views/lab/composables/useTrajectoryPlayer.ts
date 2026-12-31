import { computed, onBeforeUnmount, onDeactivated, ref, shallowRef, watch } from 'vue'
import type { OlPlaybackHandle, PlaybackSample } from '@/gis/olPlayback'
import { buildTrajectory, interpolateAtTime, type Trajectory } from '@/gis/trajectory'

export const playbackRates = [0.5, 1, 2, 4, 8] as const

interface PlaybackRenderer {
  attach: (
    samples: PlaybackSample[],
    durationSec: number,
    onTick: (state: { clock: number }) => void
  ) => OlPlaybackHandle
  center: (coordinates: [number, number]) => void
  cancelCamera: () => void
}

export function useTrajectoryPlayer() {
  const track = shallowRef(buildTrajectory([]))
  const playing = ref(false)
  const speed = ref<(typeof playbackRates)[number]>(1)
  const followCamera = ref(false)
  const clock = ref(0)
  const telemetry = computed(() => interpolateAtTime(track.value, clock.value))
  const totalMeters = computed(() => track.value.totalMeters)
  let handle: OlPlaybackHandle | undefined
  let renderer: PlaybackRenderer | undefined
  let generation = 0

  function follow() {
    if (followCamera.value && telemetry.value) renderer?.center(telemetry.value.coordinates)
  }
  watch(followCamera, follow, { flush: 'sync' })
  watch(speed, (rate) => handle?.setSpeed(rate), { flush: 'sync' })

  function pause() {
    handle?.pause()
    playing.value = false
  }
  function play() {
    if (!handle || playing.value) return
    if (clock.value >= track.value.duration) handle.seek(0)
    playing.value = true
    handle.play()
  }
  function reset() {
    handle?.stop()
    playing.value = false
    clock.value = 0
  }
  function seek(ratio: number) {
    if (!handle || !Number.isFinite(ratio)) return
    const target = Math.min(1, Math.max(0, ratio))
    if (target === 1 && playing.value) pause()
    handle.seek(target)
  }
  const progress = computed({
    get: () => Math.round((clock.value / track.value.duration) * 1000) / 10,
    set: (percent: number) => seek(percent / 100)
  })

  function dispose() {
    generation++
    const previous = handle
    const camera = renderer
    handle = undefined
    renderer = undefined
    playing.value = false
    followCamera.value = false
    speed.value = 1
    clock.value = 0
    track.value = buildTrajectory([])
    try {
      previous?.destroy()
    } finally {
      camera?.cancelCamera()
    }
  }

  // 地图句柄独占 RAF，遥测仅消费同一时钟，不另建动画循环或轮询定时器。
  function load(samples: readonly PlaybackSample[], seconds: number, next: PlaybackRenderer) {
    loadTrack(buildTrajectory(samples, seconds), next)
  }

  function loadTrack(nextTrack: Trajectory, next: PlaybackRenderer) {
    dispose()
    const current = generation
    if (!nextTrack.samples.length) return
    track.value = nextTrack
    renderer = next
    try {
      const attached = next.attach(nextTrack.samples, nextTrack.duration, ({ clock: time }) => {
        if (current !== generation || !Number.isFinite(time)) return
        clock.value = Math.max(0, Math.min(time, nextTrack.duration))
        if (time >= nextTrack.duration) playing.value = false
        follow()
      })
      if (generation === current) handle = attached
      else attached.destroy()
    } catch (error) {
      if (generation === current) dispose()
      throw error
    }
  }

  onDeactivated(dispose)
  onBeforeUnmount(dispose)
  return {
    playing,
    speed,
    progress,
    followCamera,
    telemetry,
    totalMeters,
    load,
    loadTrack,
    play,
    pause,
    reset,
    seek,
    dispose
  }
}
