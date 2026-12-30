<!-- 意见反馈：按内容查找，点附件看用户传的图，处理状态和删除会说明下一步 -->
<template>
  <div class="feedback-page art-full-height">
    <ElCard class="art-table-card">
      <div class="fb-body">
        <div class="fb-toolbar">
          <div class="fb-filters">
            <ElInput
              v-model="keyword"
              clearable
              class="fb-search"
              :placeholder="$t('pages.system.feedback.searchPlaceholder')"
              @keyup.enter="search"
              @clear="search"
            />
            <ElSelect
              v-model="status"
              clearable
              class="fb-status"
              :placeholder="$t('pages.system.feedback.colStatus')"
              @change="search"
            >
              <ElOption :value="0" :label="$t('pages.system.feedback.statusPending')" />
              <ElOption :value="1" :label="$t('pages.system.feedback.statusHandled')" />
            </ElSelect>
            <ElButton data-gate-action="query" type="primary" plain @click="search"
              ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
                $t('pages.system.feedback.search')
              }}</ElButton
            >
            <ElButton data-gate-action="query" @click="resetSearch">{{
              $t('pages.system.feedback.reset')
            }}</ElButton>
          </div>
          <div class="fb-actions">
            <ElButton
              data-gate-action="delete"
              v-perm="'sys:feedback:manage'"
              type="danger"
              :disabled="!selectedRows.length"
              plain
              @click="deleteSelected"
              ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                $t('pages.system.feedback.deleteSelected')
              }}</ElButton
            >
          </div>
        </div>

        <div class="fb-table-wrap">
          <ElTable
            v-loading="loading"
            :data="tableData"
            height="100%"
            :empty-text="emptyText"
            @selection-change="onSelectionChange"
          >
            <ElTableColumn type="selection" width="44" :fixed="narrow ? false : 'left'" />
            <ElTableColumn
              prop="content"
              :label="$t('pages.system.feedback.colContent')"
              min-width="180"
              :fixed="narrow ? false : 'left'"
              show-overflow-tooltip
            />
            <ElTableColumn
              prop="contact"
              :label="$t('pages.system.feedback.colContact')"
              width="124"
              show-overflow-tooltip
            />
            <ElTableColumn :label="$t('pages.system.feedback.colAttach')" width="112">
              <template #default="{ row }">
                <ElButton
                  data-gate-action="export"
                  v-if="row.attachId"
                  link
                  type="primary"
                  class="fb-attach"
                  :title="row.attachName"
                  :loading="openingId === row.id"
                  @click="openAttachment(row)"
                >
                  <span class="fb-attach-name">{{
                    row.attachName || $t('pages.system.feedback.downloadAttach')
                  }}</span>
                </ElButton>
                <span v-else class="fb-attach-none">—</span>
              </template>
            </ElTableColumn>
            <ElTableColumn :label="$t('pages.system.feedback.colStatus')" width="88">
              <template #default="{ row }">
                <ElTag :type="row.status === 1 ? 'success' : 'warning'">
                  {{
                    row.status === 1
                      ? $t('pages.system.feedback.statusHandled')
                      : $t('pages.system.feedback.statusPending')
                  }}
                </ElTag>
              </template>
            </ElTableColumn>
            <ElTableColumn
              :label="$t('pages.system.feedback.colCreateTime')"
              width="170"
              class-name="tabular-nums"
            >
              <template #default="{ row }">{{ formatTableTime(row.createTime) }}</template>
            </ElTableColumn>
            <ElTableColumn
              :label="$t('pages.system.feedback.colOperation')"
              width="200"
              :fixed="narrow ? false : 'right'"
            >
              <template #default="{ row }">
                <div class="fb-row-ops">
                  <ElButton
                    data-gate-action="edit"
                    v-perm="'sys:feedback:manage'"
                    link
                    type="primary"
                    @click="toggleStatus(row)"
                    ><ArtSvgIcon icon="ri:check-line" class="btn-icon" />{{
                      row.status === 1
                        ? $t('pages.system.feedback.markPending')
                        : $t('pages.system.feedback.markHandled')
                    }}</ElButton
                  >
                  <ArtButtonMore
                    :list="getFeedbackMoreItems()"
                    @click="(item) => handleFeedbackMore(item, row)"
                  />
                </div>
              </template>
            </ElTableColumn>
          </ElTable>
        </div>

        <div class="fb-pager">
          <ElPagination
            v-model:current-page="pageNum"
            v-model:page-size="pageSize"
            :page-sizes="[10, 20, 50, 100]"
            :total="total"
            :layout="narrow ? 'total, prev, pager, next' : 'total, sizes, prev, pager, next'"
            background
            @size-change="onSizeChange"
            @current-change="loadData"
          />
        </div>
      </div>
    </ElCard>
    <ElImageViewer
      v-if="viewerUrl"
      :url-list="[viewerUrl]"
      teleported
      hide-on-click-modal
      @close="closeViewer"
    />
  </div>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import { ElImageViewer, ElMessage, ElMessageBox } from 'element-plus'
  import ArtButtonMore, {
    type ButtonMoreItem
  } from '@/components/core/forms/art-button-more/index.vue'
  import { hasPerm } from '@/utils/permission'
  import { formatTableTime } from '@/utils/date'
  import {
    downloadFeedbackAttachment,
    fetchFeedbackAttachment,
    fetchFeedbackPage,
    fetchFeedbackStatus,
    fetchRemoveFeedback
  } from '@/api/feedback'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'Feedback' })

  const { t } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const narrow = computed(() => viewportWidth.value <= 768)
  const tableData = ref<any[]>([])
  const loading = ref(false)
  const keyword = ref('')
  const status = ref<number | undefined>()
  const filtering = ref(false)
  const selectedRows = ref<any[]>([])
  const pageNum = ref(1)
  const pageSize = ref(10)
  const total = ref(0)

  const emptyText = computed(() =>
    filtering.value ? t('pages.system.feedback.emptySearch') : t('pages.system.feedback.emptyList')
  )

  const loadData = async () => {
    loading.value = true
    try {
      const res = await fetchFeedbackPage({
        pageNum: pageNum.value,
        pageSize: pageSize.value,
        name: keyword.value.trim() || undefined,
        status: status.value === 0 || status.value === 1 ? status.value : undefined
      })
      tableData.value = res?.records || []
      total.value = res?.totalRow ?? 0
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      loading.value = false
    }
  }

  const onSizeChange = () => {
    pageNum.value = 1
    loadData()
  }

  const search = () => {
    filtering.value = !!keyword.value.trim() || status.value === 0 || status.value === 1
    pageNum.value = 1
    loadData()
  }

  const resetSearch = () => {
    keyword.value = ''
    status.value = undefined
    filtering.value = false
    pageNum.value = 1
    loadData()
  }

  const onSelectionChange = (rows: any[]) => {
    selectedRows.value = rows
  }

  // ===== 附件：私有文件，由后端按反馈输出。图片取到字节后在页面里放大看，其他类型保存到本地 =====
  const IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp']
  const openingId = ref<number | string>()
  const viewerUrl = ref('')

  const isImageName = (name?: string) =>
    IMAGE_EXTS.includes(
      String(name || '')
        .split('.')
        .pop()!
        .toLowerCase()
    )

  const closeViewer = () => {
    if (viewerUrl.value) URL.revokeObjectURL(viewerUrl.value)
    viewerUrl.value = ''
  }

  const openAttachment = async (row: any) => {
    if (openingId.value !== undefined) return
    openingId.value = row.id
    try {
      if (!isImageName(row.attachName)) {
        await downloadFeedbackAttachment(row.id, row.attachName)
        return
      }
      const blob = await fetchFeedbackAttachment(row.id)
      // 出错时后端回的不是图片字节，这种内容不拿来显示
      if (!(blob instanceof Blob) || !blob.type.startsWith('image/'))
        throw new Error('not an image')
      closeViewer()
      viewerUrl.value = URL.createObjectURL(blob)
    } catch {
      ElMessage.error(t('pages.system.feedback.attachOpenFailed'))
    } finally {
      openingId.value = undefined
    }
  }

  onBeforeUnmount(closeViewer)

  const toggleStatus = async (row: any) => {
    try {
      await fetchFeedbackStatus(row.id)
      await loadData()
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const deleteRow = async (row: any) => {
    try {
      await ElMessageBox.confirm(
        t('pages.system.feedback.removeConfirm', { content: row.content }),
        t('pages.system.feedback.removeTitle'),
        { type: 'warning' }
      )
    } catch {
      return
    }
    try {
      await fetchRemoveFeedback([row.id])
      await loadData()
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const deleteSelected = async () => {
    if (!selectedRows.value.length) {
      ElMessage.warning(t('pages.system.feedback.deleteEmpty'))
      return
    }
    try {
      await ElMessageBox.confirm(
        t('pages.system.feedback.deleteBatchConfirm', { count: selectedRows.value.length }),
        t('pages.system.feedback.removeTitle'),
        { type: 'warning' }
      )
    } catch {
      return
    }
    try {
      await fetchRemoveFeedback(selectedRows.value.map((row) => row.id))
      await loadData()
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const getFeedbackMoreItems = (): ButtonMoreItem[] => {
    if (!hasPerm('sys:feedback:manage')) return []
    return [
      {
        key: 'delete',
        label: t('common.delete'),
        icon: 'ri:delete-bin-line',
        color: 'var(--el-color-danger)'
      }
    ]
  }

  const handleFeedbackMore = (item: ButtonMoreItem, row: any) => {
    if (item.key === 'delete') void deleteRow(row)
  }

  onMounted(loadData)
</script>

<style lang="scss" scoped>
  .fb-body {
    display: flex;
    flex-direction: column;
    height: 100%;
  }

  .fb-table-wrap {
    flex: 1;
    min-height: 0;
  }

  .fb-toolbar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 12px;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 12px;

    :deep(.el-button + .el-button) {
      margin-left: 0;
    }
  }

  .fb-filters,
  .fb-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .fb-search {
    width: 220px;
  }

  .fb-status {
    width: 140px;
  }

  .fb-attach {
    max-width: 100%;
  }

  .fb-attach-name {
    display: inline-block;
    max-width: 88px;
    overflow: hidden;
    text-overflow: ellipsis;
    vertical-align: bottom;
    white-space: nowrap;
  }

  .fb-row-ops {
    display: inline-flex;
    flex-wrap: nowrap;
    gap: 6px;
    align-items: center;
    white-space: nowrap;

    :deep(.el-button + .el-button) {
      margin-left: 0;
    }
  }

  .fb-attach-none {
    color: var(--el-text-color-secondary);
  }

  .fb-pager {
    display: flex;
    justify-content: flex-end;
    margin-top: 12px;
  }
</style>
