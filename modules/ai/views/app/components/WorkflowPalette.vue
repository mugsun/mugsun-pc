<template>
  <aside class="palette">
    <div v-for="g in groups" :key="g.name" class="group">
      <div class="g-title">{{ g.name }}</div>
      <div class="palette-items">
        <div
          v-for="n in g.nodes"
          :key="n.type"
          class="palette-item"
          draggable="true"
          @dragstart="onDragStart($event, n)"
          @click="emit('append', n)"
        >
          <span>{{ n.label }}</span>
          <ArtSvgIcon icon="ri:add-line" class="palette-item__add" />
        </div>
      </div>
    </div>
  </aside>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { displayLabel } from '../flowNodes'
  import { NODE_GROUPS, type PaletteNode } from '../useWorkflowGraph'

  const { t } = useI18n()
  const emit = defineEmits<{ append: [node: PaletteNode] }>()
  const groups = computed(() =>
    NODE_GROUPS.map(({ key, types }) => ({
      name: t(key),
      nodes: types.map((type) => ({ type, label: displayLabel(type, '', t) }))
    }))
  )
  function onDragStart(e: DragEvent, n: PaletteNode) {
    e.dataTransfer?.setData('application/vueflow', JSON.stringify(n))
  }
</script>

<style lang="scss" scoped>
  .palette {
    box-sizing: border-box;
    height: 100%;
    min-height: 0;
    padding: 8px 10px 28px;
    overflow-y: auto;
    background: var(--el-fill-color-blank);
    border-right: 1px solid var(--el-border-color);
  }

  .g-title {
    margin: 10px 0 6px;
    font-size: 12px;
    font-weight: 500;
    color: var(--el-text-color-secondary);
  }

  .group:first-child .g-title {
    margin-top: 2px;
  }

  .palette-item {
    display: flex;
    gap: 6px;
    align-items: center;
    justify-content: space-between;
    padding: 6px 8px;
    margin-bottom: 5px;
    font-size: 13px;
    cursor: grab;
    background: var(--el-bg-color);
    border: 1px dashed var(--el-border-color);
    border-radius: 6px;
    transition:
      border-color 0.15s ease,
      color 0.15s ease,
      background-color 0.15s ease;
  }

  .palette-item:hover {
    color: var(--art-primary-text, var(--el-color-primary));
    background: color-mix(in srgb, var(--el-color-primary) 6%, var(--el-bg-color));
    border-color: var(--art-primary-text, var(--el-color-primary));
  }

  .palette-item__add {
    flex-shrink: 0;
    font-size: 13px;
    color: var(--el-text-color-placeholder);
    transition: color 0.15s ease;
  }

  .palette-item:hover .palette-item__add {
    color: var(--art-primary-text, var(--el-color-primary));
  }

  @media (width <= 768px) {
    .palette {
      flex-shrink: 0;
      height: auto;
      max-height: 200px;
      padding: 8px 10px 10px;
      border-right: none;
      border-bottom: 1px solid var(--el-border-color);
    }

    .palette-items {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 6px;
    }

    .palette-item {
      margin-bottom: 0;
    }
  }
</style>
