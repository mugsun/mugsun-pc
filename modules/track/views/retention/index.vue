<!-- 留存分析：新客 cohort 留存网格（窗口内新客按首次活跃日分组，按租户时区零点切天）
     行 = cohort 日 + 规模（首列固定），列 = D+0..D+N，cell = 保留率 color-mix 色阶，未来 offset 占位「·」 -->
<template>
  <div class="track-retention-page art-full-height">
    <!-- 工具栏：应用选择（看板共享选中态）+ 统计天数 + 查询 + 口径说明 -->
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
        <ElRadioButton :value="7">{{ $t('pages.track.shared.last7Days') }}</ElRadioButton>
        <ElRadioButton :value="14">{{ $t('pages.track.shared.last14Days') }}</ElRadioButton>
        <ElRadioButton :value="30">{{ $t('pages.track.shared.last30Days') }}</ElRadioButton>
      </ElRadioGroup>
      <ElButton data-gate-action="query" type="primary" :loading="loading" @click="search"
        ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
          $t('pages.track.shared.search')
        }}</ElButton
      >
      <ElButton
        v-if="canDrill"
        data-gate-action="export"
        :disabled="!rows.length || loading || !!queryError"
        @click="exportCsv"
      >
        <ArtSvgIcon icon="ri:download-line" class="btn-icon" />
        {{ t('c6TrackRum.exportCsv') }}
      </ElButton>
      <span class="track-retention-hint">{{ $t('pages.track.retention.hint') }}</span>
    </div>

    <!-- 留存网格：自定义 table（矩阵结构，首列 sticky，横向可滚动） -->
    <div class="art-card track-retention-card" v-loading="loading">
      <p class="track-retention-card-title">{{ $t('pages.track.retention.gridTitle') }}</p>
      <ElAlert
        v-if="queryError"
        type="error"
        :title="t('c6TrackRum.queryFailed')"
        :closable="false"
      >
        <ElButton data-gate-action="query" @click="search">{{
          t('common.session.retry')
        }}</ElButton>
      </ElAlert>
      <ArtEmptyState
        scene="empty-chart"
        v-else-if="!loading && !searched"
        :description="$t('pages.track.retention.emptyPrompt')"
      />
      <ArtEmptyState
        scene="empty-chart"
        v-else-if="rows.length === 0 && !loading"
        :description="$t('pages.track.retention.emptyNoData')"
      />
      <template v-else>
        <template v-if="rows.length">
          <dl class="retention-summary">
            <div v-for="metric in summaryDays" :key="metric.label">
              <dt>{{ metric.label }}</dt>
              <dd>{{ metric.day ? metric.day.rate.toFixed(1) + '%' : '—' }}</dd>
              <span v-if="metric.day">{{
                t('c6TrackRum.retention.count', {
                  retained: metric.day.retained,
                  total: metric.day.total
                })
              }}</span>
            </div>
            <div class="decay">
              <dt>{{ t('c6TrackRum.retention.biggest') }}</dt>
              <dd>{{
                decay ? t('c6TrackRum.retention.points', { value: decay.points.toFixed(1) }) : '—'
              }}</dd>
              <span v-if="decay">D+{{ decay.from }} → D+{{ decay.to }}</span>
            </div>
          </dl>
          <p class="summary-note">{{ t('c6TrackRum.retention.method') }}</p>
        </template>
        <div class="track-retention-scroll">
          <table class="track-retention-grid">
            <thead>
              <tr>
                <th class="track-retention-cohort-col">{{
                  $t('pages.track.retention.cohortDate')
                }}</th>
                <th v-for="o in offsets" :key="o">D+{{ o }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in rows" :key="r.cohortDate">
                <td class="track-retention-cohort-col">
                  <div class="track-retention-cohort">
                    <span class="track-retention-cohort-date">{{ r.cohortDate }}</span>
                    <span class="track-retention-cohort-size">{{
                      $t('pages.track.retention.cohortSize', { size: r.cohortSize })
                    }}</span>
                  </div>
                </td>
                <td
                  v-for="o in offsets"
                  :key="o"
                  class="track-retention-cell"
                  :style="{ background: cellBg(r, o) }"
                >
                  <ElTooltip v-if="!isFutureCell(r, o)" :content="cellTip(r, o)" placement="top">
                    <ElButton
                      v-if="canDrill"
                      data-gate-action="query"
                      link
                      class="track-retention-cell-text"
                      :aria-label="r.cohortDate + ' · ' + cellTip(r, o)"
                      @click="openUsers(r, o)"
                    >
                      {{ cellPct(r, o).toFixed(1) }}%
                    </ElButton>
                    <span v-else class="track-retention-cell-text"
                      >{{ cellPct(r, o).toFixed(1) }}%</span
                    >
                  </ElTooltip>
                  <span
                    v-else
                    class="track-retention-cell-empty"
                    :title="t('pages.track.cohort.future')"
                    :aria-label="t('pages.track.cohort.future')"
                    >·</span
                  >
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <!-- 图例：色阶样本（0–45% 五档） -->
        <div class="track-retention-legend">
          <span
            v-for="x in legendStops"
            :key="x"
            class="track-retention-legend-swatch"
            :style="{ background: swatchBg(x) }"
          ></span>
          <span class="track-retention-legend-text">{{
            $t('pages.track.retention.legendText')
          }}</span>
        </div>
      </template>
    </div>
    <CohortUsersDrawer
      v-if="cohort"
      mode="retention"
      :query="cohort"
      :tenant-today="tenantToday"
      :visible="true"
      @update:visible="cohort = undefined"
    />
  </div>
</template>

<script setup lang="ts">
  import { computed, ref, shallowRef } from 'vue'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import { downloadCsv } from '../funnel/modules/csv-export'
  import {
    retainedCount,
    cellPct,
    retentionSummary,
    type RetentionRow
  } from './modules/retention-helpers'
  import { isFutureRetentionDay } from '../shared/retentionDate'
  import { hasPerm } from '@/utils/permission'
  import CohortUsersDrawer from '../shared/CohortUsersDrawer.vue'
  import type { TrackRetentionUsersQuery } from '@/api/track'
  import { useTrackQuery } from '../shared/useTrackQuery'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { fetchTrackRetention } from '@/api/track'
  import { useI18n } from 'vue-i18n'
  import { useTrackApp } from '@/views/track/shared/useTrackApp'
  import {
    ElAlert,
    ElButton,
    ElMessage,
    ElOption,
    ElRadioButton,
    ElRadioGroup,
    ElSelect,
    ElTooltip
  } from 'element-plus'

  defineOptions({ name: 'TrackRetention' })

  const { t } = useI18n()
  const cohort = shallowRef<TrackRetentionUsersQuery>()
  const canDrill = computed(() => hasPerm('sys:track-retention:list'))

  /** 色阶上限：保留率 0–100% 映射主题色透明度 0–45%（0% 全透明） */
  const COLOR_MIX_MAX = 45

  const { appOptions, appKey, days, appsLoading } = useTrackApp()

  // ===== 留存网格数据 =====
  const rows = ref<RetentionRow[]>([])
  const retention = useTrackQuery(
    () => appKey.value && JSON.stringify([appKey.value, days.value]),
    () => {
      rows.value = []
      cohort.value = undefined
      searched.value = false
    }
  )
  const { loading, error: queryError } = retention
  /** 是否已发起过查询（区分「未查询」与「无新客数据」空态） */
  const searched = ref(false)
  /** 查询时刻的天数快照：网格列数随结果走，避免改天数未重查时列数与数据错位 */
  const queryDays = ref(7)

  const offsets = computed(() => Array.from({ length: queryDays.value }, (_, i) => i))

  // ===== 单元格计算 =====
  // 服务端按租户时区切天。只用两端给出的日历日期计算间隔，不读浏览器本地日期。
  const tenantToday = ref('')
  const isFutureCell = (row: RetentionRow, offset: number): boolean =>
    isFutureRetentionDay(row.cohortDate, offset, tenantToday.value)

  function openUsers(row: RetentionRow, dayOffset: number) {
    cohort.value = {
      appKey: appKey.value,
      days: queryDays.value,
      cohortDate: row.cohortDate,
      dayOffset,
      outcome: 'retained'
    }
  }

  const summary = computed(() => retentionSummary(rows.value, queryDays.value, tenantToday.value))
  const decay = computed(() => summary.value.biggestDecay)
  const summaryDays = computed(() => {
    const { day1, day7, last } = summary.value
    return [
      { label: t('c6TrackRum.retention.day1'), day: day1 },
      { label: t('c6TrackRum.retention.day7'), day: day7 },
      { label: t('c6TrackRum.retention.last', { day: last?.offset ?? '—' }), day: last }
    ]
  })

  function exportCsv() {
    if (!canDrill.value || loading.value || queryError.value || !rows.value.length) return
    downloadCsv('retention.csv', [
      [
        t('pages.track.retention.cohortDate'),
        t('c6TrackRum.retention.size'),
        ...offsets.value.map((offset) => `D+${offset}`)
      ],
      ...rows.value.map((row) => [
        row.cohortDate,
        row.cohortSize,
        ...offsets.value.map((offset) =>
          isFutureCell(row, offset) ? null : `${cellPct(row, offset).toFixed(1)}%`
        )
      ])
    ])
  }

  /** 色阶背景：color-mix 主题色 X%（保留率 0–100 → X 0–45），未来格透明 */
  const cellBg = (row: RetentionRow, offset: number): string => {
    if (isFutureCell(row, offset)) return ''
    const x = (Math.min(100, Math.max(0, cellPct(row, offset))) / 100) * COLOR_MIX_MAX
    return `color-mix(in srgb, var(--el-color-primary) ${x.toFixed(1)}%, transparent)`
  }

  const cellTip = (row: RetentionRow, offset: number): string =>
    t('pages.track.retention.cellTip', {
      offset,
      retained: retainedCount(row, offset),
      total: row.cohortSize,
      pct: cellPct(row, offset).toFixed(1)
    })

  // ===== 图例（5 档渐变样本） =====
  const legendStops = [9, 18, 27, 36, 45]
  const swatchBg = (x: number): string =>
    `color-mix(in srgb, var(--el-color-primary) ${x}%, transparent)`

  // ===== 查询（失败提示由 http 层统一透传后端 msg） =====
  const search = async (): Promise<void> => {
    if (!appKey.value) {
      ElMessage.warning(t('pages.track.retention.needApp'))
      return
    }
    const params = { appKey: appKey.value, days: days.value }
    await retention.run(
      () => fetchTrackRetention(params),
      (resp) => {
        searched.value = true
        rows.value = (resp?.rows ?? []).map((r: Partial<RetentionRow>) => ({
          cohortDate: r.cohortDate ?? '',
          cohortSize: Number.isFinite(Number(r.cohortSize)) ? Math.max(0, Number(r.cohortSize)) : 0,
          retained: r.retained ?? {}
        }))
        tenantToday.value = resp?.today ?? ''
        const size = Number(resp?.days)
        queryDays.value = Number.isInteger(size) && size > 0 && size <= 30 ? size : params.days
      }
    )
  }

  retention.auto(search)
</script>

<style lang="scss" scoped>
  .track-retention-page {
    // 留存网格行数随天数窗口增长（近 30 天可达 30 个 cohort 行，约 1500px）：
    // art-full-height 定高下页面须自备纵向滚动，否则网格下半被视口切断无法到达
    overflow-y: auto;

    .track-toolbar {
      display: flex;
      flex-shrink: 0;
      flex-wrap: wrap;
      gap: 12px;
      align-items: center;
      margin-bottom: 16px;

      .track-app-select {
        width: 220px;
      }

      .track-retention-hint {
        font-size: 12px;
        color: var(--el-text-color-secondary);
      }
    }

    .retention-summary {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr));
      gap: 12px;
      margin: 16px 0 8px;
      font-size: 13px;
      font-variant-numeric: tabular-nums;
      color: var(--el-text-color-regular);

      div {
        padding: 16px;
        overflow-wrap: anywhere;
        background: var(--el-fill-color-light);
        border-radius: 8px;
      }

      dd {
        margin: 8px 0 4px;
        font-size: 22px;
        font-weight: 600;
        color: var(--el-text-color-primary);
      }

      .decay {
        box-shadow: inset 4px 0 var(--el-color-warning);
      }
    }

    .summary-note {
      margin: 0 0 12px;
      font-size: 12px;
      color: var(--el-text-color-regular);
    }

    .track-retention-card {
      display: flex;
      flex: 1 0 auto;
      flex-direction: column;
      min-height: 280px;
      padding: 16px;

      :deep(.art-empty-state) {
        margin: auto;
      }

      .track-retention-card-title {
        flex-shrink: 0;
        font-size: 16px;
        font-weight: 500;
      }

      .track-retention-scroll {
        min-width: 0;
        margin-top: 12px;
        overflow-x: auto;
      }

      .track-retention-grid {
        font-size: 13px;
        white-space: nowrap;
        border-collapse: collapse;

        th,
        td {
          padding: 8px 10px;
          text-align: center;
          border: 1px solid var(--el-border-color-extra-light);
        }

        th {
          font-weight: 500;
          color: var(--el-text-color-secondary);
          background: var(--el-fill-color-light);
        }

        .track-retention-cohort-col {
          position: sticky;
          left: 0;
          z-index: 2;
          min-width: 140px;
          text-align: left;
          // 不透明背景随主题，遮住横向滚动时下层单元格（与 art-card 底色一致）
          background: var(--el-bg-color);
        }

        th.track-retention-cohort-col {
          background: var(--el-fill-color-light);
        }

        .track-retention-cohort {
          display: flex;
          flex-direction: column;
          gap: 2px;

          .track-retention-cohort-date {
            font-weight: 500;
          }

          .track-retention-cohort-size {
            font-size: 12px;
            color: var(--el-text-color-secondary);
          }
        }

        .track-retention-cell {
          min-width: 72px;

          .track-retention-cell-text {
            width: 100%;
            min-height: 28px;
            font-variant-numeric: tabular-nums;

            &:focus-visible {
              outline: 2px solid var(--el-color-primary);
            }

            color: var(--el-text-color-regular);
          }

          .track-retention-cell-empty {
            color: var(--el-text-color-placeholder);
          }
        }
      }

      .track-retention-legend {
        display: flex;
        gap: 4px;
        align-items: center;
        margin-top: 12px;

        .track-retention-legend-swatch {
          width: 28px;
          height: 10px;
          border: 1px solid var(--el-border-color-lighter);
          border-radius: 2px;
        }

        .track-retention-legend-text {
          margin-left: 8px;
          font-size: 12px;
          color: var(--el-text-color-secondary);
        }
      }
    }
  }
</style>
