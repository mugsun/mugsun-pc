<!-- 缓存管理：按前缀分组查看 Redis 键、查看值/TTL、清除 -->
<template>
  <div class="cache-page art-full-height">
    <ElRow :gutter="12" class="cache-row">
      <!-- 左：缓存分组 -->
      <ElCol :xs="24" :lg="8">
        <ElCard class="art-table-card" shadow="never">
          <div class="panel-toolbar">
            <span class="panel-title">{{ $t('pages.system.cache.groupTitle') }}</span>
            <ElButton data-gate-action="query" @click="loadGroups"
              ><ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{
                $t('pages.system.cache.refreshBtn')
              }}</ElButton
            >
          </div>
          <ElTable
            ref="groupTableRef"
            v-loading="groupLoading"
            :data="groups"
            max-height="calc(100vh - 220px)"
            row-key="name"
            highlight-current-row
            @row-click="onGroupSelect"
          >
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
              <template #default="{ row }">{{ Number(row.count ?? 0).toLocaleString() }}</template>
            </ElTableColumn>
          </ElTable>
        </ElCard>
      </ElCol>

      <!-- 右：键列表 -->
      <ElCol :xs="24" :lg="16">
        <ElCard class="art-table-card" shadow="never">
          <div class="panel-toolbar">
            <span class="panel-title">
              {{
                selectedGroup
                  ? $t('pages.system.cache.keyListTitle', {
                      name: selectedGroup.name,
                      count: keys.length
                    })
                  : $t('pages.system.cache.keyListEmpty')
              }}
            </span>
            <ElButton
              data-gate-action="delete"
              v-perm="'sys:cache:manage'"
              type="danger"
              plain
              :disabled="!keys.length"
              @click="clearGroup"
              ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />
              {{ $t('pages.system.cache.clearGroupBtn') }}
            </ElButton>
          </div>
          <ElTable v-loading="keyLoading" :data="keys" max-height="calc(100vh - 220px)">
            <ElTableColumn type="index" :label="$t('table.column.index')" width="64" fixed="left" />
            <ElTableColumn
              :label="$t('pages.system.cache.colKey')"
              min-width="260"
              class-name="font-mono-code"
              show-overflow-tooltip
            >
              <template #default="{ row }">{{ row }}</template>
            </ElTableColumn>
            <ElTableColumn :label="$t('pages.system.cache.colOperation')" width="164" fixed="right">
              <template #default="{ row }">
                <ElButton
                  data-gate-action="query"
                  link
                  type="primary"
                  size="small"
                  @click="viewKey(row)"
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
                  @click="removeKey(row)"
                  ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                    $t('pages.system.cache.clearBtn')
                  }}</ElButton
                >
              </template>
            </ElTableColumn>
          </ElTable>
        </ElCard>
      </ElCol>
    </ElRow>

    <ElDialog
      v-if="viewVisible"
      v-model="viewVisible"
      :title="$t('pages.system.cache.detailTitle')"
      width="min(620px, 94vw)"
      align-center
      destroy-on-close
      @closed="viewVisible = false"
      :close-on-click-modal="false"
    >
      <ElDescriptions :column="1" border label-width="88px" class="cache-desc">
        <ElDescriptionsItem :label="$t('pages.system.cache.colKey')">
          <code class="cache-key">{{ detail.key }}</code>
        </ElDescriptionsItem>
        <ElDescriptionsItem :label="$t('pages.system.cache.detailType')">
          <ElTag type="info" size="small">{{ detail.type || '—' }}</ElTag>
        </ElDescriptionsItem>
        <ElDescriptionsItem :label="$t('pages.system.cache.detailTtl')">
          <span class="tabular-nums">{{ formatTtl(detail.ttl) }}</span>
        </ElDescriptionsItem>
        <ElDescriptionsItem :label="$t('pages.system.cache.detailValue')">
          <div class="cache-code-block">
            <pre class="art-code-pre cache-value" :class="{ 'has-copy': !!formattedDetailValue }">{{
              formattedDetailValue || '—'
            }}</pre>
            <ElButton
              v-if="formattedDetailValue"
              data-gate-action="query"
              link
              type="primary"
              size="small"
              class="cache-copy-btn"
              @click="copyCacheValue"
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
  import { computed, reactive, ref, onMounted, onDeactivated } from 'vue'
  import { useClipboard } from '@vueuse/core'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import { fetchCacheGroups, fetchCacheKeys, fetchCacheValue, fetchRemoveCache } from '@/api/cache'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'Cache' })

  const { t } = useI18n()
  const { copy } = useClipboard({ legacy: true })

  const groupTableRef = ref<any>(null)
  const groups = ref<any[]>([])
  const groupLoading = ref(false)
  const selectedGroup = ref<any>(null)
  const keys = ref<string[]>([])
  const keyLoading = ref(false)
  const viewVisible = ref(false)
  const detail = reactive<any>({ key: '', type: '', ttl: '', value: '' })

  const formatTtl = (ttl: unknown): string => {
    const n = Number(ttl)
    if (ttl === '' || ttl == null || Number.isNaN(n) || n === -2) return '—'
    if (n === -1) return '∞'
    return `${n} s`
  }

  const formattedDetailValue = computed(() => {
    const raw = detail.value
    if (raw == null || raw === '') return ''
    if (typeof raw !== 'string') {
      try {
        return JSON.stringify(raw, null, 2)
      } catch {
        return String(raw)
      }
    }
    try {
      return JSON.stringify(JSON.parse(raw), null, 2)
    } catch {
      return raw
    }
  })

  const copyCacheValue = async (): Promise<void> => {
    const text = formattedDetailValue.value
    if (!text) return
    try {
      await copy(text)
      ElMessage.success(t('common.copied'))
    } catch {
      ElMessage.warning(t('common.copyFailed'))
    }
  }

  const loadGroups = async () => {
    groupLoading.value = true
    try {
      groups.value = (await fetchCacheGroups()) || []
      if (groups.value.length) {
        const keep = selectedGroup.value
          ? groups.value.find((g) => g.name === selectedGroup.value.name)
          : null
        onGroupSelect(keep || groups.value[0])
      } else {
        selectedGroup.value = null
        keys.value = []
      }
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      groupLoading.value = false
    }
  }

  const onGroupSelect = (row: any) => {
    if (!row) return
    selectedGroup.value = row
    groupTableRef.value?.setCurrentRow(row)
    loadKeys()
  }

  const loadKeys = async () => {
    if (!selectedGroup.value) return
    keyLoading.value = true
    try {
      keys.value = (await fetchCacheKeys(selectedGroup.value.name)) || []
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      keyLoading.value = false
    }
  }

  const viewKey = async (key: string) => {
    try {
      const info = await fetchCacheValue(key)
      Object.assign(detail, info || {})
      viewVisible.value = true
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const removeKey = (key: string) => {
    ElMessageBox.confirm(
      t('pages.system.cache.clearKeyConfirm', { name: key }),
      t('pages.system.cache.clearTitle'),
      { type: 'warning' }
    )
      .then(async () => {
        await fetchRemoveCache([key])
        ElMessage.success(t('pages.system.cache.clearSuccess'))
        await loadGroups()
      })
      .catch(() => {})
  }

  const clearGroup = () => {
    ElMessageBox.confirm(
      t('pages.system.cache.clearGroupConfirm', {
        name: selectedGroup.value.name,
        count: keys.value.length
      }),
      t('pages.system.cache.clearGroupTitle'),
      {
        type: 'warning'
      }
    )
      .then(async () => {
        const all = [...keys.value]
        // 后端批量删除接口按 200 上限分片提交，避免单次大分组超限报错
        for (let i = 0; i < all.length; i += 200) {
          await fetchRemoveCache(all.slice(i, i + 200))
        }
        ElMessage.success(t('pages.system.cache.clearAllSuccess'))
        await loadGroups()
      })
      .catch(() => {})
  }

  onMounted(loadGroups)

  onDeactivated(() => {
    viewVisible.value = false
    ElMessageBox.close()
  })
</script>

<style lang="scss" scoped>
  .cache-page {
    overflow-y: auto;

    .cache-row {
      row-gap: 12px;
    }

    .panel-toolbar {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 12px;

      .panel-title {
        font-weight: 500;
      }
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
