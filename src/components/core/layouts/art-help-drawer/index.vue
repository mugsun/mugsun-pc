<!-- 全局在线帮助抽屉：由顶栏帮助图标通过 mittBus('openHelp') 触发，按当前路由展示关联帮助文档 -->
<template>
  <div class="help-drawer">
    <ElDrawer
      v-model="visible"
      :title="$t('components.helpDrawer.title')"
      size="420px"
      :append-to-body="true"
      @open="loadDocs"
    >
      <!-- 详情视图 -->
      <div v-if="current" class="help-detail">
        <ElButton link type="primary" class="help-back" @click="current = null">
          <ArtSvgIcon icon="ri:arrow-left-line" /> {{ $t('components.helpDrawer.backToList') }}
        </ElButton>
        <h3 class="help-detail-title">{{ current.title }}</h3>
        <div class="help-detail-meta">
          {{ $t('components.helpDrawer.viewsLabel') }} {{ current.viewCount ?? 0 }}
        </div>
        <div class="help-detail-content" v-safe-html="current?.content"></div>
      </div>

      <!-- 列表视图 -->
      <div v-else v-loading="loading" class="help-list">
        <ArtEmptyState
          scene="empty-search"
          v-if="!docs.length && !loading"
          :description="$t('components.helpDrawer.emptyText')"
        />
        <ul v-else class="help-items">
          <li v-for="doc in docs" :key="doc.id" class="help-item" @click="openDoc(doc)">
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
  import { onBeforeUnmount, onMounted } from 'vue'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { fetchHelpPageDocs, fetchViewHelpDoc } from '@/api/help-doc'
  import { mittBus } from '@/utils/sys'

  defineOptions({ name: 'ArtHelpDrawer' })

  const route = useRoute()
  const visible = ref(false)
  const loading = ref(false)
  const docs = ref<any[]>([])
  const current = ref<any>(null)

  // 富文本渲染统一走 v-safe-html 指令（DOMPurify 净化），防存储型 XSS

  const openDrawer = () => {
    current.value = null
    visible.value = true
  }

  onMounted(() => {
    mittBus.on('openHelp', openDrawer)
  })

  onBeforeUnmount(() => {
    mittBus.off('openHelp', openDrawer)
  })

  // 按当前路由拉取关联文档
  const loadDocs = async () => {
    loading.value = true
    try {
      docs.value = (await fetchHelpPageDocs(route.path)) || []
    } finally {
      loading.value = false
    }
  }

  // 查看文档详情：浏览量 +1 并载入内容
  const openDoc = async (doc: any) => {
    current.value = await fetchViewHelpDoc(doc.id)
  }

  // 抽屉开启时切换路由，跟随当前页刷新关联文档
  watch(
    () => route.path,
    () => {
      if (visible.value) {
        current.value = null
        loadDocs()
      }
    }
  )
</script>

<style lang="scss" scoped>
  .help-items {
    padding: 0;
    margin: 0;
    list-style: none;
  }

  .help-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 12px;
    cursor: pointer;
    border: 1px solid var(--default-border);
    border-radius: var(--art-radius-sm, 6px);
    transition:
      border-color 0.15s ease,
      background-color 0.15s ease;

    & + & {
      margin-top: 8px;
    }

    &:hover {
      background: var(--art-hover-color);
      border-color: var(--el-color-primary);
    }

    .help-item-title {
      font-size: 13px;
      font-weight: 500;
    }

    .help-item-views {
      font-size: 12px;
      font-variant-numeric: tabular-nums;
      color: var(--el-text-color-secondary);
    }
  }

  .help-back {
    padding: 0;
  }

  .help-detail-title {
    margin: 12px 0 4px;
  }

  .help-detail-meta {
    margin-bottom: 12px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .help-detail-content {
    line-height: 1.7;

    :deep(img) {
      max-width: 100%;
    }
  }
</style>
