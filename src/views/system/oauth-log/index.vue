<!-- 开放接口调用日志（对接 /system/oauth-log） -->
<template>
  <div class="oauth-log-page art-full-height">
    <ElCard class="art-table-card">
      <!-- 卡片体为定高裁剪（全局 overflow:hidden），内容须自备内部滚动，防矮视口裁切 -->
      <div class="oauth-log-scroll">
        <div class="oauth-log-toolbar">
          <ElSelect
            v-model="statusFilter"
            :placeholder="$t('pages.system.oauthLog.allStatus')"
            clearable
            style="width: 140px"
            @change="onFilterChange"
          >
            <ElOption :label="$t('pages.system.oauthLog.pass')" :value="1" />
            <ElOption :label="$t('pages.system.oauthLog.deny')" :value="0" />
          </ElSelect>
          <ElButton data-gate-action="query" type="primary" @click="loadData"
            ><ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{
              $t('pages.system.oauthLog.refresh')
            }}</ElButton
          >
        </div>

        <div class="oauth-log-table-wrap">
          <ElTable :data="tableData" height="100%" v-loading="loading">
            <ElTableColumn
              type="index"
              :label="$t('table.column.index')"
              width="64"
              :fixed="narrow ? false : 'left'"
            />
            <ElTableColumn
              prop="clientId"
              label="ClientId"
              min-width="150"
              :fixed="narrow ? false : 'left'"
              class-name="font-mono-code"
              show-overflow-tooltip
            />
            <ElTableColumn
              prop="apiPath"
              :label="$t('pages.system.oauthLog.api')"
              min-width="180"
              class-name="font-mono-code"
              show-overflow-tooltip
            />
            <ElTableColumn
              prop="scope"
              :label="$t('pages.system.oauthLog.scopeRequired')"
              min-width="120"
              class-name="font-mono-code"
              show-overflow-tooltip
            />
            <ElTableColumn :label="$t('pages.system.oauthLog.result')" width="92">
              <template #default="{ row }">
                <ElTag :type="row.status === 1 ? 'success' : 'danger'">
                  {{
                    row.status === 1
                      ? $t('pages.system.oauthLog.pass')
                      : $t('pages.system.oauthLog.deny')
                  }}
                </ElTag>
              </template>
            </ElTableColumn>
            <ElTableColumn
              prop="msg"
              :label="$t('pages.system.oauthLog.description')"
              min-width="130"
              show-overflow-tooltip
            />
            <ElTableColumn
              prop="ip"
              label="IP"
              width="140"
              class-name="font-mono-code"
              show-overflow-tooltip
            />
            <ElTableColumn
              prop="createTime"
              :label="$t('pages.system.oauthLog.time')"
              width="176"
              class-name="tabular-nums"
            >
              <template #default="{ row }">{{ formatTableTime(row.createTime) }}</template>
            </ElTableColumn>
          </ElTable>
        </div>

        <div v-if="total > 0" class="oauth-log-pager">
          <ElPagination
            background
            :layout="narrow ? 'total, prev, pager, next' : 'total, sizes, prev, pager, next'"
            :total="total"
            v-model:page-size="pageSize"
            :page-sizes="[10, 20, 50, 100]"
            :current-page="pageNum"
            @size-change="onSizeChange"
            @current-change="onPage"
          />
        </div>
      </div>
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import { computed, ref, onMounted } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import { fetchOauthLogPage } from '@/api/oauth'
  import { formatTableTime } from '@/utils/date'

  defineOptions({ name: 'OauthLog' })

  const { width: viewportWidth } = useWindowSize()
  const narrow = computed(() => viewportWidth.value <= 768)

  const tableData = ref<any[]>([])
  const loading = ref(false)
  const total = ref(0)
  const pageNum = ref(1)
  const pageSize = ref(10)
  const statusFilter = ref<number | undefined>(undefined)

  const loadData = async (): Promise<void> => {
    loading.value = true
    try {
      const params: Record<string, any> = { pageNum: pageNum.value, pageSize: pageSize.value }
      if (statusFilter.value !== undefined && statusFilter.value !== null) {
        params.status = statusFilter.value
      }
      const resp = await fetchOauthLogPage(params)
      tableData.value = resp?.records ?? []
      total.value = resp?.totalRow ?? 0
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      loading.value = false
    }
  }

  const onFilterChange = (): void => {
    pageNum.value = 1
    loadData()
  }

  const onSizeChange = (): void => {
    pageNum.value = 1
    loadData()
  }

  const onPage = (p: number): void => {
    pageNum.value = p
    loadData()
  }

  onMounted(loadData)

  let seenOauthLog = false
  onActivated(() => {
    if (!seenOauthLog) {
      seenOauthLog = true
      return
    }
    loadData()
  })
</script>

<style scoped>
  /* 卡片体为定高裁剪（全局 overflow:hidden），纵向 flex + 表格壳 flex:1 占满剩余空间 */
  .oauth-log-scroll {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
  }

  .oauth-log-toolbar {
    display: flex;
    flex-shrink: 0;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 12px;
  }

  .oauth-log-toolbar :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .oauth-log-table-wrap {
    flex: 1;
    min-height: 0;
  }

  .oauth-log-pager {
    display: flex;
    flex-shrink: 0;
    justify-content: flex-end;
    margin-top: 12px;
  }
</style>
