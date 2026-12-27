<!-- 我的通知：按可见范围拉取通知，点开查看详情自动标已读（首读计 UV） -->
<template>
  <div class="my-notice-page art-full-height">
    <ElCard class="art-table-card" shadow="never">
      <ArtTableHeader v-model:columns="columnChecks" :loading="loading" @refresh="refreshData">
        <template #left>
          <ElSegmented v-model="category" :options="CATEGORY_FILTERS" @change="onCategoryChange" />
        </template>
      </ArtTableHeader>

      <ArtTable
        :loading="loading"
        :data="data as any[]"
        :columns="columns"
        :pagination="pagination"
        row-class-name="cursor-pointer"
        @row-click="view"
        @pagination:size-change="handleSizeChange"
        @pagination:current-change="handleCurrentChange"
      />
    </ElCard>

    <ElDialog
      v-model="viewVisible"
      :title="current.title"
      width="min(640px, 94vw)"
      align-center
      :close-on-click-modal="false"
    >
      <div class="notice-meta">
        <ArtDictTag :code="DICT_CODE.NOTICE_CATEGORY" :value="current.category" />
        <span>{{ formatTimeOrDash(current.releaseTime) }}</span>
      </div>
      <div class="notice-content" v-safe-html="current.content"></div>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import { computed, h, reactive, ref } from 'vue'
  import { ElButton, ElTag } from 'element-plus'
  import ArtDictTag from '@/components/core/base/art-dict-tag/index.vue'
  import { useTable } from '@/hooks/core/useTable'
  import { fetchMyNoticePage, fetchReadNotice } from '@/api/system-manage'
  import { DICT_CODE } from '@/utils/constants'
  import { formatTableTime } from '@/utils/date'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'MyNotice' })

  const { t } = useI18n()

  const formatTimeOrDash = (v?: string | number | null): string => {
    const formatted = formatTableTime(v)
    return formatted === '-' ? '—' : formatted
  }

  const CATEGORY_FILTERS = computed(() => [
    { label: t('pages.system.myNotice.filterAll'), value: '' },
    { label: t('pages.system.myNotice.filterNotice'), value: 'notice' },
    { label: t('pages.system.myNotice.filterAnnouncement'), value: 'announcement' },
    { label: t('pages.system.myNotice.filterWarning'), value: 'warning' }
  ])
  const category = ref('')
  const viewVisible = ref(false)
  const current = reactive<any>({ title: '', content: '', category: '', releaseTime: '' })

  const {
    columns,
    columnChecks,
    data,
    loading,
    pagination,
    searchParams,
    handleSizeChange,
    handleCurrentChange,
    refreshData
  } = useTable({
    core: {
      apiFn: fetchMyNoticePage,
      apiParams: { pageNum: 1, pageSize: 10, category: '' },
      paginationKey: { current: 'pageNum', size: 'pageSize' },
      columnsFactory: () => [
        {
          prop: 'title',
          label: t('pages.system.myNotice.colTitle'),
          minWidth: 200,
          fixed: 'left',
          showOverflowTooltip: false,
          formatter: (row: any) =>
            h('div', { style: 'display:flex;align-items:center;gap:6px' }, [
              row.isTop === 1
                ? h(ElTag, { type: 'danger', size: 'small' }, () =>
                    t('pages.system.myNotice.topTag')
                  )
                : null,
              h('span', { style: 'min-width:0;overflow:hidden;text-overflow:ellipsis' }, row.title)
            ])
        },
        {
          prop: 'category',
          label: t('pages.system.myNotice.colCategory'),
          width: 96,
          showOverflowTooltip: false,
          // 字典运行时驱动：与通知公告管理页一致走 ArtDictTag，不再手写 CATEGORY_MAP
          formatter: (row: any) =>
            h(ArtDictTag, { code: DICT_CODE.NOTICE_CATEGORY, value: row.category })
        },
        {
          prop: 'readFlag',
          label: t('pages.system.myNotice.colStatus'),
          width: 96,
          showOverflowTooltip: false,
          formatter: (row: any) =>
            h(ElTag, { type: row.readFlag ? 'info' : 'danger', size: 'small' }, () =>
              row.readFlag
                ? t('pages.system.myNotice.statusRead')
                : t('pages.system.myNotice.statusUnread')
            )
        },
        {
          prop: 'releaseTime',
          label: t('pages.system.myNotice.colReleaseTime'),
          width: 176,
          className: 'tabular-nums',
          formatter: (row: any) => formatTimeOrDash(row.releaseTime)
        },
        {
          prop: 'operation',
          label: t('pages.system.myNotice.colOperation'),
          width: 100,
          fixed: 'right',
          formatter: (row: any) =>
            h(
              ElButton,
              {
                'data-gate-action': 'query',
                link: true,
                type: 'primary',
                size: 'small',
                onClick: (e: MouseEvent) => {
                  e.stopPropagation()
                  view(row)
                }
              },
              () => [
                h(ArtSvgIcon, { icon: 'ri:eye-line', class: 'btn-icon' }),
                t('pages.system.myNotice.viewBtn')
              ]
            )
        }
      ]
    },
    transform: {
      responseAdapter: (resp: any) => ({
        records: resp?.records ?? [],
        total: resp?.totalRow ?? 0,
        current: resp?.pageNumber ?? 1,
        size: resp?.pageSize ?? 10
      })
    }
  })

  // 分类过滤：写入搜索参数并重置回第 1 页
  const onCategoryChange = (val: string | number) => {
    ;(searchParams as Record<string, unknown>).category = val
    ;(searchParams as Record<string, unknown>).pageNum = 1
    refreshData()
  }

  // 查看详情：未读则标已读（按 id 去重防双击/冒泡重复提交）
  const readingIds = new Set<string>()
  const view = async (row: any) => {
    Object.assign(current, {
      title: row.title,
      content: row.content,
      category: row.category,
      releaseTime: row.releaseTime
    })
    viewVisible.value = true
    const key = String(row.id ?? '')
    if (!row.readFlag && key && !readingIds.has(key)) {
      readingIds.add(key)
      try {
        await fetchReadNotice(row.id)
        row.readFlag = true
      } catch {
        /* 失败提示由请求层展示 */
      } finally {
        readingIds.delete(key)
      }
    }
  }
</script>

<style lang="scss" scoped>
  .notice-meta {
    display: flex;
    gap: 10px;
    align-items: center;
    margin-bottom: 14px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .notice-content {
    // 富文本公告可能很长：限高 + 内部滚动，防矮视口下弹窗整体挤出视口
    max-height: 60vh;
    overflow-y: auto;
    line-height: 1.7;
  }
</style>
