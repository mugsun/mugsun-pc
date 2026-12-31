<!-- 隐私政策（注册协议链接落点，静态页） -->
<template>
  <div class="privacy-policy-page">
    <ArtAmbientBackdrop />
    <AuthTopBar />

    <div class="policy-card">
      <div class="policy-nav">
        <RouterLink class="back-link" to="/auth/register">
          <ArtSvgIcon icon="ri:arrow-left-line" class="back-icon" aria-hidden="true" />
          <span>{{ $t('pages.auth.privacyPolicy.backToRegister') }}</span>
        </RouterLink>
      </div>

      <h1 class="title">{{ $t('pages.auth.privacyPolicy.title') }}</h1>
      <p class="updated">{{ $t('pages.auth.privacyPolicy.updated') }}</p>

      <h2>{{ $t('pages.auth.privacyPolicy.collectTitle') }}</h2>
      <p>{{ $t('pages.auth.privacyPolicy.collectContent') }}</p>

      <h2>{{ $t('pages.auth.privacyPolicy.useTitle') }}</h2>
      <p>{{ $t('pages.auth.privacyPolicy.useContent') }}</p>

      <h2>{{ $t('pages.auth.privacyPolicy.storageTitle') }}</h2>
      <p>{{ $t('pages.auth.privacyPolicy.storageContent') }}</p>

      <h2>{{ $t('pages.auth.privacyPolicy.shareTitle') }}</h2>
      <p>{{ $t('pages.auth.privacyPolicy.shareContent') }}</p>

      <h2>{{ $t('pages.auth.privacyPolicy.rightsTitle') }}</h2>
      <p>{{ $t('pages.auth.privacyPolicy.rightsContent') }}</p>

      <h2>{{ $t('pages.auth.privacyPolicy.changeTitle') }}</h2>
      <p>{{ $t('pages.auth.privacyPolicy.changeContent') }}</p>

      <div class="back">
        <RouterLink class="back-link" to="/auth/register">
          <ArtSvgIcon icon="ri:arrow-left-line" class="back-icon" aria-hidden="true" />
          <span>{{ $t('pages.auth.privacyPolicy.backToRegister') }}</span>
        </RouterLink>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import ArtAmbientBackdrop from '@/components/core/others/art-ambient-backdrop/index.vue'

  defineOptions({ name: 'PrivacyPolicy' })
</script>

<style scoped lang="scss">
  .privacy-policy-page {
    position: relative;
    min-height: 100vh;
    min-height: 100dvh;
    padding: 72px 16px 48px;
    overflow-x: hidden;
    background: var(--el-bg-color-page);

    .policy-card {
      position: relative;
      z-index: 2;
      max-width: 760px;
      padding: 36px 48px 40px;
      margin: 0 auto;
      background: rgb(255 255 255 / 88%);
      border: 1px solid rgb(15 23 42 / 8%);
      border-radius: 16px;
      box-shadow:
        0 2px 6px rgb(15 23 42 / 4%),
        0 18px 44px -18px rgb(15 23 42 / 12%),
        inset 0 1px 0 rgb(255 255 255 / 90%);
      -webkit-backdrop-filter: blur(16px);
      backdrop-filter: blur(16px);

      @media (width <= 640px) {
        padding: 24px 20px 28px;
      }

      .policy-nav {
        margin-bottom: 20px;
      }

      .back-link {
        display: inline-flex;
        gap: 6px;
        align-items: center;
        font-size: 14px;
        font-weight: 500;
        color: var(--art-primary-text, var(--theme-color));
        text-decoration: none;

        &:hover {
          text-decoration: underline;
          text-underline-offset: 3px;
        }
      }

      .back-icon {
        font-size: 15px;
      }

      .title {
        margin: 0 0 8px;
        font-size: 24px;
        font-weight: 600;
        color: var(--art-gray-900);
      }

      .updated {
        margin: 0 0 24px;
        font-size: 13px;
        color: var(--art-gray-500);
      }

      h2 {
        margin: 24px 0 8px;
        font-size: 16px;
        font-weight: 600;
        color: var(--art-gray-900);
      }

      p {
        margin: 0;
        font-size: 14px;
        line-height: 1.9;
        color: var(--art-gray-700);
      }

      .back {
        padding-top: 20px;
        margin-top: 32px;
        border-top: 1px solid var(--default-border);
      }
    }
  }

  .dark .privacy-policy-page {
    background: var(--el-bg-color-page);

    .policy-card {
      background: rgb(17 22 34 / 88%);
      border-color: rgb(255 255 255 / 9%);
      box-shadow:
        0 24px 56px -20px rgb(0 0 0 / 64%),
        inset 0 1px 0 rgb(255 255 255 / 8%);
    }
  }
</style>
