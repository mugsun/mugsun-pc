<!-- 布局容器 -->
<template>
  <div class="app-layout">
    <a class="skip-to-main" href="#app-main" @click.prevent="skipToMain">
      {{ $t('topBar.actions.skipToMain') }}
    </a>

    <aside id="app-sidebar">
      <ArtSidebarMenu />
    </aside>

    <div id="app-content-shell">
      <header id="app-header">
        <ArtHeaderBar />
      </header>
      <main id="app-main" tabindex="-1">
        <div id="app-content">
          <ArtPageContent />
        </div>
      </main>
    </div>

    <div id="app-global">
      <ArtGlobalComponent />
    </div>
  </div>
</template>

<script setup lang="ts">
  defineOptions({ name: 'AppLayout' })

  const skipToMain = (): void => {
    const main = document.getElementById('app-main')
    if (main) {
      main.focus()
      main.scrollIntoView({ block: 'start' })
    }
  }
</script>

<style lang="scss" scoped>
  @use './style';
</style>
