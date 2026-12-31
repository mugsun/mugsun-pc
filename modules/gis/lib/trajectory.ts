export interface PlaybackSample {
  lon: number
  lat: number
  t: number
}

type Position = readonly [number, number]
const RAD = Math.PI / 180
const EARTH_RADIUS_M = 6371008.8
const clamp = (n: number, max: number) => (Number.isNaN(n) ? 0 : Math.min(max, Math.max(0, n)))
const deltaLongitude = (degrees: number) =>
  degrees > 180 ? degrees - 360 : degrees < -180 ? degrees + 360 : degrees

export function haversineMeters([lon, lat]: Position, [x, y]: Position): number {
  const h =
    Math.sin(((y - lat) * RAD) / 2) ** 2 +
    Math.cos(lat * RAD) * Math.cos(y * RAD) * Math.sin(((x - lon) * RAD) / 2) ** 2
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(clamp(h, 1)))
}

export const haversineKilometers = (a: Position, b: Position) => haversineMeters(a, b) / 1000

function bearing(a: PlaybackSample, b: PlaybackSample): number {
  const d = deltaLongitude(b.lon - a.lon) * RAD
  const x = Math.sin(d) * Math.cos(b.lat * RAD)
  const y =
    Math.cos(a.lat * RAD) * Math.sin(b.lat * RAD) -
    Math.sin(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.cos(d)
  return (Math.atan2(x, y) / RAD + 360) % 360
}

// 与地图共用排序后的秒时间轴。同一时刻保留最后一次定位，避免零时长跳变。
export function buildTrajectory(input: readonly PlaybackSample[], seconds = 0) {
  const byTime = new Map<number, PlaybackSample>()
  for (const { lon, lat, t } of input) {
    if (
      Math.abs(lon) <= 180 &&
      Math.abs(lat) <= 90 &&
      [lon, lat, t].every(Number.isFinite) &&
      t >= 0
    ) {
      byTime.set(t, { lon, lat, t })
    }
  }
  const samples = [...byTime.values()].sort((a, b) => a.t - b.t)
  let totalMeters = 0
  const cumulativeMeters = samples.map((b, i) => {
    const a = samples[i - 1]
    if (a) totalMeters += haversineMeters([a.lon, a.lat], [b.lon, b.lat])
    return totalMeters
  })
  const duration = Math.max(samples.at(-1)?.t || 1, Number.isFinite(seconds) ? seconds : 0)
  return { samples, cumulativeMeters, totalMeters, duration }
}

export type Trajectory = ReturnType<typeof buildTrajectory>

export function locateSample(track: Trajectory, seconds: number) {
  const { samples, duration } = track
  if (!samples.length) return null
  const elapsed = clamp(seconds, duration)
  let left = 0
  let right = samples.length - 1
  while (right - left > 1) {
    const middle = (left + right) >>> 1
    if (samples[middle].t <= elapsed) left = middle
    else right = middle
  }
  const a = samples[left]
  const b = samples[right]
  const span = b.t - a.t
  const fraction = span ? clamp((elapsed - a.t) / span, 1) : 0
  const lon =
    fraction === 1 ? b.lon : deltaLongitude(a.lon + deltaLongitude(b.lon - a.lon) * fraction)
  const coordinates: [number, number] = [lon, a.lat + (b.lat - a.lat) * fraction]
  return { coordinates, elapsed, left, right, fraction }
}

export function interpolateAtTime(track: Trajectory, seconds: number) {
  const position = locateSample(track, seconds)
  if (!position) return null
  const { samples, cumulativeMeters, duration } = track
  const { coordinates, elapsed, left, right, fraction } = position
  const a = samples[left]
  const b = samples[right]
  const span = b.t - a.t
  const length = cumulativeMeters[right] - cumulativeMeters[left]
  const speed = span > 0 ? length / span : 0
  return {
    coordinates,
    heading: length ? bearing(a, b) : 0,
    speedMps: elapsed >= a.t && elapsed < b.t && Number.isFinite(speed) ? speed : 0,
    meters: cumulativeMeters[left] + length * fraction,
    elapsed,
    remaining: duration - elapsed
  }
}

export function interpolateAtProgress(track: Trajectory, progress: number) {
  return interpolateAtTime(track, track.duration * clamp(progress, 1))
}

export function formatDuration(seconds: number): string {
  const s = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0
  const pad = (v: number) => String(v).padStart(2, '0')
  return (
    (s >= 3600 ? pad(Math.floor(s / 3600)) + ':' : '') +
    pad(Math.floor(s / 60) % 60) +
    ':' +
    pad(s % 60)
  )
}

export function formatCoordinates([lon, lat]: Position, precision = 6): string {
  const digits = Number.isFinite(precision) ? Math.trunc(clamp(precision, 12)) : 6
  return Number.isFinite(lon) && Number.isFinite(lat)
    ? [lon, lat].map((n) => n.toFixed(digits)).join(', ')
    : '—'
}

function numeric(value: unknown): number {
  if (typeof value === 'number') return value
  return typeof value === 'string' && value.trim() ? Number(value) : Number.NaN
}

/** 保留原始点下标与时间的对应关系，缺失时间沿用每点五秒的约定。 */
export function trajectoryFromTrack(raw: unknown): Trajectory {
  const data = raw as {
    features?: { geometry?: { coordinates?: unknown }; properties?: Record<string, unknown> }[]
  } | null
  const feature = Array.isArray(data?.features) ? data.features[0] : undefined
  const coords = feature?.geometry?.coordinates
  if (!Array.isArray(coords)) return buildTrajectory([])
  const times = feature?.properties?.times
  const points: PlaybackSample[] = []
  coords.forEach((point, i) => {
    if (!Array.isArray(point)) return
    const time = Array.isArray(times) ? numeric(times[i]) : Number.NaN
    points.push({
      lon: numeric(point[0]),
      lat: numeric(point[1]),
      t: Number.isFinite(time) ? time : i * 5
    })
  })
  return buildTrajectory(points, numeric(feature?.properties?.durationSec))
}

export function samplesFromTrack(raw: unknown): { samples: PlaybackSample[]; durationSec: number } {
  const { samples, duration } = trajectoryFromTrack(raw)
  return { samples, durationSec: duration }
}
