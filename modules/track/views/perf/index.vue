<!-- 性能监控：Web Vitals 指标卡（P75 三色阈值）+ 分位明细表 + 路由筛选 -->
<template>
  <div class="track-perf-page art-full-height">
    <!-- 工具栏：应用选择（5 页共享选中态）+ 统计天数 + 路由筛选 -->
    <div class="track-toolbar">
      <ElSelect
        v-model="appKey"
        :loading="appsLoading"
        :placeholder="$t('pages.track.shared.appPlaceholder')"
        class="track-app-select"
      >
        <ElOption v-for="o in appOptions" :key="o.value" :label="o.label" :value="o.value" />
      </ElSelect>
      <ElRadioGroup v-model="days">
        <ElRadioButton :value="1">{{ $t('pages.track.shared.today') }}</ElRadioButton>
        <ElRadioButton :value="7">{{ $t('pages.track.shared.last7Days') }}</ElRadioButton>
        <ElRadioButton :value="30">{{ $t('pages.track.shared.last30Days') }}</ElRadioButton>
      </ElRadioGroup>
      <ElSelect
        v-model="metricFilter"
        class="track-metric-filter"
        clearable
        :placeholder="t('c5TrackDeep.vitals.allMetrics')"
        :aria-label="t('c5TrackDeep.vitals.allMetrics')"
        :value-on-clear="''"
      >
        <ElOption v-for="metric in VITAL_METRICS" :key="metric" :label="metric" :value="metric" />
      </ElSelect>
      <ElInput
        v-model="routePath"
        :placeholder="$t('pages.track.perf.routeFilterPlaceholder')"
        clearable
        class="track-route-input"
        @keyup.enter="loadVitals"
        @clear="loadVitals"
      />
      <ElButton data-gate-action="query" :loading="loading" @click="loadVitals" v-ripple
        ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
          $t('pages.track.shared.search')
        }}</ElButton
      >
      <ElButton data-gate-action="query" @click="handleReset" v-ripple>{{
        $t('table.searchBar.reset')
      }}</ElButton>
      <ElButton data-gate-action="query" :disabled="!appKey" @click="copyShareLink">
        <ArtSvgIcon icon="ri:file-copy-line" class="btn-icon" />{{ t('c5TrackDeep.share.action') }}
      </ElButton>
    </div>

    <!-- 指标卡：P75 为主显示，good/needs-improvement/poor 三色 -->
    <ElAlert v-if="error" type="error" :closable="false">
      {{ $t('pages.track.shared.loadFailed') }}
      <ElButton data-gate-action="query" @click="loadVitals">{{
        $t('common.session.retry')
      }}</ElButton>
    </ElAlert>
    <ElRow :gutter="16" v-loading="loading">
      <ElCol v-for="m in detailRows" :key="m.key" :xs="24" :sm="12" :lg="8">
        <div class="art-card track-metric-card">
          <div class="track-metric-head">
            <span class="track-metric-label">{{ m.label }}</span>
            <ElTag :type="m.tagType" size="small" effect="light">{{
              t('c5TrackDeep.vitals.grades.' + m.grade)
            }}</ElTag>
          </div>
          <div class="track-metric-value" :style="{ color: m.color }">{{ m.formatted }}</div>
          <div class="track-metric-sub">{{ m.name }}</div>
          <div class="track-metric-sub"
            >P75 · {{ $t('pages.track.perf.sampleN', { count: m.count }) }}</div
          >
          <div class="vital-scale" aria-hidden="true">
            <span :style="{ backgroundColor: m.color, width: m.progress + '%' }" />
          </div>
          <div class="track-metric-sub">{{
            t('c5TrackDeep.vitals.range', { good: m.goodLimit, upper: m.upperLimit })
          }}</div>
          <p
            class="vital-tip"
            :class="{ priority: m.grade === 'poor' || m.grade === 'needsImprovement' }"
            :style="{ borderColor: m.color }"
            >{{ t(m.tipKey) }}</p
          >
        </div>
      </ElCol>
      <ElCol :xs="24" :sm="12" :lg="8">
        <div class="art-card track-metric-card track-metric-legend">
          <strong>{{ t('c5TrackDeep.vitals.summary') }}</strong>
          <p>{{ t('c5TrackDeep.vitals.counts', summary) }}</p>
          <div class="track-metric-sub">{{ t('c5TrackDeep.vitals.legend') }}</div>
          <div v-for="m in detailRows" :key="m.key" class="track-legend-line"
            >{{ m.label }} · {{ m.threshold }}</div
          >
        </div>
      </ElCol>
    </ElRow>

    <!-- 分位明细 -->
    <ElCard class="art-table-card track-detail-card">
      <div class="track-detail-head">
        <span class="track-card-title">{{ $t('pages.track.perf.quantileDetail') }}</span>
      </div>
      <ElTable :data="detailRows" v-loading="loading">
        <ElTableColumn :label="$t('pages.track.perf.metric')" width="200" fixed="left">
          <template v-slot:default="{ row }">
            <span class="track-detail-metric">{{ row.label }}</span>
            <span class="track-detail-name">{{ row.name }}</span>
          </template>
        </ElTableColumn>
        <ElTableColumn
          prop="count"
          :label="$t('pages.track.perf.sampleCount')"
          width="110"
          align="right"
          header-align="right"
          class-name="tabular-nums"
        />
        <ElTableColumn
          :label="$t('pages.track.perf.avg')"
          min-width="120"
          align="right"
          header-align="right"
          class-name="tabular-nums"
        >
          <template v-slot:default="{ row }">{{ row.avgText }}</template>
        </ElTableColumn>
        <ElTableColumn
          label="P50"
          min-width="120"
          align="right"
          header-align="right"
          class-name="tabular-nums"
        >
          <template v-slot:default="{ row }">{{ row.p50Text }}</template>
        </ElTableColumn>
        <ElTableColumn
          label="P75"
          min-width="120"
          align="right"
          header-align="right"
          class-name="tabular-nums"
        >
          <template v-slot:default="{ row }">
            <span :style="{ color: row.color }">{{ row.formatted }}</span>
          </template>
        </ElTableColumn>
        <ElTableColumn
          label="P95"
          min-width="120"
          align="right"
          header-align="right"
          class-name="tabular-nums"
        >
          <template v-slot:default="{ row }">
            <span :style="{ color: row.p95.color }">{{ row.p95.formatted }}</span>
          </template>
        </ElTableColumn>
        <template #empty
          ><ArtEmptyState
            v-if="!loading"
            scene="empty-chart"
            size="compact"
            :description="$t('pages.track.shared.noData')"
        /></template>
      </ElTable>
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import { useTrackQuery } from '../shared/useTrackQuery'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { useTrackUrlState } from '../shared/useTrackUrlState'
  import { gradeVitalSample, summarizeVitalsGrades, VITAL_METRICS } from '../shared/vitalsGrade'
  import { fetchTrackVitals, type TrackVital } from '@/api/track'
  import { useI18n } from 'vue-i18n'
  import { useTrackApp } from '@/views/track/shared/useTrackApp'
  import {
    ElButton,
    ElInput,
    ElOption,
    ElRadioButton,
    ElRadioGroup,
    ElSelect,
    ElTag
  } from 'element-plus'

  defineOptions({ name: 'TrackPerf' })

  const { t } = useI18n()

  const { appOptions, appKey, days, appsLoading } = useTrackApp()
  const routePath = ref('')
  const metricFilter = ref('')

  const { copyShareLink, revision } = useTrackUrlState(
    { appKey, days, routePath, metric: metricFilter },
    {
      defaults: { routePath: '', metric: '' },
      allowed: { metric: VITAL_METRICS }
    }
  )
  const rawVitals = ref<TrackVital[]>([])
  const vitals = useTrackQuery(
    () => appKey.value && JSON.stringify([appKey.value, days.value, revision.value]),
    () => {
      rawVitals.value = []
    }
  )
  const { loading, error } = vitals

  const detailRows = computed(() =>
    VITAL_METRICS.filter((metric) => !metricFilter.value || metric === metricFilter.value).map(
      (metric) => {
        const row = rawVitals.value.find((item) => item.metric.toUpperCase() === metric)
        const key = metric.toLowerCase()
        return {
          ...gradeVitalSample(metric, row),
          key,
          label: metric,
          name: t('pages.track.perf.metric' + metric[0] + key.slice(1) + 'Name'),
          count: row && row.count > 0 ? row.count : 0,
          avgText: gradeVitalSample(metric, row, 'avg').formatted,
          p50Text: gradeVitalSample(metric, row, 'p50').formatted,
          p95: gradeVitalSample(metric, row, 'p95')
        }
      }
    )
  )
  const summary = computed(() => summarizeVitalsGrades(detailRows.value))

  const loadVitals = async (): Promise<void> => {
    if (!appKey.value) return
    const params = {
      appKey: appKey.value,
      days: days.value,
      routePath: routePath.value || undefined
    }
    await vitals.run(
      () => fetchTrackVitals(params),
      (rows) => {
        rawVitals.value = rows ?? []
      },
      () => {
        rawVitals.value = []
      }
    )
  }

  const handleReset = async (): Promise<void> => {
    metricFilter.value = ''
    routePath.value = ''
    await loadVitals()
  }

  watch(
    routePath,
    () => {
      vitals.invalidate()
      rawVitals.value = []
    },
    { flush: 'sync' }
  )
  vitals.auto(loadVitals)
