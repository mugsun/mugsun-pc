<!-- 缓存管理：按前缀分组查看 Redis 键、查看值/TTL、清除 -->
<template>
  <div class="cache-page art-full-height">
    <div class="cache-split">
      <!-- 左：缓存分组 -->
      <ElCard class="art-table-card cache-panel" shadow="never">
        <div class="art-page-toolbar panel-toolbar">
          <div class="art-page-toolbar__left panel-heading">
            <span class="panel-badge panel-badge--primary">
              <ArtSvgIcon icon="ri:database-2-line" />
            </span>
            <span class="panel-title">{{ $t('pages.system.cache.groupTitle') }}</span>
            <ElTag size="small" type="info" class="tabular-nums">{{ groups.length }}</ElTag>
          </div>
          <div class="art-page-toolbar__right">
            <ElButton data-gate-action="query" :loading="groupLoading" @click="loadGroups"
              ><ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{
                $t('pages.system.cache.refreshBtn')
              }}</ElButton
            >
          </div>
        </div>
        <div class="cache-table-wrap">
          <ElTable
            ref="groupTableRef"
            v-loading="groupLoading"
            :data="groups"
            height="100%"
            row-key="name"
            highlight-current-row
            @row-click="onGroupSelect"
          >
            <template #empty>
              <ArtEmptyState
                v-if="!groupLoading"
                size="compact"
                :error="groupError"
                :description="groupError ? $t('common.session.loadFailed') : $t('common.noData')"
              >
                <template v-if="groupError" #actions>
                  <ElButton data-gate-action="query" @click="loadGroups">
                    {{ $t('common.session.retry') }}
                  </ElButton>
                </template>
              </ArtEmptyState>
              <span v-else />
            </template>
            <ElTableColumn
              prop="name"
              :label="$t('pages.system.cache.colName')"
              min-width="160"
              class-name="font-mono-code"
              show-overflow-tooltip
            />
            <ElTableColumn
              prop="count"
              :label="$t('pages.system.cache.colCount')"
              width="90"
              align="right"
              class-name="tabular-nums"
            >
              <template v-slot="{ row }">{{ formatNumber(Number(row.count ?? 0)) }}</template>
            </ElTableColumn>
          </ElTable>
        </div>
      </ElCard>

      <!-- 右：键列表 -->
      <ElCard class="art-table-card cache-panel" shadow="never">
        <div class="art-page-toolbar panel-toolbar">
          <div class="art-page-toolbar__left panel-heading">
            <span class="panel-badge panel-badge--accent">
              <ArtSvgIcon icon="ri:key-2-line" />
            </span>
            <span class="panel-title" :class="{ 'font-mono-code': !!selectedGroup }">
              {{ selectedGroup ? selectedGroup.name : $t('pages.system.cache.keyListEmpty') }}
            </span>
            <ElTag v-if="selectedGroup" size="small" type="primary" class="tabular-nums">{{
              keys.length
            }}</ElTag>
          </div>
          <div class="art-page-toolbar__right">
            <ElButton
              data-gate-action="delete"
              v-perm="'sys:cache:manage'"
              type="danger"
              plain
              :disabled="!canClearGroup"
              :loading="clearPlan.executing.value"
              @click="clearGroup"
              ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                $t('pages.system.cache.clearGroupBtn')
              }}</ElButton
            >
          </div>
        </div>
        <div v-if="selectedGroup" class="cache-filter">
          <ElInput
            v-model="keyword"
            clearable
            :aria-label="t('c5OpsNotify.cache.search')"
            :placeholder="t('c5OpsNotify.cache.search')"
          />
          <span class="tabular-nums" role="status">
            {{ filteredKeys.length }} / {{ keys.length }}
          </span>
        </div>
        <div class="cache-table-wrap">
          <ElTable v-loading="keyLoading" :data="keyRows" height="100%">
            <template #empty>
              <span v-if="keyLoading" />
              <ArtEmptyState
                v-else-if="keyError"
                error
                size="compact"
                :description="$t('common.session.loadFailed')"
              >
                <template #actions>
                  <ElButton data-gate-action="query" @click="onGroupSelect(selectedGroup)">
                    {{ $t('common.session.retry') }}
                  </ElButton>
                </template>
              </ArtEmptyState>
              <ArtEmptyState
                v-else
                scene="empty-data"
                size="compact"
                :description="
                  keyword.trim()
                    ? t('c5OpsNotify.cache.noMatch')
                    : selectedGroup
                      ? $t('common.noData')
                      : $t('pages.system.cache.keyListEmpty')
                "
              />
            </template>
            <ElTableColumn type="index" :label="$t('table.column.index')" width="64" fixed="left" />
            <ElTableColumn
              :label="$t('pages.system.cache.colKey')"
              min-width="260"
              class-name="font-mono-code"
              show-overflow-tooltip
            >
              <template v-slot="{ row }">{{ row.key }}</template>
            </ElTableColumn>
            <ElTableColumn :label="$t('pages.system.cache.colOperation')" width="164" fixed="right">
              <template v-slot="{ row }">
                <ElButton
                  data-gate-action="query"
                  link
                  type="primary"
                  size="small"
                  @click="viewKey(row.key)"
                  ><ArtSvgIcon icon="ri:eye-line" class="btn-icon" />{{
                    $t('pages.system.cache.viewBtn')
                  }}</ElButton
                >
                <ElButton
                  data-gate-action="delete"
                  v-perm="'sys:cache:manage'"
                  link
                  type="danger"
                  size="small"
                  :disabled="clearing"
                  @click="removeKey(row.key)"
                  ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                    $t('pages.system.cache.clearBtn')
                  }}</ElButton
                >
              </template>
            </ElTableColumn>
          </ElTable>
        </div>
      </ElCard>
    </div>

    <ElDialog
      v-if="viewVisible"
      v-model="viewVisible"
      :title="$t('pages.system.cache.detailTitle')"
      width="min(620px, 94vw)"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
    >
      <ArtEmptyState
        v-if="detailStatus === 'error'"
        error
        size="compact"
        :description="$t('common.session.loadFailed')"
      >
        <template #actions>
          <ElButton data-gate-action="query" @click="viewKey(detail.key)">
            {{ $t('common.session.retry') }}
          </ElButton>
        </template>
      </ArtEmptyState>
      <ElDescriptions
        v-else
        v-loading="detailStatus === 'loading'"
        :column="1"
        border
        label-width="88px"
        class="cache-desc"
      >
        <ElDescriptionsItem :label="$t('pages.system.cache.colKey')">
          <code class="cache-key">{{ detail.key }}</code>
        </ElDescriptionsItem>
        <ElDescriptionsItem :label="$t('pages.system.cache.detailType')">
          <ElTag type="info" size="small">{{ detail.type || '—' }}</ElTag>
        </ElDescriptionsItem>
        <ElDescriptionsItem :label="$t('pages.system.cache.detailTtl')">
          <span class="tabular-nums" :title="ttlSeconds">{{ humanTtl }}</span>
        </ElDescriptionsItem>
        <ElDescriptionsItem :label="$t('pages.system.cache.detailValue')">
          <span v-if="detailStatus === 'loading'">—</span>
          <span v-else-if="detail.state === 'missing'">{{ $t('pages.system.cache.missing') }}</span>
          <span v-else-if="detail.state === 'expired'">{{ $t('pages.system.cache.expired') }}</span>
          <div v-else class="cache-code-block">
            <template v-if="valuePreview.truncated">
              <ElAlert
                type="warning"
                :closable="false"
                :title="t('c5OpsNotify.cache.large', { size: valuePreview.size })"
              />
              <div class="cache-preview-actions">
                <ElButton size="small" data-gate-action="query" @click="copyFullValue">
                  {{ t('c5OpsNotify.cache.copyFull') }}
                </ElButton>
                <ElButton
                  size="small"
                  data-gate-action="toggle"
                  :aria-expanded="expanded"
                  @click="toggleExpand"
                >
                  {{ t(expanded ? 'c5OpsNotify.cache.collapse' : 'c5OpsNotify.cache.expand') }}
                </ElButton>
              </div>
            </template>
            <pre
              class="art-code-pre cache-value"
              :class="{ 'has-copy': !!formattedDetailValue && !valuePreview.truncated }"
              >{{ formattedDetailValue || '—' }}</pre>
            <ElButton
              v-if="formattedDetailValue && !valuePreview.truncated"
              data-gate-action="query"
              link
              type="primary"
              size="small"
              class="cache-copy-btn"
              @click="copyFullValue"
              ><ArtSvgIcon icon="ri:file-copy-line" class="btn-icon" />{{
                $t('common.copy')
              }}</ElButton
            >
          </div>
        </ElDescriptionsItem>
      </ElDescriptions>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { computed, ref, onMounted, onActivated, onDeactivated } from 'vue'
  import { useAsyncSession } from '@/hooks/core/useAsyncSession'
  import { useDangerousActionPlan } from '@/hooks/core/useDangerousActionPlan'
  import { copyText } from '@/utils/clipboard'
  import { formatPayload } from '../log/shared/payload'
  import { filterCacheKeys, formatHumanTtl, prepareCacheValuePreview } from './cacheHelpers'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import { fetchCacheGroups, fetchCacheKeys, fetchCacheValue, fetchRemoveCache } from '@/api/cache'
  import { confirmDangerAction } from '@/utils/ui/confirmDanger'
  import { formatNumber } from '@/utils/intl'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'Cache' })

  const { t } = useI18n()

  type Group = Awaited<ReturnType<typeof fetchCacheGroups>>[number]
  const groupTableRef = ref<{ setCurrentRow: (group: Group) => void }>()
  const groupSession = useAsyncSession<Group[]>()
  const groups = computed(() => groupSession.data.value ?? [])
  const groupLoading = computed(() => groupSession.status.value === 'loading')
  const groupError = computed(() => groupSession.status.value === 'error')
  const keySession = useAsyncSession<readonly string[]>()
  const selectedGroup = computed(() =>
    groups.value.find((group) => group.name === keySession.targetKey.value)
  )
  const keys = computed(() =>
    keySession.status.value === 'ready' ? (keySession.data.value ?? []) : []
  )
  const keyword = ref('')
  const filteredKeys = computed(() => filterCacheKeys(keys.value, keyword.value))
  const keyRows = computed(() => filteredKeys.value.map((key) => ({ key })))
  const keyLoading = computed(() => keySession.status.value === 'loading')
  const keyError = computed(() => keySession.status.value === 'error')
  const clearPlan = useDangerousActionPlan<string[]>()
  const clearing = ref(false)
  const canClearGroup = computed(
    () => !!selectedGroup.value && keys.value.length > 0 && !clearing.value
  )

  interface CacheDetail {
    key: string
    type: string
    ttl: number | string | null
    value: unknown
    state: 'present' | 'missing' | 'expired'
  }
  const detailSession = useAsyncSession<CacheDetail>()
  const detailStatus = detailSession.status
  const viewVisible = computed({
    get: () => detailStatus.value !== 'idle',
    set: (open) => {
      if (!open) detailSession.reset()
    }
  })
  const detail = computed<CacheDetail>(
    () =>
      detailSession.data.value ?? {
        key: detailSession.targetKey.value ?? '',
        type: '',
        ttl: null,
        value: null,
        state: 'missing'
      }
  )

  const humanTtl = computed(() =>
    formatHumanTtl(detail.value.state === 'expired' ? -2 : detail.value.ttl, {
      never: t('c5OpsNotify.cache.never'),
      expired: t('pages.system.cache.expired'),
      day: t('c5OpsNotify.cache.day'),
      hour: t('c5OpsNotify.cache.hour'),
      minute: t('c5OpsNotify.cache.minute'),
      second: t('c5OpsNotify.cache.second')
    })
  )
  const ttlSeconds = computed(() =>
    Number(detail.value.ttl) > 0
      ? t('c5OpsNotify.cache.seconds', { count: detail.value.ttl })
      : undefined
  )
  const expanded = ref(false)
  const valuePreview = computed(() => prepareCacheValuePreview(detail.value.value))
  const formattedDetailValue = computed(() => {
    const { truncated, preview, full } = valuePreview.value
    if (truncated) return expanded.value ? full : preview + '…'
    return formatPayload(preview) ?? preview
  })

  function toggleExpand() {
    expanded.value = !expanded.value
  }

  const copyFullValue = async (): Promise<void> => {
    const text = valuePreview.value.full
    if (!text) return
    if (await copyText(text)) ElMessage.success(t('common.copied'))
    else ElMessage.warning(t('common.copyFailed'))
  }

  const loadGroups = async () => {
    const previous = keySession.targetKey.value
    keySession.reset()
    detailSession.reset()
    clearPlan.invalidate()
    await groupSession.run('groups', fetchCacheGroups, {
      onSuccess: (rows) => {
        const row = rows?.find((group) => group.name === previous) ?? rows?.[0]
        if (row) void onGroupSelect(row)
      }
    })
  }

  const onGroupSelect = async (row?: Group) => {
    if (!row || groupLoading.value) return
    keyword.value = ''
    detailSession.reset()
    clearPlan.invalidate()
    groupTableRef.value?.setCurrentRow(row)
    const name = row.name
    await keySession.run(name, async () => Object.freeze([...(await fetchCacheKeys(name))]))
  }

  const viewKey = async (key: string) => {
    if (!keys.value.includes(key)) return
    expanded.value = false
    await detailSession.run(key, async (): Promise<CacheDetail> => {
      const info: (Partial<CacheDetail> & { exists?: boolean; expired?: boolean }) | null =
        await fetchCacheValue(key)
      if (info?.key != null && info.key !== key) throw new Error('Cache key mismatch')
      const expired = info?.expired === true || Number(info?.ttl) === -2
      const missing =
        !info ||
        info.exists === false ||
        info.type?.toLowerCase() === 'none' ||
        (info.exists !== true && !info.type && info.ttl == null && info.value == null)
      if (expired || missing) {
        return { key, type: '', ttl: null, value: null, state: expired ? 'expired' : 'missing' }
      }
      return {
        key,
        type: info.type ?? '',
        ttl: info.ttl ?? null,
        value: info.value ?? null,
        state: 'present'
      }
    })
  }

  const removeKey = async (key: string) => {
    if (clearing.value || !keys.value.includes(key)) return
    const seq = keySession.seq.value
    clearing.value = true
    try {
      await ElMessageBox.confirm(
        t('pages.system.cache.clearKeyConfirm', { name: key }),
        t('pages.system.cache.clearTitle'),
        { type: 'warning' }
      )
      if (seq !== keySession.seq.value) return
      await fetchRemoveCache([key])
      if (seq !== keySession.seq.value) return
      ElMessage.success(t('pages.system.cache.clearSuccess'))
      await loadGroups()
    } catch {
      // 用户取消或请求层已提示错误
    } finally {
      clearing.value = false
    }
  }

  const clearGroup = async () => {
    if (!canClearGroup.value || !selectedGroup.value) return
    const seq = keySession.seq.value
    const name = selectedGroup.value.name
    const all = keys.value
    const batches: string[][] = []
    for (let i = 0; i < all.length; i += 200) batches.push(all.slice(i, i + 200))
    const plan = clearPlan.prepare({ targetLabel: name, items: batches })
    const current = () =>
      keySession.seq.value === seq && selectedGroup.value?.name === name && keys.value === all
    clearing.value = true
    try {
      const confirmed = await confirmDangerAction({
        title: t('pages.system.cache.clearGroupTitle'),
        description: t('pages.system.cache.clearGroupConfirm', { name, count: all.length }),
        expectedText: name
      })
      if (!confirmed || !current() || clearPlan.snapshot.value !== plan) return
      // 失败即停。已经发出的批次按实际响应计数，未发出的批次全部跳过。
      let failed = false
      const result = await clearPlan.execute(
        async (batch) => {
          try {
            await fetchRemoveCache([...batch])
          } catch (err) {
            failed = true
            throw err
          }
        },
        { context: plan, skip: () => failed || !current() }
      )
      const summary = t('pages.system.cache.clearResult', {
        name,
        succeeded: result.succeeded.reduce((sum, batch) => sum + batch.length, 0),
        failed: result.failed.reduce((sum, entry) => sum + entry.item.length, 0),
        skipped: result.skipped.reduce((sum, batch) => sum + batch.length, 0)
      })
      if (result.failed.length || result.skipped.length) ElMessage.warning(summary)
      else ElMessage.success(summary)
      if (current()) await loadGroups()
    } finally {
      clearPlan.invalidate()
      clearing.value = false
    }
  }

  onMounted(loadGroups)
  onActivated(() => {
    if (groupSession.stale.value) void loadGroups()
  })

  onDeactivated(() => {
    viewVisible.value = false
    ElMessageBox.close()
  })
