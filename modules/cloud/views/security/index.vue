<template>
  <div class="cloud-page">
    <div class="cloud-hero-bar">
      <div class="cloud-hero-bar__info">
        <div class="cloud-hero-bar__title-row">
          <ArtSvgIcon icon="ri:shield-keyhole-line" class="cloud-hero-bar__icon" />
          <h2 class="cloud-hero-bar__title">{{ $t('pages.cloud.security.title') }}</h2>
        </div>
        <p class="cloud-hero-bar__sub">{{ $t('pages.cloud.security.subtitle') }}</p>
      </div>
      <div class="cloud-hero-bar__actions">
        <ElButton
          data-gate-action="query"
          :disabled="previewBlocked"
          @click="previewVisible = true"
          >{{ $t('c5CloudOpen.review.security') }}</ElButton
        >
        <ElButton type="primary" data-gate-action="query" :loading="loading" @click="loadSecurity">
          <ArtSvgIcon icon="ri:refresh-line" class="mr-1" />
          {{ $t('pages.cloud.common.refresh') }}
        </ElButton>
      </div>
    </div>

    <ElAlert
      v-if="stale && security"
      type="warning"
      :closable="false"
      show-icon
      :title="$t('reliability.stale', { time: lastUpdated })"
    >
      <span>{{ loadError || $t('reliability.expired') }}</span>
      <ElButton data-gate-action="query" :loading="loading" link @click="loadSecurity">{{
        $t('pages.cloud.common.retry')
      }}</ElButton>
    </ElAlert>
    <ElSkeleton v-if="loading && !security" :rows="8" animated class="cloud-skeleton-card" />

    <ElCard v-else-if="loadError && !security" class="art-table-card" shadow="never">
      <ArtEmptyState
        error
        :title="$t('pages.cloud.common.loadFailed')"
        :description="loadError || $t('pages.cloud.common.loadFailedDesc')"
      >
        <template #actions>
          <ElButton type="primary" data-gate-action="query" @click="loadSecurity">
            <ArtSvgIcon icon="ri:refresh-line" class="mr-1" />
            {{ $t('pages.cloud.common.retry') }}
          </ElButton>
        </template>
      </ArtEmptyState>
    </ElCard>

    <template v-else-if="security">
      <!-- Audit Hash Chain Hero Card -->
      <div class="cloud-audit-hero" :class="`is-${auditState}`">
        <div class="cloud-audit-hero__badge">
          <ArtSvgIcon
            :icon="auditState === 'valid' ? 'ri:shield-keyhole-fill' : 'ri:error-warning-fill'"
            class="cloud-audit-hero__icon"
          />
        </div>
        <div class="cloud-audit-hero__body">
          <div class="cloud-audit-hero__title-row">
            <span class="cloud-audit-hero__label">{{ $t('pages.cloud.security.auditTitle') }}</span>
            <ElTag :type="auditTagType" size="small" effect="dark">
              {{ auditHeadline }}
            </ElTag>
          </div>
          <p class="cloud-audit-hero__desc">
            {{
              security.auditChain?.message ||
              security.auditChain?.reason ||
              $t('pages.cloud.security.auditHint')
            }}
          </p>
          <div class="cloud-audit-hero__stats">
            <div v-if="typeof security.auditChain?.verified === 'number'" class="cloud-audit-stat">
              <span>{{ $t('pages.cloud.security.auditVerifiedCount') }}</span>
              <strong>{{ security.auditChain.verified }}</strong>
            </div>
            <div
              v-if="typeof security.auditChain?.verifiedBefore === 'number'"
              class="cloud-audit-stat"
            >
              <span>{{ $t('pages.cloud.security.auditVerifiedBefore') }}</span>
              <strong>{{ security.auditChain.verifiedBefore }}</strong>
            </div>
            <div
              v-if="
                security.auditChain?.tamperedId !== undefined &&
                security.auditChain?.tamperedId !== null
              "
              class="cloud-audit-stat is-danger"
            >
              <span>{{ $t('pages.cloud.security.auditTamperedId') }}</span>
              <strong class="cloud-mono">{{ String(security.auditChain.tamperedId) }}</strong>
            </div>
          </div>
        </div>
        <div class="cloud-audit-hero__action">
          <ElButton
            :type="auditState === 'valid' ? 'success' : 'primary'"
            data-gate-action="query"
            :loading="loading"
            @click="loadSecurity"
          >
            <ArtSvgIcon icon="ri:refresh-line" class="mr-1" />
            {{ $t('pages.cloud.security.reverify') }}
          </ElButton>
        </div>
      </div>

      <!-- Zero-Trust Governance Posture -->
      <ElCard class="cloud-panel-card" shadow="never">
        <template #header>
          <div class="cloud-card-header">
            <span class="cloud-card-header__title">
              <ArtSvgIcon icon="ri:key-2-line" />
              {{ $t('pages.cloud.security.postureTitle') }}
            </span>
          </div>
        </template>

        <div class="cloud-posture-grid">
          <div class="cloud-posture-item">
            <span class="cloud-posture-item__label">{{
              $t('pages.cloud.security.postureInner')
            }}</span>
            <ElTag
              :type="security.innerConfigured ? 'success' : 'danger'"
              size="small"
              effect="light"
            >
              {{
                security.innerConfigured
                  ? $t('pages.cloud.common.enabled')
                  : $t('pages.cloud.common.disabled')
              }}
            </ElTag>
          </div>
          <div class="cloud-posture-item">
            <span class="cloud-posture-item__label">{{
              $t('pages.cloud.security.postureStrict')
            }}</span>
            <ElTag
              :type="security.strictAllowlist ? 'success' : 'warning'"
              size="small"
              effect="light"
            >
              {{
                security.strictAllowlist
                  ? $t('pages.cloud.common.enabled')
                  : $t('pages.cloud.common.disabled')
              }}
            </ElTag>
          </div>
          <div class="cloud-posture-item">
            <span class="cloud-posture-item__label">{{
              $t('pages.cloud.security.postureKeyId')
            }}</span>
            <ElTag
              :type="security.keyIdConfigured ? 'success' : 'info'"
              size="small"
              effect="light"
            >
              {{
                security.keyIdConfigured
                  ? $t('pages.cloud.common.configured')
                  : $t('pages.cloud.common.notConfigured')
              }}
            </ElTag>
          </div>
          <div class="cloud-posture-item">
            <span class="cloud-posture-item__label">{{
              $t('pages.cloud.security.postureMtls')
            }}</span>
            <ElTag :type="security.mtlsEnabled ? 'success' : 'info'" size="small" effect="light">
              {{
                security.mtlsEnabled
                  ? $t('pages.cloud.common.enabled')
                  : $t('pages.cloud.common.disabled')
              }}
            </ElTag>
          </div>
          <div class="cloud-posture-item">
            <span class="cloud-posture-item__label">{{
              $t('pages.cloud.security.postureProtectedPaths')
            }}</span>
            <strong class="cloud-posture-item__num">{{ security.protectedPathCount }}</strong>
          </div>
          <div class="cloud-posture-item">
            <span class="cloud-posture-item__label">{{
              $t('pages.cloud.security.postureCallerSecrets')
            }}</span>
            <strong class="cloud-posture-item__num">{{ security.callerSecretCount }}</strong>
          </div>
          <div class="cloud-posture-item">
            <span class="cloud-posture-item__label">{{
              $t('pages.cloud.security.postureExtraRules')
            }}</span>
            <strong class="cloud-posture-item__num">{{ security.extraAllowedRuleCount }}</strong>
          </div>
          <div class="cloud-posture-item">
            <span class="cloud-posture-item__label">{{
              $t('pages.cloud.security.postureCustomCallers')
            }}</span>
            <ElTag
              :type="security.hasCustomAllowedCallers ? 'warning' : 'info'"
              size="small"
              effect="light"
            >
              {{
                security.hasCustomAllowedCallers
                  ? $t('pages.cloud.common.yes')
                  : $t('pages.cloud.common.no')
              }}
            </ElTag>
          </div>
        </div>

        <div class="cloud-extra-box">
          <div class="cloud-sub-heading">{{ $t('pages.cloud.security.extraTitle') }}</div>
          <div v-if="extraCallerEntries.length > 0" class="cloud-extra-list">
            <div v-for="entry in extraCallerEntries" :key="entry.path" class="cloud-extra-row">
              <span class="cloud-mono font-semibold">{{ entry.path }}</span>
              <div class="cloud-caller-tags">
                <ElTag
                  v-for="caller in entry.callers"
                  :key="caller"
                  size="small"
                  type="warning"
                  effect="plain"
                >
                  {{ caller }}
                </ElTag>
                <span v-if="entry.callers.length === 0" class="cloud-muted">
                  {{ $t('pages.cloud.common.none') }}
                </span>
              </div>
            </div>
          </div>
          <div v-else class="cloud-muted text-xs">
            {{ $t('pages.cloud.security.extraEmpty') }}
          </div>
        </div>
      </ElCard>

      <!-- Built-in Allowlist Table -->
      <ElCard class="cloud-panel-card" shadow="never">
        <template #header>
          <div class="cloud-card-header">
            <span class="cloud-card-header__title">
              <ArtSvgIcon icon="ri:lock-line" />
              {{ $t('pages.cloud.security.allowlistTitle') }}
              <ElTag size="small" type="info" effect="plain">{{ filteredAllowlist.length }}</ElTag>
            </span>
            <div class="cloud-filter-bar">
              <ElRadioGroup v-model="ruleFilter" size="small">
                <ElRadioButton value="all">
                  {{ $t('pages.cloud.security.allowlistFilterAll') }}
                </ElRadioButton>
                <ElRadioButton value="exact">
                  {{ $t('pages.cloud.security.allowlistFilterExact') }}
                </ElRadioButton>
                <ElRadioButton value="prefix">
                  {{ $t('pages.cloud.security.allowlistFilterPrefix') }}
                </ElRadioButton>
              </ElRadioGroup>
              <ElInput
                v-model="allowlistKeyword"
                clearable
                :placeholder="$t('pages.cloud.security.allowlistSearch')"
                class="cloud-filter-input"
              >
                <template #prefix>
                  <ArtSvgIcon icon="ri:search-line" />
                </template>
              </ElInput>
            </div>
          </div>
        </template>

        <ElTable
          :data="filteredAllowlist"
          row-key="key"
          stripe
          max-height="520"
          :empty-text="$t('pages.cloud.security.allowlistEmpty')"
        >
          <ElTableColumn :label="$t('pages.cloud.security.colRuleType')" width="100" align="center">
            <template #default="{ row }">
              <ElTag
                :type="row.type === 'exact' ? 'primary' : 'warning'"
                size="small"
                effect="light"
              >
                {{
                  row.type === 'exact'
                    ? $t('pages.cloud.security.ruleExact')
                    : $t('pages.cloud.security.rulePrefix')
                }}
              </ElTag>
            </template>
          </ElTableColumn>
          <ElTableColumn prop="path" :label="$t('pages.cloud.security.colPath')" min-width="280">
            <template #default="{ row }">
              <span class="cloud-mono font-semibold">{{ row.path }}</span>
            </template>
          </ElTableColumn>
          <ElTableColumn :label="$t('pages.cloud.security.colCallers')" min-width="260">
            <template #default="{ row }">
              <div class="cloud-caller-tags">
                <ElTag
                  v-for="caller in row.callers"
                  :key="caller"
                  size="small"
                  type="info"
                  effect="plain"
                >
                  {{ caller }}
                </ElTag>
              </div>
            </template>
          </ElTableColumn>
        </ElTable>
      </ElCard>
    </template>
    <SecurityPolicyPreviewDrawer
      v-if="previewVisible && security"
      :security="security"
      :blocked="previewBlocked"
      @close="previewVisible = false"
    />
  </div>