</script>

<style lang="scss" scoped>
  .track-perf-page {
    // 指标卡行 + 分位明细卡为自然高度内容：视口偏矮时明细卡被全局
    // .art-table-card .el-card__body 的 overflow:hidden 横切，页面须自备纵向滚动。
    // 横向要明确关掉：ElRow 的 gutter 靠负外边距左右各探出 8px，不关会多出一条没用的横向滚动条
    overflow: hidden auto;

    .el-row {
      flex-shrink: 0;
      // 窄屏下指标卡会折成几行，gutter 只管左右间距，上下要自己留，否则卡片贴在一起
      row-gap: 16px;
    }

    .track-toolbar {
      display: flex;
      flex-shrink: 0;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
      margin-bottom: 16px;

      :deep(.el-button + .el-button) {
        margin-left: 0;
      }

      .track-app-select {
        width: 220px;
      }

      .track-metric-filter {
        width: min(100%, 170px);
      }

      .track-route-input {
        width: 240px;
      }
    }

    .track-card-title {
      font-size: 16px;
      font-weight: 500;
    }

    .vital-scale {
      height: 5px;
      margin-top: 12px;
      overflow: hidden;
      background: var(--el-fill-color);
      border-radius: 4px;

      span {
        display: block;
        height: 100%;
      }
    }

    .vital-tip {
      padding: 6px 10px;
      margin: 10px 0 0;
      font-size: 13px;
      line-height: 1.6;
      color: var(--el-text-color-regular);
      overflow-wrap: anywhere;
      border-inline-start: 3px solid;

      &.priority {
        font-weight: 600;
        color: var(--el-text-color-primary);
        background: var(--el-fill-color-light);
      }
    }

    .track-metric-card {
      :deep(.el-tag__content) {
        color: var(--el-text-color-primary);
      }

      box-sizing: border-box;
      height: 100%;
      padding: 16px;

      .track-metric-head {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        align-items: center;
        justify-content: space-between;
      }

      .track-metric-label {
        font-size: 14px;
        font-weight: 600;
      }

      .track-metric-value {
        margin-top: 10px;
        font-size: 28px;
        font-weight: 600;
      }

      // 指标全称和「P75 · 样本数」各占一行：1366 宽时卡片只有 170px 左右，挤在一行会被截断
      .track-metric-sub {
        margin-top: 6px;
        font-size: 12px;
        line-height: 18px;
        color: var(--el-text-color-regular);

        & + .track-metric-sub {
          margin-top: 0;
        }
      }
    }

    .track-metric-legend {
      .track-legend-line {
        margin-top: 4px;
        font-size: 12px;
        color: var(--el-text-color-regular);
      }
    }

    // 明细卡改自然高度（覆盖全局 .art-table-card 的 flex:1，否则卡片仍被压扁裁切）
    .track-detail-card {
      flex: none;
      margin-top: 16px;

      .track-detail-head {
        margin-bottom: 12px;
      }

      .track-detail-metric {
        margin-right: 8px;
        font-weight: 600;
      }

      .track-detail-name {
        font-size: 12px;
        color: var(--el-text-color-regular);
      }
    }
  }
</style>
