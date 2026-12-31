<template>
  <ElDialog
    v-model="editorVisible"
    :title="$t('pages.dashboard.console.shortcutsDialogTitle')"
    width="min(560px, 94vw)"
    align-center
    :close-on-click-modal="false"
  >
    <p class="editor-tip">{{ $t('pages.dashboard.console.shortcutsDialogTip') }}</p>
    <div class="editor-body">
      <ol
        v-if="selectedShortcuts.length"
        class="shortcut-order"
        :aria-label="t('pages.dashboard.console.shortcuts')"
      >
        <li
          v-for="(item, index) in selectedShortcuts"
          :key="item.path"
          :draggable="!saving"
          :class="{ 'is-dragging': draggingPath === item.path }"
          @dragstart="startDrag($event, item.path)"
          @dragover.prevent
          @drop.prevent="dropShortcut(item.path)"
          @dragend="draggingPath = ''"
        >
          <ArtSvgIcon icon="ri:menu-line" aria-hidden="true" />
          <span>{{ index + 1 }}. {{ item.name }}</span>
          <ElButton
            data-gate-action="edit"
            size="small"
            :disabled="saving || index === 0"
            :aria-label="t('pages.dashboard.console.moveUp') + ' ' + item.name"
            @click="moveShortcut(item.path, index - 1)"
            >{{ t('pages.dashboard.console.moveUp') }}</ElButton
          >
          <ElButton
            data-gate-action="edit"
            size="small"
            :disabled="saving || index === selectedShortcuts.length - 1"
            :aria-label="t('pages.dashboard.console.moveDown') + ' ' + item.name"
            @click="moveShortcut(item.path, index + 1)"
            >{{ t('pages.dashboard.console.moveDown') }}</ElButton
          >
        </li>
      </ol>
      <ElCheckboxGroup v-model="selectedPaths" class="catalog-grid" :disabled="saving">
        <ElCheckbox v-for="c in reachableCatalog" :key="c.path" :value="c.path" :label="c.path">
          {{ c.name }}
        </ElCheckbox>
      </ElCheckboxGroup>
    </div>
    <template #footer>
      <ElButton data-gate-ignore="shell" @click="editorVisible = false">{{
        $t('common.cancel')
      }}</ElButton>
      <ElButton data-gate-action="edit" type="primary" :loading="saving" @click="emit('save')">{{
        $t('pages.dashboard.console.save')
      }}</ElButton>
    </template>
  </ElDialog>
</template>

<script setup lang="ts">
  import { ref, watch } from 'vue'
  import { useI18n } from 'vue-i18n'
  import type { Shortcut } from '../composables/useConsoleShortcuts'

  const editorVisible = defineModel<boolean>({ required: true })
  const selectedPaths = defineModel<string[]>('selectedPaths', { required: true })
  const props = defineProps<{
    saving: boolean
    selectedShortcuts: Shortcut[]
    reachableCatalog: Shortcut[]
  }>()
  const emit = defineEmits<{ save: [] }>()
  const { t } = useI18n()
  const draggingPath = ref('')
  watch(
    editorVisible,
    (visible) => {
      if (visible) draggingPath.value = ''
    },
    { flush: 'sync' }
  )
  function moveShortcut(path: string, to: number) {
    const paths = props.selectedShortcuts.map((item) => item.path)
    const from = paths.indexOf(path)
    if (props.saving || from < 0 || to < 0 || to >= paths.length || from === to) return
    paths.splice(from, 1)
    paths.splice(to, 0, path)
    selectedPaths.value = paths
  }

  function startDrag(event: DragEvent, path: string) {
    draggingPath.value = path
    event.dataTransfer?.setData('text/plain', path)
  }

  function dropShortcut(target: string) {
    moveShortcut(
      draggingPath.value,
      props.selectedShortcuts.findIndex((item) => item.path === target)
    )
    draggingPath.value = ''
  }
</script>

<style lang="scss" scoped>
  .console-page {
    // ===== 快捷入口编辑弹窗 =====
    .editor-tip {
      margin-bottom: 14px;
      font-size: 13px;
      color: var(--el-text-color-secondary);
    }

    .editor-body {
      max-height: min(56dvh, 520px);
      padding: 4px;
      overflow: auto;
      overscroll-behavior: contain;
    }

    .shortcut-order {
      display: grid;
      gap: 4px;
      padding: 0;
      margin: 0 0 16px;
      list-style: none;

      li {
        display: flex;
        gap: 8px;
        align-items: center;
        padding: 8px;
        cursor: grab;
        background: var(--el-fill-color-light);
        border-radius: 8px;
      }

      li > span {
        flex: 1;
        min-width: 0;
        overflow-wrap: anywhere;
      }

      .el-button {
        margin: 0;
      }

      .is-dragging {
        opacity: 0.6;
      }
    }

    .catalog-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(148px, 1fr));

      :deep(.el-checkbox) {
        height: auto;
        min-height: 32px;
        margin: 0;
        white-space: normal;
      }

      gap: 8px;
    }
  }
</style>