</template>

<script setup lang="ts">
  import SecurityPolicyPreviewDrawer from './SecurityPolicyPreviewDrawer.vue'
  import { useCloudRefresh } from '../useCloudRefresh'
  import { computed, ref } from 'vue'
  import { useI18n } from 'vue-i18n'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { fetchCloudSecurity, type CloudSecurityOverview } from '@/api/cloud'

  defineOptions({ name: 'CloudSecurity' })

  interface AllowlistRow {
    key: string
    type: 'exact' | 'prefix'
    path: string
    callers: string[]
  }

  const { t } = useI18n()

  const security = ref<CloudSecurityOverview | null>(null)
  const ruleFilter = ref<'all' | 'exact' | 'prefix'>('all')
  const allowlistKeyword = ref('')

  const auditState = computed<'valid' | 'invalid' | 'unknown'>(() => {
    const chain = security.value?.auditChain
    if (!chain || !chain.available || chain.valid === null || chain.valid === undefined) {
      return 'unknown'
    }
    return chain.valid ? 'valid' : 'invalid'
  })

  const auditTagType = computed<'success' | 'danger' | 'warning'>(() => {
    if (auditState.value === 'valid') return 'success'
    if (auditState.value === 'invalid') return 'danger'
    return 'warning'
  })

  const auditHeadline = computed(() => {
    const chain = security.value?.auditChain
    if (!chain || !chain.available) return t('pages.cloud.security.auditAbsent')
    if (chain.valid === true) return t('pages.cloud.security.auditValid')
    if (chain.valid === false) return t('pages.cloud.security.auditInvalid')
    return t('pages.cloud.security.auditUnavailable')
  })

  const extraCallerEntries = computed(() => {
    const map = security.value?.extraAllowedCallers || {}
    return Object.entries(map).map(([path, callers]) => ({
      path,
      callers: Array.isArray(callers) ? callers : []
    }))
  })

  const allowlistRows = computed<AllowlistRow[]>(() => {
    const rows: AllowlistRow[] = []
    for (const item of security.value?.protectedExactPaths || []) {
      rows.push({
        key: `exact:${item.path}`,
        type: 'exact',
        path: item.path,
        callers: item.callers || []
      })
    }
    for (const item of security.value?.protectedPrefixPaths || []) {
      rows.push({
        key: `prefix:${item.prefix}`,
        type: 'prefix',
        path: item.prefix,
        callers: item.callers || []
      })
    }
    return rows
  })

  const filteredAllowlist = computed<AllowlistRow[]>(() => {
    const kw = allowlistKeyword.value.trim().toLowerCase()
    return allowlistRows.value.filter((row) => {
      if (ruleFilter.value !== 'all' && row.type !== ruleFilter.value) return false
      if (kw) {
        const hay = `${row.path} ${row.callers.join(' ')}`.toLowerCase()
        if (!hay.includes(kw)) return false
      }
      return true
    })
  })

  const {
    loading,
    loadError,
    stale,
    lastUpdated,
    refresh: loadSecurity
  } = useCloudRefresh(fetchCloudSecurity, (data) => {
    security.value = data
  })
  const previewVisible = ref(false)
  const previewBlocked = computed(() => loading.value || stale.value || !security.value)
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

  .cloud-audit-hero {
    display: flex;
    flex-wrap: wrap;
    gap: 16px;
    align-items: center;
    padding: 20px 22px;
    background: var(--default-box-color);
    border: 1px solid var(--art-card-border);
    border-radius: var(--art-radius-lg, 10px);
    box-shadow: var(--art-card-shadow);

    &.is-valid {
      background: color-mix(in srgb, var(--el-color-success) 7%, var(--default-box-color));
      border-color: color-mix(in srgb, var(--el-color-success) 35%, var(--art-card-border));
    }

    &.is-invalid {
      background: color-mix(in srgb, var(--el-color-danger) 7%, var(--default-box-color));
      border-color: color-mix(in srgb, var(--el-color-danger) 35%, var(--art-card-border));
    }

    &.is-unknown {
      background: color-mix(in srgb, var(--el-color-warning) 7%, var(--default-box-color));
      border-color: color-mix(in srgb, var(--el-color-warning) 35%, var(--art-card-border));
    }
  }

  .cloud-audit-hero__badge {
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: 56px;
    height: 56px;
    background: var(--default-box-color);
    border: 1px solid var(--art-card-border);
    border-radius: 14px;

    .is-valid & {
      color: var(--el-color-success);
      border-color: color-mix(in srgb, var(--el-color-success) 35%, transparent);
    }

    .is-invalid & {
      color: var(--el-color-danger);
      border-color: color-mix(in srgb, var(--el-color-danger) 35%, transparent);
    }

    .is-unknown & {
      color: var(--el-color-warning);
      border-color: color-mix(in srgb, var(--el-color-warning) 35%, transparent);
    }
  }

  .cloud-audit-hero__icon {
    font-size: 30px;
  }

  .cloud-audit-hero__body {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 6px;
    min-width: 240px;
  }

  .cloud-audit-hero__title-row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .cloud-audit-hero__label {
    font-size: 16px;
    font-weight: 600;
    color: var(--art-gray-900);
  }

  .cloud-audit-hero__desc {
    margin: 0;
    font-size: 13px;
    color: var(--art-gray-600);
  }

  .cloud-audit-hero__stats {
    display: flex;
    flex-wrap: wrap;
    gap: 14px;
    margin-top: 2px;
  }

  .cloud-audit-stat {
    display: inline-flex;
    gap: 6px;
    align-items: baseline;
    font-size: 12.5px;
    color: var(--art-gray-600);

    strong {
      font-size: 16px;
      font-variant-numeric: tabular-nums;
      color: var(--art-gray-900);
    }

    &.is-danger strong {
      color: var(--el-color-danger);
    }
  }

  .cloud-panel-card {
    border: 1px solid var(--art-card-border);
    border-radius: var(--art-radius-lg, 10px);
  }

  .cloud-card-header {
    display: flex;
    flex-wrap: wrap;
    gap: 10px 14px;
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

  .cloud-posture-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
    gap: 12px;
  }

  .cloud-posture-item {
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
    padding: 12px 14px;
    background: var(--art-surface-subtle);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: var(--art-radius-md, 8px);
  }

  .cloud-posture-item__label {
    font-size: 12.5px;
    color: var(--art-gray-600);
  }

  .cloud-posture-item__num {
    font-size: 17px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    color: var(--art-gray-900);
  }

  .cloud-extra-box {
    padding-top: 14px;
    margin-top: 14px;
    border-top: 1px solid var(--el-border-color-lighter);
  }

  .cloud-sub-heading {
    margin-bottom: 8px;
    font-size: 13px;
    font-weight: 600;
    color: var(--art-gray-700);
  }

  .cloud-extra-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .cloud-extra-row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 12px;
    align-items: center;
    justify-content: space-between;
    padding: 8px 12px;
    background: var(--art-surface-subtle);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: var(--art-radius-sm, 6px);
  }

  .cloud-caller-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
  }

  .cloud-filter-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .cloud-filter-input {
    width: 240px;
  }

  .cloud-mono {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 12.5px;
  }

  .cloud-muted {
    color: var(--art-gray-500);
  }
</style>
