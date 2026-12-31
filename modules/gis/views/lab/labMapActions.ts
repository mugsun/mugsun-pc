import { createEmpty, extendCoordinate, isEmpty } from 'ol/extent'
import { fromLonLat } from 'ol/proj'
import type { LabMapBag } from '@/gis/labBoot'
import { toDisplayLonLat } from '@/gis/coord'
import type { GisSketchFeature } from '@/gis/types'
import { trajectoryFromTrack } from '@/gis/trajectory'
import { attachTrajectory } from '@/gis/olPlayback'
import type { useTrajectoryPlayer } from './composables/useTrajectoryPlayer'

export function playTrack(
  bag: LabMapBag,
  data: unknown,
  player: ReturnType<typeof useTrajectoryPlayer>
) {
  const track = trajectoryFromTrack(data)
  const { map, provider } = bag
  const view = map.getView()
  player.loadTrack(track, {
    attach: (_samples, _seconds, onTick) => attachTrajectory(map, track, provider, onTick),
    center: (point) => {
      if (view.getAnimating()) view.cancelAnimations()
      view.setCenter(fromLonLat(toDisplayLonLat(point, provider)))
    },
    cancelCamera: () => view.cancelAnimations()
  })
  player.play()
  map.updateSize()
}

const walkCoords = (coords: unknown, visit: (lon: number, lat: number) => void): void => {
  if (!Array.isArray(coords) || !coords.length) {
    return
  }
  if (typeof coords[0] === 'number' && typeof coords[1] === 'number') {
    visit(coords[0], coords[1])
    return
  }
  for (const item of coords) {
    walkCoords(item, visit)
  }
}

export function fitClusterFeatures(bag: LabMapBag, feats: GisSketchFeature[]): boolean {
  const { provider } = bag
  if (!feats.length) return false
  const extent = createEmpty()
  for (const feat of feats) {
    walkCoords(feat.geometry?.coordinates, (lon, lat) => {
      extendCoordinate(extent, fromLonLat(toDisplayLonLat([lon, lat], provider)))
    })
  }
  if (isEmpty(extent)) {
    return false
  }
  const narrow = typeof window !== 'undefined' && window.innerWidth <= 768
  bag.map.getView().fit(extent, {
    padding: narrow ? [72, 32, 72, 32] : [72, 72, 72, 340],
    maxZoom: 12.2,
    duration: 280
  })
  return true
}
