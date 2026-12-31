<template>
  <div class="gis-feats-head">{{ $t('pages.gis.wsSideQuery') }}</div>
  <ElSelect
    v-model="queryLayerId"
    size="small"
    clearable
    :placeholder="$t('pages.gis.wsQueryLayer')"
    data-test="gis-query-layer"
  >
    <ElOption
      v-for="row in queryableLayers"
      :key="String(row.id)"
      :label="`${row.name} (${row.featureCount})`"
      :value="String(row.id)"
    />
  </ElSelect>
  <div class="gis-query-row">
    <ElButton
      data-gate-action="query"
      size="small"
      :loading="queryBusy"
      data-test="gis-query-bbox"
      @click="runQueryBbox"
    >
      {{ $t('pages.gis.wsQueryView') }}
    </ElButton>
    <ElButton
      data-gate-action="query"
      size="small"
      :loading="queryBusy"
      data-test="gis-query-nearest"
      @click="runQueryNearest"
    >
      {{ $t('pages.gis.wsQueryNearest') }}
    </ElButton>
  </div>
  <div class="gis-query-row">
    <ElInputNumber
      v-model="queryMeters"
      size="small"
      :min="10"
      :max="200000"
      :step="500"
      controls-position="right"
      :aria-label="t('c6Gis3d.query.radius')"
      :aria-invalid="radius === undefined"
      data-test="gis-query-meters"
    />
    <ElButton
      data-gate-action="query"
      size="small"
      :loading="queryBusy"
      :disabled="radius === undefined"
      data-test="gis-query-radius"
      @click="runQueryRadius"
    >
      {{ $t('pages.gis.wsQueryRadius') }}
    </ElButton>
  </div>
  <p v-if="radius === undefined" class="gis-query-hint invalid" role="alert">
    {{ t('c6Gis3d.query.invalidRadius') }}
  </p>
  <div class="gis-query-row" role="group" :aria-label="t('c6Gis3d.query.radius')">
    <ElButton
      v-for="meters in presets"
      :key="meters"
      data-gate-action="edit"
      size="small"
      :type="queryMeters === meters ? 'primary' : 'default'"
      :aria-pressed="queryMeters === meters"
      @click="queryMeters = meters"
    >
      {{ meters < 1000 ? `${meters}m` : `${meters / 1000}km` }}
    </ElButton>
  </div>
  <section class="predicates">
    <strong>{{ t('c6Gis3d.query.guide') }}</strong>
    <div class="gis-query-row">
      <ElButton
        v-for="key in predicates"
        :key="key"
        data-gate-action="query"
        size="small"
        round
        :aria-pressed="predicate === key"
        :type="predicate === key ? 'primary' : 'default'"
        @click="predicate = key"
      >
        {{ key }}
      </ElButton>
    </div>
    <p class="gis-query-hint" aria-live="polite">{{ t(`c6Gis3d.query.${predicate}`) }}</p>
  </section>
  <section v-if="resultSummary" class="results" data-test="gis-query-summary">
    <strong>{{ t('c6Gis3d.query.lastResult') }}</strong>
    <dl>
      <div>
        <dt>{{ t('c6Gis3d.query.count') }}</dt>
        <dd>{{ resultSummary.count }}</dd>
      </div>
      <div>
        <dt>{{ t('c6Gis3d.query.predicate') }}</dt>
        <dd>{{
          resultSummary.mode === 'nearest' ? t('c6Gis3d.query.nearest') : resultSummary.mode
        }}</dd>
      </div>
      <div>
        <dt>{{ t('c6Gis3d.query.distance') }}</dt>
        <dd>{{
          resultSummary.meters == null ? '—' : formatGeodesicDistance(resultSummary.meters)
        }}</dd>
      </div>
    </dl>
    <div v-if="resultSummary.features.length" class="gis-query-row">
      <span>{{ t('c6Gis3d.query.geometry') }}</span>
      <ElTag v-for="(n, key) in resultSummary.types" :key="key" size="small">
        {{ key }} · {{ n }}
      </ElTag>
    </div>
    <div class="gis-query-row">
      <ElButton
        v-for="format in formats"
        :key="format"
        data-gate-action="export"
        size="small"
        :disabled="queryBusy || !resultSummary.features.length"
        @click="download(format)"
      >
        <ArtSvgIcon icon="ri:download-line" />{{ t('c6Gis3d.export', { format }) }}
      </ElButton>
    </div>
  </section>
  <p v-if="queryHint" class="gis-query-hint" data-test="gis-query-hint">
    {{ queryHint }}
  </p>
  <GisSkippedHint :count="querySkipped" />
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue'
  import { useI18n } from 'vue-i18n'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import { downloadGisText } from '@/gis/olSnapshot'
  import { formatGeodesicDistance } from '@/gis/sketchMeasure'
  import { toSpatialCsv, toSpatialGeoJson } from '@/gis/spatialExport'
  import GisSkippedHint from '../../../components/GisSkippedHint.vue'
  import type { useSpatialQuery } from '../composables/useSpatialQuery'
  type Query = ReturnType<typeof useSpatialQuery>
  type AdditionalFields = 'radius' | 'resultSummary'
  const props = defineProps<{
    query: Omit<Query, AdditionalFields> & Partial<Pick<Query, AdditionalFields>>
  }>()
  const presets = [100, 500, 1000, 5000]
  const {
    queryLayerId,
    queryMeters,
    radius = props.query.queryMeters,
    queryBusy,
    queryHint,
    querySkipped,
    queryableLayers,
    runQueryBbox,
    runQueryNearest,
    runQueryRadius
  } = props.query
  const { t } = useI18n()
  const resultSummary = computed(() => props.query.resultSummary?.value)
  const predicates = ['intersects', 'contains', 'within', 'dwithin'] as const
  const predicate = ref<(typeof predicates)[number]>('intersects')
  watch(
    resultSummary,
    (result) => {
      if (result && result.mode !== 'nearest') predicate.value = result.mode
    },
    { immediate: true }
  )

  const formats = ['CSV', 'GeoJSON'] as const
  function download(format: (typeof formats)[number]) {
    const features = resultSummary.value?.features
    if (!features?.length) return
    if (format === 'CSV') downloadGisText(toSpatialCsv(features), 'query.csv', 'text/csv')
    else downloadGisText(toSpatialGeoJson(features), 'query.geojson', 'application/geo+json')
  }
</script>

<style scoped lang="scss">
  .predicates,
  .results {
    display: grid;
    gap: 6px;
    font-size: 12px;
  }

  .results {
    padding: 8px;
    background: var(--el-fill-color-light);
    border-radius: 6px;

    dl,
    dd {
      margin: 0;
    }

    dl > div {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      font-variant-numeric: tabular-nums;
    }
  }

  .gis-feats-head {
    display: flex;
    flex-shrink: 0;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 8px;
    font-size: 13px;
    font-weight: 600;
  }

  .gis-query-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;

    .el-input-number {
      width: 108px;
    }
  }

  .gis-query-hint {
    margin: 0;
    font-size: 12px;
    line-height: 1.5;
    color: var(--el-text-color-secondary);
  }

  .gis-query-row :deep(.el-button) {
    max-width: 100%;
    height: auto;
    min-height: 24px;
    margin-left: 0;
    white-space: normal;
  }

  .gis-query-hint.invalid {
    color: var(--el-color-danger);
  }

  .gis-query-hint {
    overflow-wrap: anywhere;
  }
</style>
