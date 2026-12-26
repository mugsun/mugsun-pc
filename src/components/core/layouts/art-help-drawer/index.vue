<!-- 全局在线帮助抽屉：右缘悬浮触发，按当前路由展示关联帮助文档 -->
<template>
  <div class="help-drawer">
    <!-- 右缘紧凑帮助触发钮（与 AI 助手同尺寸同材质，z-index: 40 严格低于弹窗遮罩） -->
    <button
      class="help-trigger"
      type="button"
      :title="$t('components.helpDrawer.title')"
      :aria-label="$t('components.helpDrawer.title')"
      @click="openDrawer"
    >
      <ArtSvgIcon icon="ri:question-line" class="help-trigger-icon" />
    </button>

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
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { fetchHelpPageDocs, fetchViewHelpDoc } from '@/api/help-doc'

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
  .help-trigger {
    position: fixed;

    /* 与 AI 悬浮钮成对收纳于右缘下方，z-index: 40 严格低于顶栏与所有弹窗遮罩 */
    right: 0;
    bottom: 94px;
    z-index: 40;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 34px;
    color: var(--art-gray-600);
    cursor: pointer;
    background: var(--default-box-color);
    border: 1px solid var(--default-border);
    border-right: none;
    border-radius: 8px 0 0 8px;
    box-shadow: -2px 2px 8px rgb(15 23 42 / 8%);
    transition:
      background-color 0.16s ease,
      color 0.16s ease,
      border-color 0.16s ease;

    &:hover {
      color: var(--el-color-primary);
      background: var(--el-color-primary-light-9);
      border-color: color-mix(in srgb, var(--el-color-primary) 30%, transparent);
    }

    .help-trigger-icon {
      font-size: 16px;
    }

    .help-trigger-text {
      font-size: 12px;
      letter-spacing: 2px;
      writing-mode: vertical-lr;
    }

    /* 窄屏：缩成细条、半透明，只留图标，少挡卡片内容 */
    @media screen and (width <= 640px) {
      bottom: 76px;
      padding: 8px 3px;
      opacity: 0.6;

      .help-trigger-text {
        display: none;
      }
    }
  }

  .help-items {
    padding: 0;
    margin: 0;
    list-style: none;
  }

  .help-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 12px 14px;
    cursor: pointer;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 8px;

    & + & {
      margin-top: 10px;
    }

    &:hover {
      border-color: var(--el-color-primary);
    }

    .help-item-title {
      font-weight: 500;
    }

    .help-item-views {
      font-size: 12px;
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