</script>

<style lang="scss" scoped>
  .cache-page {
    .cache-split {
      display: grid;
      flex: 1;
      grid-template-columns: minmax(280px, 1fr) minmax(0, 2fr);
      gap: 12px;
      height: 100%;
      min-height: 0;

      @media (width <= 992px) {
        grid-template-columns: minmax(0, 1fr);
        height: auto;
      }
    }

    .cache-panel {
      height: 100%;
      margin-top: 0;

      :deep(.el-card__body) {
        display: flex;
        flex-direction: column;
        height: 100%;
      }

      @media (width <= 992px) {
        min-height: 320px;
      }
    }

    .panel-toolbar {
      margin-bottom: 12px;
    }

    .panel-heading {
      flex-wrap: nowrap;
      gap: 8px;
      min-width: 0;
    }

    .panel-badge {
      display: inline-flex;
      flex-shrink: 0;
      align-items: center;
      justify-content: center;
      width: 28px;
      height: 28px;
      font-size: 15px;
      border-radius: 7px;

      &--primary {
        color: var(--el-color-primary);
        background: color-mix(in srgb, var(--el-color-primary) 10%, transparent);
        border: 1px solid color-mix(in srgb, var(--el-color-primary) 20%, transparent);
      }

      &--accent {
        color: var(--el-color-warning);
        background: color-mix(in srgb, var(--el-color-warning) 12%, transparent);
        border: 1px solid color-mix(in srgb, var(--el-color-warning) 22%, transparent);
      }
    }

    .panel-title {
      overflow: hidden;
      text-overflow: ellipsis;
      font-size: 14px;
      font-weight: 600;
      color: var(--art-gray-900);
      white-space: nowrap;
    }

    .cache-table-wrap {
      flex: 1;
      min-height: 0;
    }

    :deep(.el-table__body tr) {
      cursor: pointer;
    }

    .cache-desc :deep(.el-descriptions__label) {
      white-space: nowrap;
    }

    .cache-key {
      font-family: var(--art-font-mono);
      font-size: 12px;
      word-break: break-all;
    }

    .cache-filter,
    .cache-preview-actions {
      display: flex;
      gap: 8px;
      align-items: center;
      margin-bottom: 10px;
    }

    .cache-filter > span {
      font-size: 12px;
      color: var(--el-text-color-secondary);
      white-space: nowrap;
    }

    .cache-preview-actions {
      flex-wrap: wrap;
      margin-top: 8px;
    }

    .cache-preview-actions :deep(.el-button + .el-button) {
      margin-left: 0;
    }

    .cache-code-block {
      position: relative;
      width: 100%;
    }

    .cache-value {
      max-height: 260px;
    }

    .cache-value.has-copy {
      padding-right: 72px;
    }

    .cache-copy-btn {
      position: absolute;
      top: 8px;
      right: 8px;
      padding: 3px 8px;
      color: var(--art-primary-text, var(--el-color-primary));
      background: var(--el-bg-color-overlay, var(--default-box-color));
      border: 1px solid var(--default-border);
      border-radius: 5px;
    }
  }
</style>
