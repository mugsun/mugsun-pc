import { describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h } from 'vue'

const permission = vi.hoisted(() => ({ allowed: true }))
vi.mock('@/utils/permission', () => ({ hasPerm: () => permission.allowed }))
vi.mock('@/components/core/base/art-svg-icon/index.vue', () => ({
  default: { render: () => h('span') }
}))

import WorkspaceToolRail from '../../../modules/gis/views/workspace/components/WorkspaceToolRail.vue'

const passthrough = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h('div', [slots.default?.(), slots.dropdown?.()])
})
const item = defineComponent({
  props: ['command'],
  setup:
    (props, { slots }) =>
    () =>
      h('div', { 'data-command': props.command }, slots.default?.())
})

const props = {
  tool: 'pan' as const,
  canUndo: false,
  canRedo: false,
  panelOpen: false,
  mobileToolsOpen: true,
  heatmapOn: false,
  trackModuleOn: false,
  trackHeatOn: false,
  clusterOn: false,
  overviewOn: false,
  hasFeatures: false,
  hasOverlays: false,
  hasSelection: false,
  loadedSceneId: 's1',
  canSaveScene: true
}

function render(allowed: boolean) {
  permission.allowed = allowed
  const host = document.body.appendChild(document.createElement('div'))
  const app = createApp({ render: () => h(WorkspaceToolRail, props) })
  app.component('ElDropdown', passthrough)
  app.component('ElDropdownMenu', passthrough)
  app.component('ElDropdownItem', item)
  app.config.globalProperties.$t = (key: string) => key
  app.mount(host)
  return { app, host }
}

describe('WorkspaceToolRail 删除场景权限渲染', () => {
  it('有权限显示，无权限省略且不产生非元素根指令警告', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const allowed = render(true)
    expect(allowed.host.querySelector('[data-command="removeScene"]')).not.toBeNull()
    allowed.app.unmount()

    const denied = render(false)
    expect(denied.host.querySelector('[data-command="removeScene"]')).toBeNull()
    expect(warn.mock.calls.flat().join(' ')).not.toContain(
      'Runtime directive used on component with non-element root node'
    )
    denied.app.unmount()
    denied.host.remove()
    warn.mockRestore()
  })
})
