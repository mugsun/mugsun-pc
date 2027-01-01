<template>
  <div class="gis-hud gis-hud-rail" :class="{ 'is-mobile-collapsed': !mobileToolsOpen }">
    <button
      v-for="item in primaryTools"
      :key="item"
      type="button"
      class="gis-tool"
      :class="{ 'is-on': tool === item }"
      :aria-pressed="tool === item"
      :title="$t(`pages.gis.tool${capTool(item)}`)"
      :aria-label="$t(`pages.gis.tool${capTool(item)}`)"
      @click="emit('tool', item)"
    >
      <ArtSvgIcon :icon="toolIcons[item]" />
    </button>
    <ElDropdown trigger="click" placement="right-start" @command="emit('command', $event)">
      <button
        type="button"
        class="gis-tool"
        :class="{ 'is-on': moreToolsOn }"
        :title="$t('pages.gis.more')"
        :aria-label="$t('pages.gis.more')"
      >
        <ArtSvgIcon icon="ri:more-2-line" />
      </button>
      <template #dropdown>
        <ElDropdownMenu>
          <ElDropdownItem v-for="item in extraTools" :key="item" :command="`tool:${item}`">
            {{ $t(`pages.gis.tool${capTool(item)}`) }}
          </ElDropdownItem>
          <ElDropdownItem command="heatmap" divided>
            <ArtSvgIcon v-if="heatmapOn" icon="ri:check-line" />{{ $t('pages.gis.heatmap') }}
          </ElDropdownItem>
          <ElDropdownItem v-if="trackModuleOn" command="trackHeat">
            <ArtSvgIcon v-if="trackHeatOn" icon="ri:check-line" />{{ $t('pages.gis.trackHeat') }}
          </ElDropdownItem>
          <ElDropdownItem command="cluster">
            <ArtSvgIcon v-if="clusterOn" icon="ri:check-line" />{{ $t('pages.gis.cluster') }}
          </ElDropdownItem>
          <ElDropdownItem command="overview">
            <ArtSvgIcon v-if="overviewOn" icon="ri:check-line" />{{ $t('pages.gis.overview') }}
          </ElDropdownItem>
          <ElDropdownItem command="analyze">{{ $t('pages.gis.openAnalyze') }}</ElDropdownItem>
          <ElDropdownItem command="undo" divided :disabled="!canUndo">{{
            $t('pages.gis.undo')
          }}</ElDropdownItem>
          <ElDropdownItem command="redo" :disabled="!canRedo">{{
            $t('pages.gis.redo')
          }}</ElDropdownItem>
          <ElDropdownItem command="locate">{{ $t('pages.gis.locateMe') }}</ElDropdownItem>
          <ElDropdownItem command="fit" :disabled="!hasFeatures && !hasOverlays">
            {{ $t('pages.gis.fitAll') }}
          </ElDropdownItem>
          <ElDropdownItem command="snapshot">{{ $t('pages.gis.snapshot') }}</ElDropdownItem>
          <ElDropdownItem command="export">{{ $t('pages.gis.exportJson') }}</ElDropdownItem>
          <ElDropdownItem command="import">{{ $t('pages.gis.importJson') }}</ElDropdownItem>
          <ElDropdownItem command="buffer" :disabled="!hasSelection">
            {{ $t('pages.gis.bufferSelected') }}
          </ElDropdownItem>
          <ElDropdownItem command="newScene">{{ $t('pages.gis.newScene') }}</ElDropdownItem>
          <ElDropdownItem
            v-if="loadedSceneId != null && hasPerm('gis:scene:remove')"
            command="removeScene"
            :disabled="!canSaveScene"
          >
            {{ $t('pages.gis.deleteScene') }}
          </ElDropdownItem>
          <ElDropdownItem command="clear" divided :disabled="!hasFeatures">
            {{ $t('pages.gis.featClear') }}
          </ElDropdownItem>
        </ElDropdownMenu>
      </template>
    </ElDropdown>
    <button
      type="button"
      class="gis-tool"
      :class="{ 'is-on': panelOpen }"
      :aria-expanded="panelOpen"
      :title="$t('pages.gis.openLayers')"
      :aria-label="$t('pages.gis.openLayers')"
      @click="emit('toggle')"
    >
      <ArtSvgIcon icon="ri:stack-line" />
    </button>
  </div>
</template>

<script setup lang="ts">
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'

  import { computed } from 'vue'
  import type { GisDrawTool } from '@/gis/types'
  import type { GisId } from '../../../api'
  import { capTool } from '../composables/useWorkspaceTools'
  import { hasPerm } from '@/utils/permission'
  const props = defineProps<{
    tool: GisDrawTool
    canUndo: boolean
    canRedo: boolean
    panelOpen: boolean
    mobileToolsOpen: boolean
    heatmapOn: boolean
    trackModuleOn: boolean
    trackHeatOn: boolean
    clusterOn: boolean
    overviewOn: boolean
    hasFeatures: boolean
    hasOverlays: boolean
    hasSelection: boolean
    loadedSceneId?: GisId
    canSaveScene: boolean
  }>()
  const emit = defineEmits<{
    tool: [item: GisDrawTool]
    command: [key: string | number]
    toggle: []
  }>()
  const primaryTools: GisDrawTool[] = ['pan', 'select', 'point', 'line', 'polygon']
  const extraTools: GisDrawTool[] = ['circle', 'rect', 'text', 'measureLength', 'measureArea']
  const toolIcons: Record<string, string> = {
    pan: 'ri:drag-move-line',
    select: 'ri:cursor-line',
    point: 'ri:map-pin-2-line',
    line: 'ri:guide-line',
    polygon: 'ri:shape-line'
  }

  const moreToolsOn = computed(
    () =>
      extraTools.includes(props.tool) ||
      props.heatmapOn ||
      props.trackHeatOn ||
      props.clusterOn ||
      props.overviewOn
  )
</script>

<style scoped lang="scss">
  .gis-hud.gis-hud-rail {
    top: var(--gis-hud-top-h, 72px);
    left: 12px;
    flex-direction: column;
    padding: 6px;
  }

  .gis-tool {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    padding: 0;
    color: var(--el-text-color-regular);
    cursor: pointer;
    background: transparent;
    border: 0;
    border-radius: 8px;
  }

  .gis-tool:hover,
  .gis-tool.is-on {
    color: var(--art-primary-text, var(--el-color-primary));
    background: var(--el-color-primary-light-9);
  }

  @media (width <= 768px) {
    .gis-hud-rail.is-mobile-collapsed {
      display: none;
    }

    .gis-hud.gis-hud-rail {
      top: calc(var(--gis-hud-top-h, 166px) + 36px);
      left: 10px;
      z-index: 12;
      max-height: calc(100% - var(--gis-hud-top-h, 166px) - 88px);
      overflow-y: auto;

      .gis-tool {
        flex-shrink: 0;
      }
    }
  }
</style>
