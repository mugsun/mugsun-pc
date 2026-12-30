<!-- 我的消息：站内信收件箱，查看详情自动标已读 -->
<template>
  <div class="my-message-page art-full-height">
    <ElCard class="art-table-card" shadow="never">
      <div class="toolbar">
        <div class="toolbar-filters">
          <ElInput
            v-model="keyword"
            clearable
            :placeholder="$t('pages.system.message.searchPlaceholder')"
            style="width: 240px"
            @keyup.enter="search"
            @clear="search"
          />
          <ElSelect
            v-model="readFilter"
            clearable
            :placeholder="$t('pages.system.message.statusPlaceholder')"
            style="width: 140px"
            @change="search"
          >
            <ElOption :label="$t('pages.system.message.statusUnread')" :value="0" />
            <ElOption :label="$t('pages.system.message.statusRead')" :value="1" />
          </ElSelect>
          <ElButton data-gate-action="query" type="primary" plain @click="search"
            ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
              $t('pages.system.message.search')
            }}</ElButton
          >
          <ElButton data-gate-action="query" @click="reset">{{
            $t('pages.system.message.reset')
          }}</ElButton>
        </div>
        <div class="toolbar-actions">
          <ElTooltip
            :content="$t('pages.system.message.noUnreadTip')"
            :disabled="!noUnread"
            placement="top"
          >
            <span class="toolbar-btn-wrap">
              <ElButton
                data-gate-action="edit"
                :loading="readingAll"
                :disabled="readingAll || noUnread"
                @click="readAll"
                ><ArtSvgIcon icon="ri:check-line" class="btn-icon" />{{
                  $t('pages.system.message.readAllBtn')
                }}</ElButton
              >
            </span>
          </ElTooltip>
          <ElButton
            data-gate-action="delete"
            type="danger"
            :disabled="!selected.length"
            plain
            @click="removeSelected"
            ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
              $t('pages.system.message.deleteSelected')
            }}</ElButton
          >
        </div>
      </div>

      <div class="msg-table-wrap">
        <ElTable
          v-loading="loading"
          :data="rows"
          height="100%"
          @selection-change="(list: any[]) => (selected = list)"
        >
          <ElTableColumn type="selection" width="48" :fixed="narrow ? false : 'left'" />
          <ElTableColumn
            prop="title"
            :label="$t('pages.system.message.colTitle')"
            min-width="220"
            :fixed="narrow ? false : 'left'"
            show-overflow-tooltip
          />
          <ElTableColumn :label="$t('pages.system.message.colType')" width="96">
            <template #default="{ row }">{{ typeLabel(row.msgType) }}</template>
          </ElTableColumn>
          <ElTableColumn :label="$t('pages.system.message.colStatus')" width="92">
            <template #default="{ row }">
              <ElTag :type="row.isRead === 1 ? 'info' : 'danger'">
                {{
                  row.isRead === 1
                    ? $t('pages.system.message.statusRead')
                    : $t('pages.system.message.statusUnread')
                }}
              </ElTag>
            </template>
          </ElTableColumn>
          <ElTableColumn
            :label="$t('pages.system.message.colSendTime')"
            width="176"
            class-name="tabular-nums"
          >
            <template #default="{ row }">{{ formatTimeOrDash(row.sendTime) }}</template>
          </ElTableColumn>
          <ElTableColumn
            :label="$t('pages.system.message.colOperation')"
            width="164"
            :fixed="narrow ? false : 'right'"
          >
            <template #default="{ row }">
              <ElButton data-gate-action="query" link type="primary" @click="view(row)"
                ><ArtSvgIcon icon="ri:eye-line" class="btn-icon" />{{
                  $t('pages.system.message.viewBtn')
                }}</ElButton
              >
              <ElButton data-gate-action="delete" link type="danger" @click="removeOne(row)"
                ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                  $t('pages.system.message.deleteBtn')
                }}</ElButton
              >
            </template>
          </ElTableColumn>
          <template #empty>
            <span>{{
              keyword || readFilter === 0 || readFilter === 1
                ? $t('pages.system.message.emptySearch')
                : $t('pages.system.message.emptyList')
            }}</span>
          </template>
        </ElTable>
      </div>

      <div v-if="total > 0" class="pager">
        <ElPagination
          v-model:current-page="pageNum"
          v-model:page-size="pageSize"
          background
          :page-sizes="[10, 20, 50, 100]"
          :total="total"
          :layout="narrow ? 'total, prev, pager, next' : 'total, sizes, prev, pager, next'"
          @current-change="load"
          @size-change="search"
        />
      </div>
    </ElCard>

    <ElDialog
      v-model="viewVisible"
      :title="current.title"
      width="min(560px, 94vw)"
      align-center
      :close-on-click-modal="false"
    >
      <div class="msg-meta">{{ formatTimeOrDash(current.sendTime) }}</div>
      <div class="msg-content" v-safe-html="current.content"></div>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import { computed, onActivated, onMounted, reactive, ref } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import { useMessageStore } from '@/store/modules/message'
  import {
    fetchMyMessagePage,
    fetchReadAllMessage,
    fetchReadMessage,
    fetchRemoveMyMessage
  } from '@/api/message'
  import { formatTableTime } from '@/utils/date'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'Message' })

  const { t } = useI18n()
  const { width: winWidth } = useWindowSize()
  const narrow = computed(() => winWidth.value <= 768)
  const messageStore = useMessageStore()
  const viewVisible = ref(false)
  const current = reactive<any>({ title: '', content: '', sendTime: '' })
  const keyword = ref('')
  const readFilter = ref<number | undefined>(undefined)
  const rows = ref<any[]>([])
  const selected = ref<any[]>([])
  const loading = ref(true)
  const readingAll = ref(false)
  const pageNum = ref(1)
  const pageSize = ref(10)
  const total = ref(0)

  const noUnread = computed(
    () => messageStore.unreadCount <= 0 && !rows.value.some((r) => r.isRead === 0)
  )

  const formatTimeOrDash = (v?: string | number | null): string => {
    const formatted = formatTableTime(v)
    return formatted === '-' ? '—' : formatted
  }

  const typeLabel = (type: string) => {
    if (type === 'system') return t('pages.system.message.typeSystem')
    if (type === 'notice') return t('pages.system.message.typeNotice')
    if (type === 'todo') return t('pages.system.message.typeTodo')
    return type
  }

  const load = async () => {
    loading.value = true
    try {
      const resp: any = await fetchMyMessagePage({
        pageNum: pageNum.value,
        pageSize: pageSize.value,
        name: keyword.value.trim() || undefined,
        isRead: readFilter.value
      })
      rows.value = resp?.records ?? []
      total.value = resp?.totalRow ?? 0
    } finally {
      loading.value = false
    }
  }

  const search = () => {
    pageNum.value = 1
    load()
  }

  const reset = () => {
    keyword.value = ''
    readFilter.value = undefined
    search()
  }

  const view = async (row: any) => {
    Object.assign(current, { title: row.title, content: row.content, sendTime: row.sendTime })
    viewVisible.value = true
    if (row.isRead === 0) {
      try {
        await fetchReadMessage(row.messageId)
        row.isRead = 1
        messageStore.refreshUnread()
      } catch {
        /* 失败提示由请求层展示 */
      }
    }
  }

  const readAll = async () => {
    if (readingAll.value || noUnread.value) return
    readingAll.value = true
    try {
      await fetchReadAllMessage()
      messageStore.refreshUnread()
      await load()
    } catch {
      /* 失败提示由请求层展示 */
    } finally {
      readingAll.value = false
    }
  }

  const removeRows = async (list: any[]) => {
    try {
      await fetchRemoveMyMessage(list.map((row) => row.id))
      messageStore.refreshUnread()
      load()
    } catch {
      /* 失败提示由请求层展示 */
    }
  }

  const removeOne = (row: any) => {
    ElMessageBox.confirm(
      t('pages.system.message.deleteConfirm', { title: row.title || '' }),
      t('pages.system.message.deleteBtn'),
      { type: 'warning' }
    )
      .then(() => removeRows([row]))
      .catch(() => {})
  }

  const removeSelected = () => {
    if (!selected.value.length) {
      ElMessage.warning(t('pages.system.message.deleteEmpty'))
      return
    }
    ElMessageBox.confirm(
      t('pages.system.message.deleteBatchConfirm', { count: selected.value.length }),
      t('pages.system.message.deleteSelected'),
      { type: 'warning' }
    )
      .then(() => removeRows(selected.value))
      .catch(() => {})
  }

  let seenMessage = false
  onActivated(() => {
    if (!seenMessage) {
      seenMessage = true
      return
    }
    load()
  })

  onMounted(load)
</script>

<style lang="scss" scoped>
  .art-table-card :deep(.el-card__body) {
    display: flex;
    flex-direction: column;
  }

  .toolbar {
    display: flex;
    flex-shrink: 0;
    flex-wrap: wrap;
    gap: 8px 12px;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 12px;
  }

  .msg-table-wrap {
    flex: 1;
    min-height: 0;
  }

  .toolbar-filters,
  .toolbar-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .toolbar-btn-wrap {
    display: inline-flex;
  }

  .toolbar :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .pager {
    display: flex;
    flex-shrink: 0;
    justify-content: flex-end;
    margin-top: 12px;
  }

  .msg-meta {
    margin-bottom: 12px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .msg-content {
    max-height: 50vh;
    overflow-y: auto;
    line-height: 1.7;
  }
</style>
