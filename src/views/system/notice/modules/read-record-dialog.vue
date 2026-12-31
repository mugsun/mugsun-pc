<!-- 通知阅读记录弹窗：谁读了 / 阅读次数 / 首末阅读时间 -->
<template>
  <ElDialog
    v-model="dialogVisible"
    :title="$t('pages.system.notice.readRecord')"
    width="min(740px, 94vw)"
    align-center
    @open="onOpen"
    :close-on-click-modal="false"
  >
    <div class="read-summary">
      <ElTag type="primary" effect="light"
        >{{ $t('pages.system.notice.readUvTag') }}{{ notice?.viewUv ?? 0 }}</ElTag
      >
      <ElTag type="info" effect="light"
        >{{ $t('pages.system.notice.readPvTag') }}{{ notice?.viewPv ?? 0 }}</ElTag
      >
    </div>
    <ElTable :data="records" v-loading="loading" height="360" style="margin-top: 12px">
      <template v-if="loading" #empty><span aria-hidden="true"></span></template>
      <ElTableColumn type="index" :label="$t('pages.system.notice.colIndex')" width="64" />
      <ElTableColumn
        prop="nickname"
        :label="$t('pages.system.notice.colReader')"
        min-width="110"
        show-overflow-tooltip
      />
      <ElTableColumn
        prop="deptName"
        :label="$t('pages.system.notice.colDept')"
        min-width="110"
        show-overflow-tooltip
      />
      <ElTableColumn
        prop="readCount"
        :label="$t('pages.system.notice.colReadCount')"
        width="88"
        align="center"
        class-name="tabular-nums"
      />
      <ElTableColumn
        :label="$t('pages.system.notice.colFirstTime')"
        width="176"
        class-name="tabular-nums"
      >
        <template #default="{ row }">{{ formatTableTime(row.firstTime) }}</template>
      </ElTableColumn>
      <ElTableColumn
        :label="$t('pages.system.notice.colLastTime')"
        width="176"
        class-name="tabular-nums"
      >
        <template #default="{ row }">{{ formatTableTime(row.lastTime) }}</template>
      </ElTableColumn>
    </ElTable>
    <div class="read-pager">
      <ElPagination
        v-model:current-page="pageNum"
        :page-size="pageSize"
        :total="total"
        layout="total, prev, pager, next"
        background
        @current-change="loadRecords"
      />
    </div>
  </ElDialog>
</template>

<script setup lang="ts">
  import { fetchNoticeReadPage, type fetchNoticePage } from '@/api/system-manage'
  import { formatTableTime } from '@/utils/date'

  type Notice = Awaited<ReturnType<typeof fetchNoticePage>>['records'][number]
  type ReadRecord = Awaited<ReturnType<typeof fetchNoticeReadPage>>['records'][number]

  interface Props {
    visible: boolean
    notice?: Partial<Pick<Notice, 'id' | 'viewUv' | 'viewPv'>>
  }
  const props = defineProps<Props>()
  const emit = defineEmits<{ (e: 'update:visible', value: boolean): void }>()

  const dialogVisible = computed({
    get: () => props.visible,
    set: (v) => emit('update:visible', v)
  })

  const records = ref<ReadRecord[]>([])
  const loading = ref(false)
  const pageNum = ref(1)
  const pageSize = ref(10)
  const total = ref(0)
  let requestSeq = 0

  const loadRecords = async () => {
    const noticeId = props.notice?.id
    if (!props.visible || noticeId == null) {
      requestSeq++
      loading.value = false
      return
    }
    const page = pageNum.value
    const seq = ++requestSeq
    loading.value = true
    try {
      const resp = await fetchNoticeReadPage({
        noticeId,
        pageNum: page,
        pageSize: pageSize.value
      })
      if (seq === requestSeq && props.visible && props.notice?.id === noticeId) {
        records.value = resp?.records ?? []
        total.value = resp?.totalRow ?? 0
      }
    } catch {
      if (seq === requestSeq && props.visible && props.notice?.id === noticeId) {
        records.value = []
        total.value = 0
      }
    } finally {
      if (seq === requestSeq && props.visible && props.notice?.id === noticeId) {
        loading.value = false
      }
    }
  }

  const onOpen = () => {
    pageNum.value = 1
    records.value = []
    total.value = 0
    loadRecords()
  }

  watch(
    [() => props.visible, () => props.notice?.id],
    ([visible, noticeId], previous) => {
      if (visible && previous?.[0] && noticeId !== previous[1]) {
        pageNum.value = 1
        records.value = []
        total.value = 0
        void loadRecords()
        return
      }
      if (!visible) {
        requestSeq++
        loading.value = false
        records.value = []
        total.value = 0
      }
    },
    { flush: 'sync' }
  )

  onBeforeUnmount(() => {
    requestSeq++
  })
</script>

<style lang="scss" scoped>
  .read-summary {
    display: flex;
    gap: 12px;
  }

  .read-pager {
    display: flex;
    justify-content: flex-end;
    margin-top: 12px;
  }
</style>
