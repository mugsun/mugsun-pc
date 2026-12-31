<template>
  <section class="measure-hud" :class="{ compact }" data-test="gis-sketch-measure">
    <header>
      <strong>{{ t('c6Gis3d.sketch.measure') }}</strong>
      <span v-if="draft" role="status">{{ t('c6Gis3d.sketch.vertices', { n: draft.size }) }}</span>
      <span v-else-if="measured" class="name" :title="measured.properties.name">
        {{ measured.properties.name }}
      </span>
    </header>
    <dl>
      <div>
        <dt>{{ t('c6Gis3d.sketch.length') }}</dt>
        <dd>{{ formatGeodesicDistance(metrics.length) }}</dd>
      </div>
      <div>
        <dt>{{ t('c6Gis3d.sketch.area') }}</dt>
        <dd>{{ formatGeodesicArea(metrics.area) }}</dd>
      </div>
      <div>
        <dt>{{ t('c6Gis3d.sketch.bearing') }}</dt>
        <dd v-if="metrics.bearing">
          {{ (Number(metrics.bearing.degrees.toFixed(1)) % 360).toFixed(1) }}°
          {{ metrics.bearing.compass }}
        </dd>
        <dd v-else>—</dd>
      </div>
    </dl>
    <div class="actions">
      <ElButton
        data-gate-action="edit"
        size="small"
        :disabled="loading || !draft?.canUndo"
        @click="sketch?.undoVertex?.()"
      >
        <ArtSvgIcon icon="ri:arrow-go-back-line" />{{ t('c6Gis3d.sketch.undo') }}
      </ElButton>
      <ElButton
        data-gate-action="edit"
        size="small"
        :disabled="loading || !draft?.canRedo"
        @click="sketch?.redoVertex?.()"
      >
        <ArtSvgIcon icon="ri:arrow-go-forward-line" />{{ t('c6Gis3d.sketch.redo') }}
      </ElButton>
    </div>
  </section>
  <div v-if="!compact && featureRows.length" class="output">
    <span>{{ t('c6Gis3d.sketch.completed', { n: featureRows.length }) }}</span>
    <div v-for="format in formats" :key="format" class="actions">
      <ElButton data-gate-action="special" size="small" @click="output(format, true)">
        <ArtSvgIcon icon="ri:file-copy-line" />{{ t('c6Gis3d.copy', { format }) }}
      </ElButton>
      <ElButton data-gate-action="export" size="small" @click="output(format, false)">
        <ArtSvgIcon icon="ri:download-line" />{{ t('c6Gis3d.export', { format }) }}
      </ElButton>
    </div>
  </div>
  <p v-if="!compact && !featureRows.length" class="gis-feats-empty">{{
    $t('pages.gis.overlayDemoHint')
  }}</p>
  <ul v-else-if="!compact" class="gis-feat-ul">
    <li
      v-for="row in featureRows"
      :key="row.id"
      class="gis-feat-row"
      :class="{ 'is-active': row.id === selectedId }"
      @click="sketch?.selectById(row.id)"
    >
      <ElCheckbox
        :model-value="row.properties.visible"
        @click.stop
        @update:model-value="
          (v: boolean | string | number) => sketch?.setVisible(row.id, Boolean(v))
        "
      />
      <i class="gis-feat-swatch" :style="{ background: row.properties.color || sketchColor }" />
      <span class="gis-feat-kind">{{ $t(`pages.gis.kind${capTool(row.properties.kind)}`) }}</span>
      <span class="gis-ov-name" :title="row.properties.name">{{ row.properties.name }}</span>
      <ElButton data-gate-action="query" link type="primary" @click.stop="sketch?.fit(row.id)">
        {{ $t('pages.gis.featLocate') }}
      </ElButton>
      <ElButton
        data-gate-action="delete"
        link
        type="danger"
        @click.stop="sketch?.removeById(row.id)"
      >
        {{ $t('pages.gis.featDelete') }}
      </ElButton>
    </li>
  </ul>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { ElMessage } from 'element-plus'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import { copyText } from '@/utils/clipboard'
  import { downloadGisText } from '@/gis/olSnapshot'
  import {
    formatGeodesicArea,
    formatGeodesicDistance,
    measureSketchGeometry,
    toSketchGeoJson,
    toSketchWkt,
    type SketchDraft
  } from '@/gis/sketchMeasure'
  import type { OlSketchHandle } from '@/gis/olSketch'
  import type { GisSketchFeature } from '@/gis/types'
  import { capTool } from '../composables/useWorkspaceTools'

  const { t } = useI18n()
  const props = defineProps<{
    compact?: boolean
    draft?: SketchDraft
    loading?: boolean
    featureRows: GisSketchFeature[]
    selectedId?: string
    sketch?: Pick<
      OlSketchHandle,
      'selectById' | 'setVisible' | 'fit' | 'removeById' | 'undoVertex' | 'redoVertex'
    >
    sketchColor: string
  }>()
  const measured = computed(
    () => props.featureRows.find((row) => row.id === props.selectedId) ?? props.featureRows.at(-1)
  )
  const metrics = computed(
    () =>
      props.draft?.metrics ??
      measureSketchGeometry(props.draft?.geometry ?? measured.value?.geometry)
  )
  const formats = ['GeoJSON', 'WKT'] as const
  async function output(format: (typeof formats)[number], copy: boolean) {
    try {
      const json = format === 'GeoJSON'
      const body = json ? toSketchGeoJson(props.featureRows) : toSketchWkt(props.featureRows)
      if (copy) {
        if (await copyText(body)) ElMessage.success(t('c6Gis3d.copied', { format }))
        else ElMessage.error(t('c6Gis3d.copyFailed'))
        return
      }
      downloadGisText(
        body,
        json ? 'sketch.geojson' : 'sketch.wkt',
        json ? 'application/geo+json' : 'text/plain'
      )
    } catch {
      ElMessage.error(t('c6Gis3d.outputFailed'))
    }
  }
</script>

<style scoped lang="scss">
  @use '../styles/layer-list';

  .measure-hud,
  .output {
    display: grid;
    flex: none;
    gap: 6px;
    margin-bottom: 10px;
    font-size: 12px;
    color: var(--el-text-color-regular);
  }

  .measure-hud {
    padding: 8px;
    background: var(--el-fill-color-light);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 6px;
  }

  .measure-hud.compact {
    margin: 0;
    background: var(--el-bg-color-overlay);
    box-shadow: var(--el-box-shadow-light);
  }

  header,
  dl > div,
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    align-items: center;
    justify-content: space-between;
  }

  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  dl,
  dd {
    margin: 0;
  }

  dd {
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--el-text-color-primary);
  }

  .actions :deep(.el-button) {
    flex: 1 0 auto;
    gap: 3px;
    margin: 0;
  }

  .gis-feat-ul {
    flex: 1 0 auto;
    min-height: 0;
    padding: 0;
    margin: 0;
    overflow: auto;
    list-style: none;
  }

  .gis-feat-row.is-active {
    background: var(--el-color-primary-light-9);
  }

  .gis-feat-swatch {
    display: inline-block;
    flex-shrink: 0;
    width: 8px;
    height: 8px;
    border-radius: 50%;
  }
</style>
