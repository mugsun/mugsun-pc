<!-- 全局在线帮助抽屉：由顶栏帮助图标通过 mittBus('openHelp') 触发，按当前路由展示关联帮助文档 -->
<template>
  <div class="help-drawer">
    <ElDrawer
      v-model="visible"
      :title="$t('components.helpDrawer.title')"
      size="min(420px, 92vw)"
      class="art-help-drawer"
      :append-to-body="true"
    >
      <!-- 详情视图 -->
      <div v-if="current" class="help-detail">
        <ElButton link type="primary" class="help-back" @click="current = null">
          <ArtSvgIcon icon="ri:arrow-left-line" />
          <span>{{ $t('components.helpDrawer.backToList') }}</span>
        </ElButton>
        <div class="help-detail-header">
          <h3 class="help-detail-title">{{ current.title }}</h3>
          <div class="help-detail-meta">
            {{ $t('components.helpDrawer.viewsLabel') }} {{ current.viewCount ?? 0 }}
          </div>
        </div>
        <div class="help-detail-content" v-safe-html="current?.content"></div>
      </div>

      <!-- 列表视图 -->
      <div v-else v-loading="loading" class="help-list">
        <ElInput
          v-model.trim="keyword"
          clearable
          :placeholder="$t('common.search')"
          class="help-search"
        >
          <template #prefix>
            <ArtSvgIcon icon="ri:search-line" class="help-search-icon" />
          </template>
        </ElInput>
        <ArtEmptyState
          scene="empty-search"
          v-if="!filteredDocs.length && !loading"
          :description="$t('components.helpDrawer.emptyText')"
        />
        <ul v-else class="help-items">
          <li v-for="doc in filteredDocs" :key="doc.id" class="help-item" @click="openDoc(doc)">
            <span class="help-item-title">{{ doc.title }}</span>
            <span class="help-item-views"
              >{{ doc.viewCount ?? 0 }} {{ $t('components.helpDrawer.viewTimes') }}</span
            >
          </li>
        </ul>
      </div>
    </ElDrawer>
  </div>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
  import { useRoute } from 'vue-router'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { fetchHelpPageDocs, fetchViewHelpDoc } from '@/api/help-doc'
  import { mittBus } from '@/utils/sys'

  defineOptions({ name: 'ArtHelpDrawer' })

  const route = useRoute()
  const visible = ref(false)
  const loading = ref(false)
  const keyword = ref('')
  type HelpDoc = Awaited<ReturnType<typeof fetchViewHelpDoc>>
  const docs = ref<HelpDoc[]>([])
  const current = ref<HelpDoc | null>(null)
  let detailRequest = 0

  const filteredDocs = computed(() => {
    const kw = keyword.value.toLowerCase()
    if (!kw) return docs.value
    return docs.value.filter((doc) =>
      String(doc?.title ?? '')
        .toLowerCase()
        .includes(kw)
    )
  })

  // 富文本渲染统一走 v-safe-html 指令（DOMPurify 净化），防存储型 XSS

  const openDrawer = () => {
    current.value = null
    keyword.value = ''
    visible.value = true
  }

  onMounted(() => {
    mittBus.on('openHelp', openDrawer)
  })

  onBeforeUnmount(() => {
    mittBus.off('openHelp', openDrawer)
  })

  // 路由切换、抽屉关闭或卸载后不再接收旧请求的结果。
  watch([visible, () => route.path], async ([open, path], _, onCleanup) => {
    if (!open) return
    let active = true
    onCleanup(() => {
      active = false
      detailRequest++
    })
    current.value = null
    keyword.value = ''
    docs.value = []
    loading.value = true
    try {
      const result = await fetchHelpPageDocs(path)
      if (active) docs.value = result ?? []
    } finally {
      if (active) loading.value = false
    }
  })

  const openDoc = async (doc: HelpDoc) => {
    if (doc.id == null) return
    const request = ++detailRequest
    const detail = await fetchViewHelpDoc(doc.id)
    if (request === detailRequest) current.value = detail
  }
</script>

<style lang="scss" scoped>
  .help-list {
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-height: 100%;
  }

  .help-search-icon {
    font-size: 14px;
    color: var(--art-gray-500);
  }

  .help-items {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 0;
    margin: 0;
    list-style: none;
  }

  .help-item {
    display: flex;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
    padding: 11px 14px;
    cursor: pointer;
    background: var(--art-surface-subtle);
    border: 1px solid var(--default-border);
    border-radius: var(--art-radius-md, 8px);
    transition:
      border-color 0.15s ease,
      background-color 0.15s ease;

    &:hover {
      background: var(--art-hover-color);
      border-color: var(--el-border-color-hover);
    }

    .help-item-title {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      font-size: 13.5px;
      font-weight: 500;
      color: var(--art-gray-900);
      white-space: nowrap;
    }

    .help-item-views {
      flex-shrink: 0;
      font-size: 12px;
      font-variant-numeric: tabular-nums;
      color: var(--art-gray-500);
    }
  }

  .help-back {
    gap: 4px;
    padding: 0;
    margin-bottom: 14px;
    font-size: 13px;
    font-weight: 500;
  }

  .help-detail-header {
    padding-bottom: 12px;
    margin-bottom: 16px;
    border-bottom: 1px solid var(--default-border);
  }

  .help-detail-title {
    margin: 0 0 6px;
    font-size: 16px;
    font-weight: 600;
    line-height: 1.4;
    color: var(--art-gray-900);
  }

  .help-detail-meta {
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    color: var(--art-gray-500);
  }

  .help-detail-content {
    font-size: 14px;
    line-height: 1.75;
    color: var(--art-gray-700);
    overflow-wrap: break-word;

    :deep(h1),
    :deep(h2),
    :deep(h3),
    :deep(h4) {
      margin: 16px 0 8px;
      font-weight: 600;
      line-height: 1.4;
      color: var(--art-gray-900);
    }

    :deep(p) {
      margin: 0 0 12px;
    }

    :deep(ul),
    :deep(ol) {
      padding-left: 20px;
      margin: 0 0 12px;
    }

    :deep(code) {
      padding: 2px 5px;
      font-family: var(--art-font-mono);
      font-size: 12.5px;
      background: var(--art-surface-subtle);
      border-radius: var(--art-radius-xs, 4px);
    }

    :deep(pre) {
      padding: 12px 14px;
      margin: 0 0 12px;
      overflow: auto;
      font-family: var(--art-font-mono);
      font-size: 12.5px;
      line-height: 1.55;
      background: var(--art-surface-subtle);
      border: 1px solid var(--default-border);
      border-radius: var(--art-radius-md, 8px);
    }

    :deep(img) {
      max-width: 100%;
      margin: 8px 0;
      border-radius: var(--art-radius-sm, 6px);
    }
  }
</style>

<style lang="scss">
  /* 抽屉挂载在 body，按专属类名兜底亮暗两态抬升表面与通栏顶部分割线 */
  .art-help-drawer.el-drawer {
    background-color: var(--el-bg-color-overlay, var(--default-box-color));
    border-left: 1px solid var(--default-border);
    box-shadow: var(--art-shadow-dialog);

    .el-drawer__header {
      padding: 14px 20px;
      margin-bottom: 0;
      border-bottom: 1px solid var(--default-border);
    }

    .el-drawer__body {
      padding: 16px 20px;
    }
  }
</style>
