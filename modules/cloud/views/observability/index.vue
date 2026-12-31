<template>
  <div class="cloud-page">
    <div class="cloud-hero-bar">
      <div class="cloud-hero-bar__info">
        <div class="cloud-hero-bar__title-row">
          <ArtSvgIcon icon="ri:line-chart-line" class="cloud-hero-bar__icon" />
          <h2 class="cloud-hero-bar__title">{{ $t('pages.cloud.observability.title') }}</h2>
          <ElTag v-if="links.length > 0" type="success" size="small" effect="light">
            {{
              $t('pages.cloud.observability.summaryReady', {
                ready: readyCount,
                total: links.length
              })
            }}
          </ElTag>
        </div>
        <p class="cloud-hero-bar__sub">{{ $t('pages.cloud.observability.subtitle') }}</p>
      </div>
      <div class="cloud-hero-bar__actions">
        <ElButton type="primary" data-gate-action="query" :loading="loading" @click="loadLinks">
          <ArtSvgIcon icon="ri:refresh-line" class="mr-1" />
          {{ $t('pages.cloud.common.refresh') }}
        </ElButton>
      </div>
    </div>

    <ElCard shadow="never">
      <template #header>{{ t('c5CloudOpen.health.title') }}</template>
      <div class="trace-tools">
        <ElInput
          v-model="query"
          clearable
          placeholder="TraceId"
          aria-label="TraceId"
          @keyup.enter="inspect(query)"
        />
        <ElButton
          data-gate-action="query"
          type="primary"
          :disabled="!normalized"
          @click="inspect(query)"
        >
          {{ t('c5CloudOpen.health.inspect') }}
        </ElButton>
        <ElButton
          v-for="tool in traceTools"
          :key="tool.id"
          data-gate-action="special"
          @click="openExternal(tool.href)"
          >{{ tool.name }} ↗</ElButton
        >
      </div>
      <ElAlert
        v-if="health.loadError.value"
        type="warning"
        :closable="false"
        show-icon
        :title="t('c5CloudOpen.health.unavailable')"
      />
      <ElTable v-else v-loading="health.loading.value" :data="graded" size="small" max-height="360">
        <ElTableColumn prop="serviceId" :label="t('c5CloudOpen.health.service')" min-width="128" />
        <ElTableColumn
          prop="instanceId"
          :label="t('c5CloudOpen.health.instance')"
          min-width="140"
        />
        <ElTableColumn :label="t('c5CloudOpen.health.grade')" min-width="228">
          <template #default="{ row }"><ServiceGradeBadge :grade="row.grade" details /></template>
        </ElTableColumn>
        <ElTableColumn label="TraceId" min-width="150">
          <template #default="{ row }">
            <ElButton
              v-if="row.trace"
              data-gate-action="query"
              link
              type="primary"
              class="trace-link"
              @click="inspect(row.trace)"
              >{{ row.trace }}</ElButton
            >
            <span v-else>—</span>
          </template>
        </ElTableColumn>
      </ElTable>
      <CloudTraceTimeline v-model:trace-id="traceId" />
    </ElCard>

    <ElAlert
      v-if="stale && lastSuccess != null"
      type="warning"
      :closable="false"
      show-icon
      :title="$t('reliability.stale', { time: lastUpdated })"
    >
      <span>{{ loadError || $t('reliability.expired') }}</span>
      <ElButton data-gate-action="query" :loading="loading" link @click="loadLinks">{{
        $t('pages.cloud.common.retry')
      }}</ElButton>
    </ElAlert>
    <ElSkeleton
      v-if="loading && lastSuccess == null"
      :rows="6"
      animated
      class="cloud-skeleton-card"
    />

    <ElCard v-else-if="loadError && lastSuccess == null" class="art-table-card" shadow="never">
      <ArtEmptyState
        error
        :title="$t('pages.cloud.common.loadFailed')"
        :description="loadError || $t('pages.cloud.common.loadFailedDesc')"
      >
        <template #actions>
          <ElButton type="primary" data-gate-action="query" @click="loadLinks">
            <ArtSvgIcon icon="ri:refresh-line" class="mr-1" />
            {{ $t('pages.cloud.common.retry') }}
          </ElButton>
        </template>
      </ArtEmptyState>
    </ElCard>

    <template v-else>
      <div v-if="links.length > 0" class="art-card-grid">
        <div
          v-for="item in links"
          :key="item.id"
          class="art-resource-card"
          :class="{ 'is-previewing': previewLink?.id === item.id }"
        >
          <div class="art-resource-card__head">
            <div class="art-resource-card__icon" :class="iconTone(item)">
              <ArtSvgIcon :icon="toolIcon(item.id)" />
            </div>
            <div class="art-resource-card__title-wrap">
              <div class="art-resource-card__title">
                <span>{{ item.name }}</span>
              </div>
              <div class="art-resource-card__sub">{{ categoryLabel(item.category) }}</div>
            </div>
            <div class="art-resource-card__tags">
              <ElTag :type="item.configured ? 'success' : 'info'" size="small" effect="light">
                {{
                  item.configured
                    ? $t('pages.cloud.common.configured')
                    : $t('pages.cloud.common.notConfigured')
                }}
              </ElTag>
            </div>
          </div>

          <div class="art-resource-card__meta">
            <div
              v-if="item.configured && isSafeToolUrl(item.url)"
              class="art-resource-card__meta-item"
            >
              <ArtSvgIcon icon="ri:global-line" />
              <span class="cloud-mono">{{ item.url }}</span>
            </div>
            <div v-else class="art-resource-card__meta-item">
              <ArtSvgIcon icon="ri:settings-3-line" />
              <span class="cloud-mono">
                {{ $t('pages.cloud.observability.envHintLabel') }}: {{ envHintFor(item.id) }}
              </span>
            </div>
          </div>

          <div class="art-resource-card__footer">
            <ElButton
              v-if="item.configured && item.embeddable && isSafeToolUrl(item.url)"
              link
              type="primary"
              data-gate-action="query"
              @click="togglePreview(item)"
            >
              <ArtSvgIcon
                :icon="previewLink?.id === item.id ? 'ri:close-circle-line' : 'ri:eye-line'"
                class="mr-1"
              />
              {{
                previewLink?.id === item.id
                  ? $t('pages.cloud.observability.closePreview')
                  : $t('pages.cloud.observability.previewInline')
              }}
            </ElButton>
            <ElButton
              v-if="item.configured && isSafeToolUrl(item.url)"
              link
              type="primary"
              data-gate-action="query"
              @click="openExternal(item.url)"
            >
              <ArtSvgIcon icon="ri:external-link-line" class="mr-1" />
              {{ $t('pages.cloud.observability.openExternal') }}
            </ElButton>
            <ArtCopyButton
              v-if="!item.configured"
              :text="envHintFor(item.id)"
              :label="$t('pages.cloud.common.copy')"
            />
          </div>
        </div>
      </div>

      <ElCard v-else class="art-table-card" shadow="never">
        <ArtEmptyState
          :title="$t('pages.cloud.observability.emptyTitle')"
          :description="$t('pages.cloud.observability.emptyDesc')"
        />
      </ElCard>

      <!-- Inline Preview Frame -->
      <ElCard
        v-if="previewLink && isSafeToolUrl(previewLink.url)"
        class="cloud-preview-card"
        :class="{ 'is-fullscreen': previewFullscreen }"
        shadow="never"
      >
        <template #header>
          <div class="cloud-card-header">
            <span class="cloud-card-header__title">
              <ArtSvgIcon icon="ri:window-line" />
              {{ previewLink.name }}
              <span class="cloud-mono text-xs cloud-muted">{{ previewLink.url }}</span>
            </span>
            <div class="cloud-preview-actions">
              <ElButton
                link
                type="primary"
                data-gate-action="query"
                @click="previewFullscreen = !previewFullscreen"
              >
                <ArtSvgIcon icon="ri:fullscreen-line" class="mr-1" />
                {{
                  previewFullscreen
                    ? $t('pages.cloud.observability.collapsePreview')
                    : $t('pages.cloud.observability.expandPreview')
                }}
              </ElButton>
              <ElButton
                link
                type="primary"
                data-gate-action="query"
                @click="openExternal(previewLink.url)"
              >
                <ArtSvgIcon icon="ri:external-link-line" class="mr-1" />
                {{ $t('pages.cloud.observability.openExternal') }}
              </ElButton>
              <ElButton link type="danger" data-gate-action="query" @click="closePreview">
                <ArtSvgIcon icon="ri:close-circle-line" class="mr-1" />
                {{ $t('pages.cloud.observability.closePreview') }}
              </ElButton>
            </div>
          </div>
        </template>

        <ElAlert
          type="info"
          :closable="false"
          show-icon
          :title="$t('pages.cloud.observability.embedBlockedTip')"
          class="mb-3"
        />

        <iframe
          :src="previewLink.url"
          :title="previewLink.name"
          class="cloud-iframe"
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
          referrerpolicy="no-referrer"
        />
      </ElCard>
    </template>
  </div>
