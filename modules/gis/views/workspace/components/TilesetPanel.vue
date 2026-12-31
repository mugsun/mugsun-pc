<template>
  <p v-if="viewMode !== '3d'" class="gis-feats-empty">
    {{ $t('pages.gis.tilesetNeed3d') }}
  </p>
  <div class="gis-3d-switches">
    <label class="gis-3d-switch">
      <ElSwitch
        :model-value="terrainOn"
        :disabled="!terrainReady"
        size="small"
        data-test="gis-terrain-switch"
        @update:model-value="(v: boolean | string | number) => onTerrainChange(Boolean(v))"
      />
      <span>{{ $t('pages.gis.terrain') }}</span>
      <span v-if="!terrainReady" class="gis-3d-hint">{{ $t('pages.gis.terrainUnset') }}</span>
    </label>
    <label class="gis-3d-switch">
      <ElSwitch
        :model-value="extrudeOn"
        size="small"
        data-test="gis-extrude-switch"
        @update:model-value="(v: boolean | string | number) => onExtrudeChange(Boolean(v))"
      />
      <span>{{ $t('pages.gis.extrude') }}</span>
    </label>
  </div>
  <ul v-if="tilesetRows.length" class="gis-ov-list">
    <li v-for="row in tilesetRows" :key="row.id" class="gis-ov-card">
      <div class="gis-ov-row">
        <ElCheckbox
          :model-value="row.visible"
          data-test="gis-tileset-visible"
          @update:model-value="
            (v: boolean | string | number) => setTilesetVisible(row.id, Boolean(v))
          "
        />
        <span class="gis-feat-kind">{{ $t('pages.gis.kind3dtiles') }}</span>
        <span class="gis-ov-name" :title="row.name">{{ row.name }}</span>
        <ElButton
          data-gate-action="query"
          link
          type="primary"
          :disabled="viewMode !== '3d'"
          data-test="gis-tileset-bounds"
          @click="fitTileset(row.id)"
        >
          <ArtSvgIcon icon="ri:focus-3-line" />{{ t('c6Gis3d.tiles.bounds') }}
        </ElButton>
        <ElButton data-gate-action="delete" link type="danger" @click="dropTileset(row.id)">{{
          $t('pages.gis.featDelete')
        }}</ElButton>
      </div>
      <div v-if="updateTileset" class="tileset-options">
        <label>
          {{ t('c6Gis3d.tiles.height') }}
          <ElInputNumber
            :model-value="row.heightOffset ?? row.spec.heightOffset"
            size="small"
            controls-position="right"
            :step="1"
            data-test="gis-tileset-height"
            @change="
              (n?: number) => updateTileset?.(row.id, { heightOffset: n ?? row.spec.heightOffset })
            "
          />
        </label>
        <label>
          {{ t('c6Gis3d.tiles.opacity') }}
          <ElSlider
            :model-value="row.opacity ?? 1"
            :min="0"
            :max="1"
            :step="0.01"
            size="small"
            data-test="gis-tileset-opacity"
            @update:model-value="
              (n: number | number[]) => updateTileset?.(row.id, { opacity: Number(n) })
            "
          />
        </label>
        <label>
          {{ t('c6Gis3d.tiles.wireframe') }}
          <ElSwitch
            :model-value="row.wireframe ?? false"
            size="small"
            data-test="gis-tileset-wireframe"
            @update:model-value="
              (v: boolean | string | number) => updateTileset?.(row.id, { wireframe: Boolean(v) })
            "
          />
        </label>
      </div>
    </li>
  </ul>
  <p v-else class="gis-feats-empty">{{ $t('pages.gis.tilesetEmpty') }}</p>
  <template v-if="pick3d">
    <div class="gis-feats-head">{{ $t('pages.gis.tilesetPick') }}</div>
    <ul class="gis-pick-list" data-test="gis-tileset-pick">
      <li v-for="item in pick3d.properties" :key="item.key">
        <span class="gis-pick-key">{{ item.key }}</span>
        <span class="gis-pick-val">{{ item.value }}</span>
      </li>
    </ul>
  </template>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import type { TilesetPick } from '@/gis/cesiumMap'
  import type { GisViewMode } from '@/gis/types'
  import type { TilesetRow } from '../composables/useWorkspaceMap'
  import type { useCesiumViewer } from '../composables/useCesiumViewer'
  const { t } = useI18n()
  const props = defineProps<{
    viewMode: GisViewMode
    terrainOn: boolean
    terrainReady: boolean
    extrudeOn: boolean
    tilesetRows: TilesetRow[]
    pick3d?: TilesetPick
    viewer: Pick<
      ReturnType<typeof useCesiumViewer>,
      'onTerrainChange' | 'onExtrudeChange' | 'setTilesetVisible' | 'fitTileset' | 'dropTileset'
    > &
      Partial<Pick<ReturnType<typeof useCesiumViewer>, 'updateTileset'>>
  }>()
  const {
    onTerrainChange,
    onExtrudeChange,
    setTilesetVisible,
    updateTileset,
    fitTileset,
    dropTileset
  } = props.viewer
</script>

<style scoped lang="scss">
  @use '../styles/layer-list';

  .tileset-options {
    display: grid;
    gap: 6px;
    padding: 6px 4px;
    font-size: 12px;

    label {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      align-items: center;
      justify-content: space-between;
    }

    .el-input-number,
    .el-slider {
      width: min(132px, 100%);
      margin-right: 6px;
    }
  }

  .gis-3d-switches {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 16px;
    margin-bottom: 8px;
  }

  .gis-3d-switch {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
    min-width: 0;
    font-size: 12px;
    cursor: pointer;
  }

  .gis-3d-hint {
    color: var(--el-text-color-secondary);
  }

  .gis-pick-list {
    padding: 0;
    margin: 0;
    list-style: none;
  }

  .gis-pick-list li {
    display: flex;
    gap: 8px;
    align-items: baseline;
    padding: 3px 2px;
    font-size: 12px;
    border-bottom: 1px solid var(--el-border-color-extra-light);
  }

  .gis-pick-key {
    flex: 0 0 88px;
    color: var(--el-text-color-secondary);
  }

  .gis-pick-val {
    flex: 1;
    min-width: 0;
    word-break: break-all;
  }

  .gis-pick-key {
    overflow-wrap: anywhere;
  }
</style>
