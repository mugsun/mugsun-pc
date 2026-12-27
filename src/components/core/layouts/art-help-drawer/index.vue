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

    /* 与 AI 悬浮钮成对收纳于右缘下方，静息态收窄贴边减少遮挡，z-index: 40 严格低于顶栏与弹窗遮罩 */
    right: 0;
    bottom: 48px;
    z-index: 40;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 26px;
    height: 32px;
    padding: 0;
    color: var(--art-gray-600);
    cursor: pointer;
    background: rgb(255 255 255 / 92%);
    -webkit-backdrop-filter: blur(8px);
    backdrop-filter: blur(8px);
    border: 1px solid var(--el-border-color);
    border-right: none;
    border-radius: 6px 0 0 6px;
    box-shadow: -2px 2px 10px rgb(15 23 42 / 7%);
    opacity: 0.88;
    transition:
      width 0.16s ease,
      background-color 0.16s ease,
      color 0.16s ease,
      border-color 0.16s ease,
      opacity 0.16s ease;

    &:hover,
    &:focus-visible {
      width: 34px;
      color: var(--theme-color, var(--el-color-primary));
      background: color-mix(in srgb, var(--el-color-primary) 10%, var(--default-box-color));
      border-color: color-mix(in srgb, var(--el-color-primary) 30%, transparent);
      outline: none;
      opacity: 1;
    }

    .help-trigger-icon {
      font-size: 15px;
    }

    .help-trigger-text {
      font-size: 12px;
      letter-spacing: 2px;
      writing-mode: vertical-lr;
    }

    /* 窄屏：缩成细条、半透明，只留图标，少挡卡片内容 */
    @media screen and (width <= 640px) {
      bottom: 44px;
      width: 24px;
      height: 28px;
      opacity: 0.65;

      .help-trigger-text {
        display: none;
      }
    }
  }

  .dark .help-trigger {
    color: var(--art-gray-600);
    background: rgb(20 23 32 / 90%);
    border-color: rgb(255 255 255 / 13%);
    box-shadow: -2px 2px 12px rgb(0 0 0 / 38%);

    &:hover,
    &:focus-visible {
      color: var(--art-dark-theme-text, var(--theme-color));
      background: color-mix(in srgb, var(--el-color-primary) 18%, var(--default-box-color));
      border-color: color-mix(in srgb, var(--el-color-primary) 36%, transparent);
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