</template>

<script setup lang="ts">
  import { useCloudRefresh } from '../useCloudRefresh'
  import { computed, ref } from 'vue'
  import { useI18n } from 'vue-i18n'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import ArtCopyButton from '@/components/core/others/art-copy-button/index.vue'
  import CloudTraceTimeline from '../overview/components/CloudTraceTimeline.vue'
  import ServiceGradeBadge from '../overview/components/ServiceGradeBadge.vue'
  import { gradeServiceHealth, severity } from '../overview/composables/serviceHealthGrading'
  import { extractTraceId, traceToolUrl } from '../overview/composables/traceLookup'
  import {
    fetchCloudOverview,
    fetchCloudObservabilityLinks,
    type CloudOverview,
    type CloudObservabilityLink
  } from '@/api/cloud'
  import { isSafeToolUrl, OBSERVABILITY_ENV_HINTS } from '../../utils'

  defineOptions({ name: 'CloudObservability' })

  const { t } = useI18n()

  const links = ref<CloudObservabilityLink[]>([])
  const previewLink = ref<CloudObservabilityLink | null>(null)
  const previewFullscreen = ref(false)

  const readyCount = computed(() => links.value.filter((i) => i.configured).length)

  function toolIcon(id: string): string {
    switch (id) {
      case 'admin':
        return 'ri:dashboard-line'
      case 'grafana':
        return 'ri:bar-chart-box-line'
      case 'skywalking':
        return 'ri:route-line'
      case 'nacos':
        return 'ri:server-line'
      case 'sentinel':
        return 'ri:speed-line'
      case 'swaggerUi':
        return 'ri:book-open-line'
      case 'mergedApiDocs':
        return 'ri:code-box-line'
      default:
        return 'ri:plug-line'
    }
  }

  function iconTone(item: CloudObservabilityLink): string {
    if (!item.configured) return 'is-info'
    if (item.category === 'docs') return 'is-success'
    if (item.category === 'traffic') return 'is-warning'
    return ''
  }

  function categoryLabel(category: string): string {
    switch (category) {
      case 'monitor':
        return t('pages.cloud.observability.categoryMonitor')
      case 'metrics':
        return t('pages.cloud.observability.categoryMetrics')
      case 'tracing':
        return t('pages.cloud.observability.categoryTracing')
      case 'registry':
        return t('pages.cloud.observability.categoryRegistry')
      case 'traffic':
        return t('pages.cloud.observability.categoryTraffic')
      case 'docs':
        return t('pages.cloud.observability.categoryDocs')
      default:
        return category
    }
  }

  function envHintFor(id: string): string {
    return OBSERVABILITY_ENV_HINTS[id] || `MUGSUN_CLOUD_GOVERNANCE_${id.toUpperCase()}_URL`
  }

  function togglePreview(item: CloudObservabilityLink): void {
    if (previewLink.value?.id === item.id) {
      closePreview()
      return
    }
    previewLink.value = item
    previewFullscreen.value = false
  }

  function closePreview(): void {
    previewLink.value = null
    previewFullscreen.value = false
  }

  function openExternal(url: string): void {
    if (!isSafeToolUrl(url)) return
    window.open(url, '_blank', 'noopener,noreferrer')
  }

  const {
    loading,
    loadError,
    stale,
    lastUpdated,
    lastSuccess,
    refresh: refreshLinks
  } = useCloudRefresh(fetchCloudObservabilityLinks, (data) => {
    links.value = data
    if (previewLink.value) {
      const refreshed = links.value.find((i) => i.id === previewLink.value?.id)
      if (!refreshed?.configured || !refreshed.embeddable) closePreview()
      else previewLink.value = refreshed
    }
  })
  const overview = ref<CloudOverview>()
  const health = useCloudRefresh(fetchCloudOverview, (data) => {
    overview.value = data
  })
  function loadLinks() {
    void health.refresh()
    void refreshLinks()
  }
  const graded = computed(() =>
    (overview.value?.services ?? [])
      .flatMap((service) =>
        (service.instances ?? []).map((instance) => ({
          serviceId: service.serviceId,
          instanceId: instance.instanceId,
          grade: gradeServiceHealth(instance),
          trace: extractTraceId(instance)
        }))
      )
      .sort((a, b) => severity[b.grade.level] - severity[a.grade.level])
  )
  const query = ref('')
  const traceId = ref('')
  const normalized = computed(() => extractTraceId(query.value))
  const traceTools = computed(() =>
    links.value
      .map((tool) => ({
        id: tool.id,
        name: tool.name,
        href: traceToolUrl(tool, normalized.value)
      }))
      .filter((tool) => tool.href)
  )
  function inspect(input: string) {
    const id = extractTraceId(input)
    if (!id) return
    query.value = id
    traceId.value = id
  }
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

  .art-resource-card.is-previewing {
    border-color: var(--el-color-primary);
  }

  .cloud-preview-card {
    border: 1px solid var(--art-card-border);
    border-radius: var(--art-radius-lg, 10px);

    &.is-fullscreen {
      position: fixed;
      inset: 16px;
      z-index: 2000;
      display: flex;
      flex-direction: column;
      box-shadow: 0 20px 60px rgb(0 0 0 / 30%);
    }
  }

  .cloud-card-header {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 14px;
    align-items: center;
    justify-content: space-between;
  }

  .cloud-card-header__title {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    font-size: 14px;
    font-weight: 600;
    color: var(--art-gray-900);
  }

  .cloud-preview-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 10px;
    align-items: center;
  }

  .cloud-iframe {
    width: 100%;
    height: 620px;
    background: var(--el-color-white);
    border: 1px solid var(--art-card-border);
    border-radius: var(--art-radius-md, 8px);

    .is-fullscreen & {
      flex: 1;
      height: calc(100vh - 180px);
    }
  }

  .cloud-mono {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 12px;
  }

  .cloud-muted {
    color: var(--art-gray-500);
  }

  .trace-tools {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 12px;

    .el-input {
      flex: 1 1 220px;
    }

    .el-button {
      margin-left: 0;
    }
  }

  .trace-link {
    overflow-wrap: anywhere;
    white-space: normal;
  }
</style>
