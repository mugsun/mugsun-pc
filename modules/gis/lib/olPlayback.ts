import { getGisThemePalette, subscribeGisThemeChange } from './gisThemeColors'
import Feature from 'ol/Feature'
import LineString from 'ol/geom/LineString'
import Point from 'ol/geom/Point'
import VectorLayer from 'ol/layer/Vector'
import type OlMap from 'ol/Map'
import VectorSource from 'ol/source/Vector'
import { Fill, Stroke, Style, Circle as CircleStyle } from 'ol/style'
import { fromLonLat } from 'ol/proj'
import type { GisProviderCode } from './types'
import { toDisplayLonLat } from './coord'

import { buildTrajectory, locateSample, type PlaybackSample, type Trajectory } from './trajectory'
export { samplesFromTrack, type PlaybackSample } from './trajectory'

export interface OlPlaybackHandle {
  play: () => void
  pause: () => void
  stop: () => void
  setSpeed: (n: number) => void
  seek: (ratio: number) => void
  destroy: () => void
}

interface Opts {
  durationSec: number
  onTick: (state: { ratio: number; clock: number; lon: number; lat: number }) => void
}

const toMap = (lon: number, lat: number, provider: GisProviderCode): [number, number] =>
  fromLonLat(toDisplayLonLat([lon, lat], provider)) as [number, number]

/**
 * 沿时间戳折线插值：播放 / 暂停 / 倍速 / 拖进度。
 */
export function attachOlPlayback(
  map: OlMap,
  samples: PlaybackSample[],
  provider: GisProviderCode,
  opts: Opts
): OlPlaybackHandle {
  return attachTrajectory(map, buildTrajectory(samples, opts.durationSec), provider, opts.onTick)
}

/** 已完成校验和排序的轨迹直接与 HUD 共用。 */
export function attachTrajectory(
  map: OlMap,
  track: Trajectory,
  provider: GisProviderCode,
  onTick: Opts['onTick']
): OlPlaybackHandle {
  const { duration } = track
  if (!track.samples.length) {
    const noop = () => {}
    return { play: noop, pause: noop, stop: noop, setSpeed: noop, seek: noop, destroy: noop }
  }
  const projected = track.samples.map(({ lon, lat }) => toMap(lon, lat, provider))
  const path = new LineString(projected)
  const trail = new LineString([path.getFirstCoordinate() ?? [0, 0]])
  const mover = new Feature({ geometry: new Point(path.getFirstCoordinate() ?? [0, 0]) })
  const lineFeat = new Feature({ geometry: path })
  const trailFeat = new Feature({ geometry: trail })
  const source = new VectorSource({ features: [lineFeat, trailFeat, mover] })
  let theme = getGisThemePalette()
  const layer = new VectorLayer({
    className: 'gis-ol-playback',
    zIndex: 40,
    source,
    style: (feat) => {
      if (feat === mover) {
        return new Style({
          image: new CircleStyle({
            radius: 8,
            fill: new Fill({ color: theme.primary }),
            stroke: new Stroke({ color: theme.background, width: 2 })
          })
        })
      }
      if (feat === trailFeat) {
        return new Style({
          stroke: new Stroke({ color: theme.warning, width: 5, lineCap: 'round' })
        })
      }
      return new Style({
        stroke: new Stroke({ color: theme.info, width: 3, lineDash: [8, 8] })
      })
    }
  })

  let speed = 1
  let clock = 0
  let destroyed = false
  let frame: number | undefined
  let lastTs: number | undefined
  let generation = 0
  let unsubscribe: (() => void) | undefined

  const paint = () => {
    const position = locateSample(track, clock)
    if (!position) return
    const {
      coordinates: [lon, lat],
      left
    } = position
    const coord = toMap(lon, lat, provider)
    mover.getGeometry()?.setCoordinates(coord)
    const passed = track.samples[left].t <= clock ? left + 1 : 0
    trail.setCoordinates([...projected.slice(0, passed), coord])
    onTick({ ratio: clock / duration, clock, lon, lat })
  }

  // onTick 可能同步暂停、替换轨迹或销毁组件。旧回调不得给下一轮续帧。
  const pause = () => {
    generation++
    if (frame !== undefined) cancelAnimationFrame(frame)
    frame = lastTs = undefined
  }

  const play = () => {
    if (destroyed || frame !== undefined) return
    if (clock >= duration) clock = 0
    const seq = ++generation
    const step = (ts: number) => {
      if (seq !== generation) return
      if (lastTs !== undefined) {
        clock = Math.min(duration, clock + (Math.max(0, ts - lastTs) * speed) / 1000)
      }
      lastTs = ts
      paint()
      if (seq !== generation) return
      if (clock >= duration) frame = lastTs = undefined
      else frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
  }

  const destroy = () => {
    if (destroyed) return
    destroyed = true
    pause()
    unsubscribe?.()
    map.removeLayer(layer)
    layer.dispose()
    source.clear()
    source.dispose()
  }

  try {
    map.addLayer(layer)
    unsubscribe = subscribeGisThemeChange((next) => {
      theme = next
      layer.changed()
    })
    paint()
    map.getView().fit(path, { padding: [64, 64, 88, 64], maxZoom: 15, duration: 240 })
  } catch (error) {
    destroy()
    throw error
  }

  return {
    play,
    pause,
    destroy,
    stop: () => {
      if (destroyed) return
      pause()
      clock = 0
      paint()
    },
    setSpeed: (n) => {
      if (Number.isFinite(n)) speed = Math.max(0.25, n)
    },
    seek: (ratio) => {
      if (destroyed || !Number.isFinite(ratio)) return
      clock = duration * Math.min(1, Math.max(0, ratio))
      if (clock === duration) pause()
      paint()
    }
  }
}
