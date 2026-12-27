<template>
  <div class="art-exception-page">
    <div class="art-exception-inner">
      <ThemeSvg :src="data.imgUrl" size="100%" class="art-exception-art" />
      <div class="art-exception-content">
        <h1 v-if="data.title" class="art-exception-title">{{ data.title }}</h1>
        <p class="art-exception-desc">{{ data.desc }}</p>
        <ElButton type="primary" size="large" @click="backHome" v-ripple class="mt-6">{{
          data.btnText
        }}</ElButton>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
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
    /** 图片地址 */
    imgUrl: string
  }

  withDefaults(
    defineProps<{
      data: ExceptionData
    }>(),
    {}
  )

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
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    min-height: 100vh;
    padding: 48px 24px;
    background-color: var(--default-bg-color);
  }

  .art-exception-inner {
    display: flex;
    gap: 56px;
    align-items: center;
    justify-content: center;
    width: 100%;
    max-width: 820px;

    @media (width <= 768px) {
      flex-direction: column;
      gap: 28px;
      text-align: center;
    }
  }

  .art-exception-art {
    flex-shrink: 0;
    width: 360px !important;
    max-width: 100%;
  }

  .art-exception-content {
    width: 320px;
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
    color: var(--art-gray-600);
  }
</style>
