<template>
  <div class="art-full-height">
    <ElCard class="art-table-card" shadow="never">
      <div class="art-page-toolbar">
        <div class="art-page-toolbar__left">
          <ElInput
            v-model="keyword"
            clearable
            :placeholder="$t('aiConversation.searchPlaceholder')"
            style="width: 220px"
            @keyup.enter="onSearch"
            @clear="onSearch"
          />
          <ElButton data-gate-action="query" @click="onSearch"
            ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
              $t('aiConversation.search')
            }}</ElButton
          >
          <ElButton data-gate-action="query" @click="onReset"
            ><ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{
              $t('common.reset')
            }}</ElButton
          >
        </div>
        <div class="art-page-toolbar__right">
          <ElButton data-gate-action="export" @click="doExport"
            ><ArtSvgIcon icon="ri:download-line" class="btn-icon" />{{
              $t('aiConversation.export')
            }}</ElButton
          >
        </div>
      </div>
      <ArtTable
        :loading="loading"
        :data="records"
        :columns="columns"
        :pagination="pager"
        @pagination:size-change="
          (s: number) => {
            pageSize = s
            reload()
          }
        "
        @pagination:current-change="
          (p: number) => {
            pageNum = p
            reload()
          }
        "
      />
    </ElCard>
    <ElDrawer
      v-model="detailVisible"
      :title="$t('aiConversation.detailTitle')"
      size="min(480px, 100vw)"
    >
      <div v-for="(m, i) in detailMsgs" :key="i" class="msg" :class="m.role">
        <strong>{{ m.role }}</strong>
        <pre class="art-code-pre">{{ m.content }}</pre>
      </div>
    </ElDrawer>
  </div>
</template>
<script setup lang="ts">
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import { useI18n } from 'vue-i18n'
  import type { ColumnOption } from '@/types/component'
  import { computed, h, onMounted, ref } from 'vue'
  import { ElButton, ElTag } from 'element-plus'
  import {
    fetchAiConversationDetail,
    fetchAiConversationPage,
    fetchExportAiConversation
  } from '../../api'
  defineOptions({ name: 'AiConversation' })
  const { t } = useI18n()
  const keyword = ref('')
  const loading = ref(false)
  const records = ref<any[]>([])
  const pageNum = ref(1)
  const pageSize = ref(20)
  const total = ref(0)
  const detailVisible = ref(false)
  const detailMsgs = ref<any[]>([])
  const pager = computed(() => ({
    current: pageNum.value,
    size: pageSize.value,
    total: total.value
  }))
  const columns = computed<ColumnOption[]>(() => [
    { type: 'index', width: 64, fixed: 'left', label: t('table.column.index') },
    {
      prop: 'title',
      label: t('aiConversation.colTitle'),
      minWidth: 160,
      fixed: 'left',
      showOverflowTooltip: true
    },
    {
      prop: 'source',
      label: t('aiConversation.colSource'),
      width: 112,
      showOverflowTooltip: false,
      formatter: (row: any) =>
        row.source
          ? h(ElTag, { size: 'small', type: 'info', effect: 'light' }, () => row.source)
          : '-'
    },
    { prop: 'userName', label: t('aiConversation.colUser'), width: 120 },
    { prop: 'modelName', label: t('aiConversation.colModel'), minWidth: 140 },
    {
      prop: 'totalTokens',
      label: 'Tokens',
      width: 100,
      align: 'right',
      headerAlign: 'right',
      className: 'tabular-nums'
    },
    {
      prop: 'lastTime',
      label: t('aiConversation.colTime'),
      width: 176,
      className: 'tabular-nums'
    },
    {
      prop: 'operation',
      label: t('aiConversation.colActions'),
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
            onClick: () => openDetail(row)
          },
          () => [
            h(ArtSvgIcon, { icon: 'ri:eye-line', class: 'btn-icon' }),
            t('aiConversation.detail')
          ]
        )
    }
  ])
  function onSearch() {
    pageNum.value = 1
    void reload()
  }
  function onReset() {
    keyword.value = ''
    pageNum.value = 1
    void reload()
  }
  async function reload() {
    loading.value = true
    try {
      const res = await fetchAiConversationPage({
        pageNum: pageNum.value,
        pageSize: pageSize.value,
        keyword: keyword.value || undefined
      })
      records.value = res?.records ?? []
      total.value = res?.totalRow ?? res?.total ?? 0
    } finally {
      loading.value = false
    }
  }
  async function openDetail(row: any) {
    try {
      const d = await fetchAiConversationDetail(row.id)
      detailMsgs.value = Array.isArray(d) ? d : d?.messages || d?.records || []
      detailVisible.value = true
    } catch {
      /* 失败提示由请求层展示 */
    }
  }
  async function doExport() {
    try {
      await fetchExportAiConversation({ keyword: keyword.value || undefined })
    } catch {
      /* 失败提示由请求层展示 */
    }
  }
  onMounted(reload)
</script>
<style scoped>
  .msg {
    padding: 8px;
    margin-bottom: 12px;
    background: var(--el-fill-color-light);
    border-radius: 6px;
  }

  .msg .art-code-pre {
    margin-top: 6px;
  }
</style>
