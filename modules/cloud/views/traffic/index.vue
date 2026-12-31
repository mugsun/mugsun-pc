<template>
  <div class="cloud-page">
    <div class="cloud-hero-bar">
      <div class="cloud-hero-bar__info">
        <div class="cloud-hero-bar__title-row">
          <ArtSvgIcon icon="ri:git-branch-line" class="cloud-hero-bar__icon" />
          <h2 class="cloud-hero-bar__title">{{ $t('pages.cloud.traffic.title') }}</h2>
          <ElTag type="info" size="small" effect="light">
            <ArtSvgIcon icon="ri:lock-line" class="mr-1" />
            {{ $t('pages.cloud.common.readOnly') }}
          </ElTag>
          <ElTag
            v-if="lanes"
            :type="lanes.nacosConfigSourceAvailable ? 'success' : 'warning'"
            size="small"
            effect="light"
          >
            {{
              lanes.nacosConfigSourceAvailable
                ? $t('pages.cloud.traffic.nacosSourceOn')
                : $t('pages.cloud.traffic.nacosSourceOff')
            }}
          </ElTag>
        </div>
        <p class="cloud-hero-bar__sub">{{ $t('pages.cloud.traffic.subtitle') }}</p>
      </div>
      <div class="cloud-hero-bar__actions">
        <ElButton
          data-gate-action="query"
          :disabled="previewBlocked"
          @click="previewVisible = true"
          >{{ $t('c5CloudOpen.review.traffic') }}</ElButton
        >
        <ElButton type="primary" data-gate-action="query" :loading="loading" @click="loadAll">
          <ArtSvgIcon icon="ri:refresh-line" class="mr-1" />
          {{ $t('pages.cloud.common.refresh') }}
        </ElButton>
      </div>
    </div>

    <ElAlert
      v-if="stale && (lanes || routes)"
      type="warning"
      :closable="false"
      show-icon
      :title="$t('reliability.stale', { time: lastUpdated })"
    >
      <span>{{ loadError || $t('reliability.expired') }}</span>
      <ElButton data-gate-action="query" :loading="loading" link @click="loadAll">{{
        $t('pages.cloud.common.retry')
      }}</ElButton>
    </ElAlert>
    <ElSkeleton
      v-if="loading && !lanes && !routes"
      :rows="8"
      animated
      class="cloud-skeleton-card"
    />

    <ElCard v-else-if="loadError && !lanes && !routes" class="art-table-card" shadow="never">
      <ArtEmptyState
        error
        :title="$t('pages.cloud.common.loadFailed')"
        :description="loadError || $t('pages.cloud.common.loadFailedDesc')"
      >
        <template #actions>
          <ElButton type="primary" data-gate-action="query" @click="loadAll">
            <ArtSvgIcon icon="ri:refresh-line" class="mr-1" />
            {{ $t('pages.cloud.common.retry') }}
          </ElButton>
        </template>
      </ArtEmptyState>
    </ElCard>

    <template v-else>
      <!-- Lane Instance Distribution Cards -->
      <ElCard class="cloud-panel-card" shadow="never">
        <template #header>
          <div class="cloud-card-header">
            <span class="cloud-card-header__title">
              <ArtSvgIcon icon="ri:apps-2-line" />
              {{ $t('pages.cloud.traffic.laneDistribution') }}
            </span>
          </div>
        </template>

        <div v-if="laneSummaryCards.length > 0" class="cloud-lane-grid">
          <div v-for="card in laneSummaryCards" :key="card.lane" class="cloud-lane-card">
            <div class="cloud-lane-card__head">
              <ElTag :type="card.lane === 'base' ? 'info' : 'warning'" size="small" effect="light">
                {{ card.lane === 'base' ? $t('pages.cloud.common.baseLane') : card.lane }}
              </ElTag>
              <span class="cloud-lane-card__ratio">{{ card.ratio }}%</span>
            </div>
            <div class="cloud-lane-card__count">
              {{ card.count }}
              <span class="cloud-lane-card__unit">{{
                $t('pages.cloud.traffic.laneCountUnit')
              }}</span>
            </div>
            <ElProgress
              :percentage="card.ratio"
              :show-text="false"
              :stroke-width="6"
              :status="card.lane === 'base' ? '' : 'warning'"
            />
          </div>
        </div>
        <ArtEmptyState v-else size="compact" :title="$t('pages.cloud.traffic.emptyLanes')" />

        <!-- Service × Lane Matrix -->
        <div v-if="matrixRows.length > 0" class="mt-4">
          <div class="cloud-sub-heading">{{ $t('pages.cloud.traffic.matrixTitle') }}</div>
          <ElTable :data="matrixRows" row-key="serviceId" stripe size="small">
            <ElTableColumn
              prop="serviceId"
              :label="$t('pages.cloud.traffic.colService')"
              min-width="180"
              fixed="left"
            >
              <template #default="{ row }">
                <span class="cloud-mono font-semibold">{{ row.serviceId }}</span>
              </template>
            </ElTableColumn>
            <ElTableColumn
              v-for="laneName in laneColumns"
              :key="laneName"
              :label="laneName"
              min-width="96"
              align="center"
            >
              <template #default="{ row }">
                <ElTag
                  v-if="row.counts[laneName]"
                  size="small"
                  :type="laneName === 'base' ? 'info' : 'warning'"
                  effect="plain"
                >
                  {{ row.counts[laneName] }}
                </ElTag>
                <span v-else class="cloud-muted">—</span>
              </template>
            </ElTableColumn>
            <ElTableColumn
              prop="total"
              :label="$t('pages.cloud.traffic.colTotal')"
              width="90"
              align="right"
              fixed="right"
            >
              <template #default="{ row }">
                <span class="cloud-mono font-semibold">{{ row.total }}</span>
              </template>
            </ElTableColumn>
          </ElTable>
        </div>
      </ElCard>

      <!-- Read-only YAML Tabs -->
      <ElCard class="cloud-panel-card" shadow="never">
        <ElTabs v-model="activeTab">
          <ElTabPane :label="$t('pages.cloud.traffic.tabLanes')" name="lanes">
            <div v-if="lanes" class="cloud-tab-content">
              <ElAlert
                type="info"
                show-icon
                :closable="false"
                :title="$t('pages.cloud.traffic.nacosReadOnlyTitle')"
                :description="
                  $t('pages.cloud.traffic.nacosReadOnlyDesc', {
                    dataId: lanes.dataId || 'mugsun-gateway-lanes.yaml'
                  })
                "
              />

              <ElAlert
                v-if="lanes.parseError"
                type="error"
                show-icon
                :closable="false"
                :title="lanes.parseError"
              />

              <div class="cloud-meta-strip">
                <span>
                  {{ $t('pages.cloud.traffic.dataId') }}:
                  <strong class="cloud-mono">{{ lanes.dataId }}</strong>
                </span>
                <span>
                  {{ $t('pages.cloud.common.updatedAt') }}:
                  <strong>{{ lanes.updatedAt ? formatTime(lanes.updatedAt) : '—' }}</strong>
                </span>
                <ElTag size="small" :type="lanes.configured ? 'success' : 'info'" effect="light">
                  {{
                    lanes.configured
                      ? $t('pages.cloud.common.configured')
                      : $t('pages.cloud.common.notConfigured')
                  }}
                </ElTag>
              </div>

              <div v-if="lanes.configured" class="cloud-yaml-box">
                <div class="cloud-yaml-box__head">
                  <span class="cloud-yaml-box__title">
                    <ArtSvgIcon icon="ri:code-box-line" />
                    {{ $t('pages.cloud.traffic.yamlPreview') }} · {{ lanes.dataId }}
                  </span>
                  <ArtCopyButton
                    :text="lanesYaml"
                    :label="$t('pages.cloud.common.copy')"
                    @copied="onCopied"
                  />
                </div>
                <pre class="cloud-yaml-pre"><code>{{ lanesYaml }}</code></pre>
              </div>

              <ArtEmptyState
                v-else
                size="compact"
                :title="$t('pages.cloud.traffic.notConfiguredTitle')"
                :description="$t('pages.cloud.traffic.notConfiguredDesc', { dataId: lanes.dataId })"
              />
            </div>
          </ElTabPane>

          <ElTabPane :label="$t('pages.cloud.traffic.tabRoutes')" name="routes">
            <div v-if="routes" class="cloud-tab-content">
              <ElAlert
                type="info"
                show-icon
                :closable="false"
                :title="$t('pages.cloud.traffic.nacosReadOnlyTitle')"
                :description="
                  $t('pages.cloud.traffic.nacosReadOnlyDesc', {
                    dataId: routes.dataId || 'mugsun-gateway-routes.yaml'
                  })
                "
              />

              <ElAlert
                v-if="routes.parseError"
                type="error"
                show-icon
                :closable="false"
                :title="routes.parseError"
              />

              <div class="cloud-meta-strip">
                <span>
                  {{ $t('pages.cloud.traffic.dataId') }}:
                  <strong class="cloud-mono">{{ routes.dataId }}</strong>
                </span>
                <span>
                  {{ $t('pages.cloud.traffic.routeCount') }}:
                  <strong class="cloud-mono">{{ routes.routeCount }}</strong>
                </span>
                <span>
                  {{ $t('pages.cloud.common.updatedAt') }}:
                  <strong>{{ routes.updatedAt ? formatTime(routes.updatedAt) : '—' }}</strong>
                </span>
                <ElTag size="small" :type="routes.configured ? 'success' : 'info'" effect="light">
                  {{
                    routes.configured
                      ? $t('pages.cloud.common.configured')
                      : $t('pages.cloud.common.notConfigured')
                  }}
                </ElTag>
              </div>

              <template v-if="routes.configured">
                <div class="cloud-yaml-box">
                  <div class="cloud-yaml-box__head">
                    <span class="cloud-yaml-box__title">
                      <ArtSvgIcon icon="ri:code-box-line" />
                      {{ $t('pages.cloud.traffic.yamlPreview') }} · {{ routes.dataId }}
                    </span>
                    <ArtCopyButton
                      :text="routesYaml"
                      :label="$t('pages.cloud.common.copy')"
                      @copied="onCopied"
                    />
                  </div>
                  <pre class="cloud-yaml-pre"><code>{{ routesYaml }}</code></pre>
                </div>

                <div v-if="routes.routes.length > 0" class="mt-2">
                  <div class="cloud-sub-heading">{{
                    $t('pages.cloud.traffic.routeTableTitle')
                  }}</div>
                  <ElTable :data="routes.routes" row-key="id" stripe size="small">
                    <ElTableColumn
                      prop="id"
                      :label="$t('pages.cloud.traffic.colRouteId')"
                      min-width="160"
                    >
                      <template #default="{ row }">
                        <span class="cloud-mono font-semibold">{{ String(row.id ?? '—') }}</span>
                      </template>
                    </ElTableColumn>
                    <ElTableColumn
                      prop="uri"
                      :label="$t('pages.cloud.traffic.colRouteUri')"
                      min-width="180"
                    >
                      <template #default="{ row }">
                        <span class="cloud-mono">{{ String(row.uri ?? '—') }}</span>
                      </template>
                    </ElTableColumn>
                    <ElTableColumn
                      prop="order"
                      :label="$t('pages.cloud.traffic.colRouteOrder')"
                      width="90"
                      align="center"
                    >
                      <template #default="{ row }">
                        <span class="cloud-mono">{{ String(row.order ?? '—') }}</span>
                      </template>
                    </ElTableColumn>
                    <ElTableColumn :label="$t('pages.cloud.traffic.colPredicates')" min-width="200">
                      <template #default="{ row }">
                        <span class="cloud-mono text-xs">{{ formatList(row.predicates) }}</span>
                      </template>
                    </ElTableColumn>
                    <ElTableColumn :label="$t('pages.cloud.traffic.colFilters')" min-width="200">
                      <template #default="{ row }">
                        <span class="cloud-mono text-xs">{{ formatList(row.filters) }}</span>
                      </template>
                    </ElTableColumn>
                  </ElTable>
                </div>
              </template>

              <ArtEmptyState
                v-else
                size="compact"
                :title="$t('pages.cloud.traffic.notConfiguredTitle')"
                :description="
                  $t('pages.cloud.traffic.notConfiguredDesc', { dataId: routes.dataId })
                "
              />
            </div>
          </ElTabPane>
        </ElTabs>
      </ElCard>
    </template>
    <TrafficChangePreviewDrawer
      v-if="previewVisible && lanes && routes"
      :lanes="lanes"
      :routes="routes"
      :blocked="previewBlocked"
      @close="previewVisible = false"
    />
  </div>
