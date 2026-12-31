import { defineAsyncComponent, type Component, type DefineComponent } from 'vue'
import { enableGis } from '@/modules/flags'
import type { HeatMapProps, SpatialMapEvents, SpatialMapProps } from '@/modules/trackSpatial'

type HeatMap = DefineComponent<HeatMapProps>
type SpatialMap = DefineComponent<
  SpatialMapProps & {
    'onUpdate:viewport'?: (...args: SpatialMapEvents['update:viewport']) => void
    onSelectPoint?: (...args: SpatialMapEvents['select-point']) => void
  }
>

// glob 在 GIS 目录裁剪后为空；只有实际渲染时才加载地图实现。
function optionalMap<T extends Component>(loaders: Record<string, () => Promise<T>>) {
  const load = Object.values(loaders).at(0)
  return load ? defineAsyncComponent(load) : undefined
}

export const GisHeatMap = enableGis
  ? optionalMap(
      import.meta.glob<HeatMap>('/modules/gis/components/GisHeatMap.vue', { import: 'default' })
    )
  : undefined
export const GisSpatialMap = enableGis
  ? optionalMap(
      import.meta.glob<SpatialMap>('/modules/gis/components/GisSpatialMap.vue', {
        import: 'default'
      })
    )
  : undefined
