<template>
  <div class="art-exception-page">
    <ArtAmbientBackdrop :tone="data.code === '500' ? 'danger' : 'primary'" />
    <div class="art-exception-inner">
      <ArtExceptionArtwork v-if="data.code" :code="data.code" class="art-exception-art" />
      <ThemeSvg v-else-if="data.imgUrl" :src="data.imgUrl" size="100%" class="art-exception-art" />
      <div class="art-exception-content">
        <h1 v-if="data.title" class="art-exception-title">{{ data.title }}</h1>
        <p class="art-exception-desc">{{ data.desc }}</p>
        <p v-if="data.code === '403'" class="permission-help">{{
          t('exceptionPage.permissionHelp')
        }}</p>
        <div class="diagnostics">
          <code v-if="data.code">{{ data.code }}</code>
          <code class="failed-path" dir="ltr">{{ failedPath }}</code>
          <ElButton data-gate-action="query" text @click="copyDiagnostics">{{
            t('exceptionPage.copy')
          }}</ElButton>
        </div>
        <div class="recovery-actions">
          <ElButton data-gate-action="query" type="primary" @click="backHome" v-ripple>{{
            data.btnText
          }}</ElButton>
          <ElButton data-gate-action="query" @click="retry">{{
            t('exceptionPage.retry')
          }}</ElButton>
          <ElButton data-gate-action="query" @click="goBack">{{
            t('exceptionPage.back')
          }}</ElButton>
          <ElButton
            v-if="data.code === '403' && userStore.isLogin"
            data-gate-action="special"
            @click="switchAccount"
          >
            {{ t('exceptionPage.switchAccount') }}
          </ElButton>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { useRoute, useRouter } from 'vue-router'
  import { useClipboard } from '@vueuse/core'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import ArtAmbientBackdrop from '@/components/core/others/art-ambient-backdrop/index.vue'
  import ArtExceptionArtwork from './ArtExceptionArtwork.vue'
  import { useCommon } from '@/hooks/core/useCommon'
  import { useUserStore } from '@/store/modules/user'

  const router = useRouter()
  const userStore = useUserStore()

  interface ExceptionData {
    /** 标题 */
    title: string
    /** 描述 */
    desc: string
    /** 按钮文本 */
    btnText: string
    /** 零图片分层毛玻璃插画场景码（优先使用） */
    code?: '403' | '404' | '500'
    /** 兼容自定义图片地址 */
    imgUrl?: string
  }

  const props = defineProps<{ data: ExceptionData }>()
  const { t } = useI18n()
  const route = useRoute()
  const { copy } = useClipboard({ legacy: true })
  // 诊断信息仅包含错误码和路径，不带查询参数或片段。
  const failedPath = computed(() => route.redirectedFrom?.path || route.path)
  async function copyDiagnostics() {
    try {
      await copy([props.data.code, failedPath.value].filter(Boolean).join(' '))
      ElMessage.success(t('common.copied'))
    } catch {
      ElMessage.warning(t('common.copyFailed'))
    }
  }
  function goBack() {
    if (window.history.state?.back) router.back()
    else backHome()
  }
  async function retry() {
    const original = route.redirectedFrom
    if (original && original.fullPath !== route.fullPath) {
      await router.replace(original.fullPath)
      // 菜单初始化失败后必须重新启动应用，让原地址重新走路由守卫。
      if (props.data.code !== '500') return
    }
    router.go(0)
  }
  async function switchAccount() {
    try {
      await ElMessageBox.confirm(
        t('exceptionPage.switchConfirm'),
        t('exceptionPage.switchAccount'),
        { type: 'warning' }
      )
    } catch {
      return
    }
    userStore.logOut()
  }

  const { homePath } = useCommon()

  const backHome = () => {
    const targetHomePath = homePath.value || '/'

    if (!userStore.isLogin) {
      router.push({
        name: 'Login',
        query: { redirect: targetHomePath }
      })
      return
    }

    router.push(targetHomePath)
  }
</script>

<style scoped lang="scss">
  .art-exception-page {
    position: relative;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    min-height: 100vh;
    min-height: 100dvh;
    padding: clamp(16px, 4vw, 48px) 20px;
    overflow: hidden;
    background-color: var(--default-bg-color);
  }

  .art-exception-inner {
    position: relative;
    z-index: 2;
    display: flex;
    gap: 56px;
    align-items: center;
    justify-content: center;
    width: 100%;
    max-width: 940px;

    @media (width <= 768px) {
      flex-direction: column;
      gap: 28px;
      text-align: center;
    }
  }

  .art-exception-art {
    flex-shrink: 0;
    width: 380px !important;
    max-width: 100%;
  }

  .art-exception-content {
    width: 480px;
    min-width: 0;
    max-width: 100%;

    @media (width <= 768px) {
      width: 100%;
    }
  }

  .art-exception-title {
    margin: 0 0 12px;
    font-size: 56px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    line-height: 1.08;
    color: var(--art-gray-900);
    letter-spacing: -0.02em;

    @media (width <= 768px) {
      font-size: 44px;
    }
  }

  .art-exception-desc {
    margin: 0;
    font-size: 16px;
    line-height: 1.65;
    color: var(--el-text-color-regular);
  }

  .permission-help {
    margin: 8px 0 0;
    font-size: 14px;
    line-height: 1.6;
    color: var(--el-text-color-regular);
  }

  .diagnostics {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    padding: 8px 12px;
    margin: 20px 0 16px;
    color: var(--el-text-color-primary);
    background: var(--el-fill-color-light);
    border: 1px solid var(--el-border-color);
    border-radius: 8px;
  }

  .failed-path {
    flex: 1 1 128px;
    min-width: 0;
    max-height: 6rem;
    overflow: auto;
    text-align: start;
    overflow-wrap: anywhere;
  }

  .recovery-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .recovery-actions :deep(.el-button) {
    min-height: 36px;
    margin: 0;
  }

  @media (width <= 768px) {
    .art-exception-art {
      width: min(56vw, 240px) !important;
    }

    .art-exception-inner {
      gap: 16px;
    }

    .recovery-actions :deep(.el-button) {
      flex: 1 1 140px;
    }
  }
</style>
