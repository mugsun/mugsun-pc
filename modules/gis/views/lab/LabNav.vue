<template>
  <ElButton
    data-gate-ignore="shell"
    size="small"
    class="gis-mobile-toggle"
    @click="panelOpen = !panelOpen"
  >
    <ArtSvgIcon :icon="panelOpen ? 'ri:close-line' : 'ri:menu-line'" class="btn-icon" />
    {{ panelOpen ? $t('pages.gis.panelToggleClose') : $t('pages.gis.panelToggleOpen') }}
  </ElButton>
  <aside
    class="gis-hud gis-hud-panel gis-lab-nav"
    :class="{ 'is-mobile-collapsed': !panelOpen }"
    :aria-label="te('pages.gis.labNavLabel') ? t('pages.gis.labNavLabel') : '示例目录'"
  >
    <section v-for="group in groups" :key="group.id" class="gis-lab-group">
      <h3>{{ $t(`pages.gis.labGroup${cap(group.id)}`) }}</h3>
      <button
        v-for="item in group.items"
        :key="item.code"
        type="button"
        class="gis-lab-item"
        :class="{ 'is-on': item.code === active }"
        @click="open(item.code)"
      >
        {{ item.title }}
      </button>
    </section>
  </aside>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { useRouter } from 'vue-router'
  import type { GisDemoMeta } from '@/api/gis'

  const props = defineProps<{ items: GisDemoMeta[]; active: string }>()
  const { t, te } = useI18n()
  const router = useRouter()
  const panelOpen = ref(false)

  const cap = (id: string): string => id.charAt(0).toUpperCase() + id.slice(1)

  const groups = computed(() => {
    const order = ['cover', 'motion', 'query', 'scene', 'data']
    const items = Array.isArray(props.items) ? props.items : []
    return order
      .map((id) => ({
        id,
        items: items.filter((row) => (row.group || 'cover') === id)
      }))
      .filter((g) => g.items.length)
  })

  const open = (code: string): void => {
    if (!code || code === props.active || code.startsWith('/')) {
      return
    }
    const items = Array.isArray(props.items) ? props.items : []
    if (!items.some((row) => row.code === code)) {
      return
    }
    panelOpen.value = false
    void router.replace({ path: '/gis/lab', query: { code } })
  }
</script>

<style src="../gis-shell.css"></style>
<style scoped>
  .gis-lab-nav {
    gap: 2px;
    padding: 12px 10px;
    overflow-y: auto;
  }

  .gis-lab-group + .gis-lab-group {
    padding-top: 10px;
    margin-top: 8px;
    border-top: 1px solid var(--el-border-color-extra-light);
  }

  .gis-lab-group h3 {
    padding: 0 10px;
    margin: 0 0 6px;
    font-size: 11px;
    font-weight: 600;
    line-height: 1.4;
    color: var(--el-text-color-secondary);
    letter-spacing: 0.04em;
  }

  .gis-lab-item {
    display: flex;
    gap: 8px;
    align-items: center;
    width: 100%;
    height: 34px;
    padding: 0 10px;
    overflow: hidden;
    font-size: 13px;
    font-weight: 400;
    color: var(--el-text-color-regular);
    text-align: left;
    text-overflow: ellipsis;
    white-space: nowrap;
    cursor: pointer;
    background: transparent;
    border: 0;
    border-radius: 6px;
    transition:
      background-color 0.15s ease,
      color 0.15s ease;
  }

  .gis-lab-item + .gis-lab-item {
    margin-top: 2px;
  }

  .gis-lab-item:hover {
    color: var(--el-text-color-primary);
    background: var(--el-fill-color-light);
  }

  .gis-lab-item.is-on {
    font-weight: 600;
    color: var(--art-primary-text, var(--el-color-primary));
    background: var(--el-color-primary-light-9);
    box-shadow: inset 2px 0 0 var(--art-primary-text, var(--el-color-primary));
  }

  .gis-lab-item:focus-visible {
    outline: 2px solid var(--art-primary-text, var(--el-color-primary));
    outline-offset: -2px;
  }
</style>