</template>

<script setup lang="ts">
  import TrafficChangePreviewDrawer from './TrafficChangePreviewDrawer.vue'
  import { useCloudRefresh } from '../useCloudRefresh'
  import { computed, ref } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { ElMessage } from 'element-plus'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import ArtCopyButton from '@/components/core/others/art-copy-button/index.vue'
  import {
    fetchCloudLanes,
    fetchCloudRoutes,
    type CloudLanesOverview,
    type CloudRoutesOverview
  } from '@/api/cloud'
  import { buildLanesYamlPreview, buildRoutesYamlPreview } from '../../utils'

  defineOptions({ name: 'CloudTraffic' })

  const { t } = useI18n()

  const activeTab = ref<'lanes' | 'routes'>('lanes')
  const lanes = ref<CloudLanesOverview | null>(null)
  const routes = ref<CloudRoutesOverview | null>(null)

  const laneSummaryCards = computed(() => {
    const map = lanes.value?.instanceCountsByLane || {}
    const entries = Object.entries(map)
    const total = entries.reduce((sum, [, cnt]) => sum + cnt, 0)
    return entries.map(([lane, count]) => ({
      lane,
      count,
      ratio: total > 0 ? Math.round((count / total) * 100) : 0
    }))
  })

  const laneColumns = computed(() => {
    const set = new Set<string>(Object.keys(lanes.value?.instanceCountsByLane || {}))
    const matrix = lanes.value?.serviceLaneMatrix || {}
    for (const counts of Object.values(matrix)) {
      for (const k of Object.keys(counts || {})) set.add(k)
    }
    return [...set].sort()
  })

  const matrixRows = computed(() => {
    const matrix = lanes.value?.serviceLaneMatrix || {}
    return Object.entries(matrix).map(([serviceId, counts]) => {
      const total = Object.values(counts || {}).reduce((sum, n) => sum + n, 0)
      return { serviceId, counts: counts || {}, total }
    })
  })

  const lanesYaml = computed(() => (lanes.value ? buildLanesYamlPreview(lanes.value) : ''))
  const routesYaml = computed(() => (routes.value ? buildRoutesYamlPreview(routes.value) : ''))

  function formatTime(iso: string): string {
    const d = new Date(iso)
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleString()
  }

  function formatList(items: unknown[]): string {
    if (!Array.isArray(items) || items.length === 0) return '—'
    return items.map((i) => (typeof i === 'string' ? i : JSON.stringify(i))).join(', ')
  }

  function onCopied(): void {
    ElMessage.success(t('pages.cloud.common.copied'))
  }

  const {
    loading,
    loadError,
    stale,
    lastUpdated,
    refresh: loadAll
  } = useCloudRefresh(
    () => Promise.allSettled([fetchCloudLanes(), fetchCloudRoutes()]),
    ([left, right]) => {
      if (left.status === 'rejected' && right.status === 'rejected') throw left.reason
      if (left.status === 'fulfilled') lanes.value = left.value
      if (right.status === 'fulfilled') routes.value = right.value
      if (left.status === 'rejected') return t('reliability.lanesFailed')
      if (right.status === 'rejected') return t('reliability.routesFailed')
      return ''
    }
  )
  const previewVisible = ref(false)
  const previewBlocked = computed(
    () =>
      loading.value ||
      stale.value ||
      !lanes.value ||
      !routes.value ||
      !!lanes.value.parseError ||
      !!routes.value.parseError
  )
</script>

<style scoped lang="scss">
  .cloud-page {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 4px 0 12px;
  }

  .cloud-hero-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 12px 16px;
    align-items: center;
    justify-content: space-between;
    padding: 16px 18px;
    background: var(--default-box-color);
    border: 1px solid var(--art-card-border);
    border-radius: var(--art-radius-lg, 10px);
    box-shadow: var(--art-card-shadow);
  }

  .cloud-hero-bar__info {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .cloud-hero-bar__title-row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .cloud-hero-bar__icon {
    font-size: 20px;
    color: var(--art-primary-text, var(--el-color-primary));
  }

  .cloud-hero-bar__title {
    margin: 0;
    font-size: 16px;
    font-weight: 600;
    color: var(--art-gray-900);
  }

  .cloud-hero-bar__sub {
    margin: 0;
    font-size: 12.5px;
    color: var(--art-gray-500);
  }

  .cloud-skeleton-card {
    padding: 20px;
    background: var(--default-box-color);
    border: 1px solid var(--art-card-border);
    border-radius: var(--art-radius-lg, 10px);
  }

  .cloud-panel-card {
    border: 1px solid var(--art-card-border);
    border-radius: var(--art-radius-lg, 10px);
  }

  .cloud-card-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .cloud-card-header__title {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    font-size: 14px;
    font-weight: 600;
    color: var(--art-gray-900);
  }

  .cloud-lane-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
    gap: 12px;
  }

  .cloud-lane-card {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 14px;
    background: var(--art-surface-subtle);
    border: 1px solid var(--art-card-border);
    border-radius: var(--art-radius-md, 8px);
  }

  .cloud-lane-card__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .cloud-lane-card__ratio {
    font-size: 12px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--art-gray-600);
  }

  .cloud-lane-card__count {
    font-size: 22px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    color: var(--art-gray-900);
  }

  .cloud-lane-card__unit {
    margin-left: 4px;
    font-size: 12px;
    font-weight: 400;
    color: var(--art-gray-500);
  }

  .cloud-sub-heading {
    margin-bottom: 8px;
    font-size: 13px;
    font-weight: 600;
    color: var(--art-gray-700);
  }

  .cloud-tab-content {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding-top: 4px;
  }

  .cloud-meta-strip {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 18px;
    align-items: center;
    padding: 10px 12px;
    font-size: 12.5px;
    color: var(--art-gray-600);
    background: var(--art-surface-subtle);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: var(--art-radius-md, 8px);
  }

  .cloud-yaml-box {
    overflow: hidden;
    border: 1px solid var(--art-card-border);
    border-radius: var(--art-radius-md, 8px);
  }

  .cloud-yaml-box__head {
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
    padding: 8px 12px;
    background: var(--art-surface-subtle);
    border-bottom: 1px solid var(--art-card-border);
  }

  .cloud-yaml-box__title {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    font-size: 12.5px;
    font-weight: 600;
    color: var(--art-gray-700);
  }

  .cloud-yaml-pre {
    max-height: 440px;
    padding: 14px;
    margin: 0;
    overflow: auto;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 12.5px;
    line-height: 1.6;
    color: var(--art-gray-800);
    background: var(--default-box-color);
  }

  .cloud-mono {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 12.5px;
  }

  .cloud-muted {
    color: var(--art-gray-400);
  }
</style>
