import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick, reactive, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import ElementPlus, { ElMessage } from 'element-plus'
import en from '@/locales/langs/en.json'
import { readRuntimePalette } from '@/utils/ui/runtimePalette'
import type { WorkspaceMap } from '../../../modules/gis/views/workspace/composables/useWorkspaceMap'

const root = resolve(__dirname, '../../..')
const gis = 'modules/gis/views/workspace'
const cloud = 'modules/cloud/views/overview'
const read = (path: string) => readFileSync(resolve(root, path), 'utf8')
const source = (dir: string, file: string) => read(dir + '/' + file)
const settings = reactive({ isDark: false, systemThemeColor: '' })
vi.mock('@/store/modules/setting', () => ({ useSettingStore: () => settings }))
vi.mock('@/components/core/base/art-svg-icon/index.vue', () => ({ default: () => null }))
vi.mock('@/components/core/others/art-empty-state/index.vue', () => ({ default: () => null }))

// 刷新、条件渲染、表格、抽屉和重放均挂载真实组件，隔离网络请求和 Canvas。
const api = vi.hoisted(() => ({
  fetchCloudOverview: vi.fn(),
  fetchCloudOutboxSummary: vi.fn(),
  replayCloudOutboxEvents: vi.fn(),
  fetchCloudInstanceLoggers: vi.fn(),
  updateCloudInstanceLogger: vi.fn()
}))
vi.mock('@/api/cloud', () => api)
const charts = vi.hoisted(() => ({
  use: vi.fn(),
  init: vi.fn((host: HTMLElement) => ({
    host,
    setOption: vi.fn(),
    resize: vi.fn(),
    dispose: vi.fn()
  }))
}))
vi.mock('echarts/core', () => charts)
const [loadWorkspaceMap] = Object.values(
  import.meta.glob<() => WorkspaceMap>(
    '../../../modules/gis/views/workspace/composables/useWorkspaceMap.ts',
    { import: 'useWorkspaceMap' }
  )
)
const [loadCloud] = Object.values(
  import.meta.glob<Component>('../../../modules/cloud/views/overview/index.vue', {
    import: 'default'
  })
)

const beforeStyle = document.documentElement.getAttribute('style')
afterEach(() => {
  if (beforeStyle === null) document.documentElement.removeAttribute('style')
  else document.documentElement.setAttribute('style', beforeStyle)
  settings.isDark = false
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

function actionTag(file: string, action: string) {
  const tags = read(file).match(/<El(?:Button|DropdownItem)\b(?:[^"'<>]|"[^"]*"|'[^']*')*>/g) ?? []
  const matches = tags.filter((tag) => tag.includes(action))
  expect(matches, action).toHaveLength(1)
  return matches[0]
}

function checkPermission(file: string, action: string, permission: string) {
  expect(actionTag(file, action)).toContain('v-perm="\'' + permission + '\'"')
}

describe('D4b 页面边界与绘图主题', () => {
  for (const [dir, limit, other] of [
    [gis, 750, 'cloud'],
    [cloud, 650, 'gis']
  ] as const) {
    it.skipIf(!existsSync(resolve(root, dir, '../..')))(dir + ' 主壳、依赖方向与色值', () => {
      const shell = source(dir, 'index.vue')
      expect(shell.trimEnd().split(/\r?\n/).length).toBeLessThanOrEqual(limit)
      for (const sub of ['components', 'composables', 'styles']) {
        expect(readdirSync(resolve(root, dir, sub)).length).toBeGreaterThan(0)
      }
      const files = readdirSync(resolve(root, dir), { recursive: true, encoding: 'utf8' }).filter(
        (file) => /\.(?:vue|ts|s?css)$/.test(file)
      )
      for (const file of files) {
        const body = source(dir, file)
        expect(body, file).not.toMatch(/#[\da-f]{3,8}\b|\brgba?\(|getComputedStyle\(|\bany\b/i)
        expect(body, file).not.toContain('modules/' + other + '/')
        expect(body, file).not.toContain('@/api/' + other)
        if (file.startsWith('composables/'))
          expect(body, file).not.toMatch(/from ['"][^'"]+\.vue['"]/)
        if (file.startsWith('components/')) expect(body, file).not.toContain('../index.vue')
      }
    })
  }

  it('主题色转为引擎可用值，拒绝无效色，空主题有明暗兜底', () => {
    const style = document.documentElement.style
    style.setProperty('--el-color-primary', 'rgb(12 34 56)')
    style.setProperty('--art-card-border', 'rgb(255 255 255 / 8%)')
    style.setProperty('--el-color-warning', '#abc')
    style.setProperty('--el-color-danger', 'rgb(999, 10, 10)')
    style.setProperty('--el-bg-color-page', 'var(--missing)')
    const day = readRuntimePalette(false)
    expect(day.primary).toBe('#0c2238')
    expect(day.sketch).toBe(day.primary)
    expect(day.query).toBe('#aabbcc')
    expect(day.border).toBe('rgba(255, 255, 255, 0.08)')
    expect(day.heat).toMatch(/^#[a-f0-9]{6}$/)
    expect(day.backdrop).not.toBe(readRuntimePalette(true).backdrop)
  })

  it.skipIf(!existsSync(resolve(root, 'modules/gis')))(
    'GIS 场景、投影、历史和工具条仍归属于同一工作台',
    () => {
      const shell = source(gis, 'index.vue')
      for (const name of [
        'useWorkspaceMap',
        'useSceneDocument',
        'useSketchHistory',
        'useCesiumViewer',
        'useOpenLayers',
        'useWorkspaceLayers',
        'useSpatialQuery',
        'useWorkspaceTools',
        'useMapSearch'
      ]) {
        expect(shell).toContain(name + '(')
        expect(source(gis, 'composables/' + name + '.ts')).toContain(
          'export function ' + name + '('
        )
      }
      expect(source(gis, 'composables/useSceneDocument.ts')).toContain('Object.freeze(')
      expect(source(gis, 'composables/useWorkspaceTools.ts')).not.toContain('@/api/track')
      const toolbar = source(gis, 'components/WorkspaceToolbar.vue')
      expect(toolbar.match(/:disabled="sceneLoading \|\| loading3d"/g)).toHaveLength(3)
      expect(source(gis, 'styles/workspace.scss')).toMatch(
        /@media \(width <= 768px\)[\s\S]*\.gis-hud-panel\.is-mobile-collapsed\s*\{\s*display: none/
      )
      expect(source(gis, 'components/WorkspaceToolRail.vue')).toContain(
        '.gis-hud-rail.is-mobile-collapsed'
      )
      checkPermission(
        gis + '/components/WorkspaceToolbar.vue',
        '@click="saveScene"',
        'gis:scene:save'
      )
      expect(
        actionTag(gis + '/components/WorkspaceToolRail.vue', 'command="removeScene"')
      ).toContain(`v-if="loadedSceneId != null && hasPerm('gis:scene:remove')"`)
    }
  )

  it.skipIf(!existsSync(resolve(root, 'modules/gis')))(
    'GIS 工作台实时跟随暗色和主题色，停用时暂停订阅，恢复时重新取色',
    async () => {
      const useWorkspaceMap = await loadWorkspaceMap()
      let map!: WorkspaceMap
      const app = createApp({
        setup() {
          map = useWorkspaceMap()
          return () => null
        }
      })
      const html = document.documentElement
      const originalClass = html.getAttribute('class')
      const theme = html.getAttribute('data-theme')
      try {
        html.classList.remove('dark')
        html.removeAttribute('data-theme')
        html.style.setProperty('--el-color-primary', 'rgb(1, 2, 3)')
        app.mount(document.createElement('div'))
        expect(map.palette.value).toMatchObject({ dark: false, sketch: 'rgb(1, 2, 3)' })

        html.classList.add('dark')
        await nextTick()
        expect(map.palette.value.dark).toBe(true)
        html.style.setProperty('--el-color-primary', 'rgb(4 5 6)')
        await nextTick()
        const night = map.palette.value
        expect(night).toMatchObject({ dark: true, sketch: 'rgb(4, 5, 6)' })

        map.runtime.workspaceActive = false
        html.classList.remove('dark')
        await nextTick()
        expect(map.palette.value).toBe(night)
        map.runtime.workspaceActive = true
        expect(map.palette.value.dark).toBe(false)
        html.setAttribute('data-theme', 'dark')
        await nextTick()
        expect(map.palette.value.dark).toBe(true)
      } finally {
        app.unmount()
        if (originalClass === null) html.removeAttribute('class')
        else html.setAttribute('class', originalClass)
        if (theme === null) html.removeAttribute('data-theme')
        else html.setAttribute('data-theme', theme)
      }
    }
  )

  it.skipIf(!existsSync(resolve(root, 'modules/cloud')))(
    'Cloud 复用刷新与实例写入契约，三处写操作仍逐按钮鉴权',
    () => {
      expect(source(cloud, 'index.vue')).toContain('useCloudRefresh(')
      expect(source(cloud, 'components/CloudHealthCharts.vue')).toContain('useRuntimePalette()')
      expect(source(cloud, 'index.vue')).toMatch(/<CloudLoggerDrawer\b[^>]*:stale="stale"/)
      const drawer = source(cloud, 'components/CloudLoggerDrawer.vue')
      expect(drawer).toContain('useInstanceLoggers(() => props.stale)')
      expect(drawer).toContain(':disabled="stale || !!applyingLogger || !changed(')
      const panel = cloud + '/components/CloudOutboxPanel.vue'
      checkPermission(panel, '@click="handleReplayOutbox()"', 'sys:cloud:logger')
      checkPermission(panel, '@click="handleReplayOutbox([', 'sys:cloud:logger')
      checkPermission(
        cloud + '/components/CloudLoggerDrawer.vue',
        '@click="applyLoggerLevel(',
        'sys:cloud:logger'
      )
    }
  )
})

function overview(services: string[]) {
  return {
    serviceCount: services.length,
    instanceCount: services.length,
    healthyCount: services.length,
    reachableCount: services.length,
    degradedCount: 0,
    services: services.map((serviceId) => ({
      serviceId,
      instances: [
        {
          serviceId,
          instanceId: serviceId + '-1',
          healthStatus: 'UP',
          reachable: true,
          lane: 'base',
          host: 'localhost',
          port: 18080,
          metrics: { 'jvm.memory.used': 1048576, 'jvm.memory.max': 4194304 }
        }
      ]
    }))
  }
}

async function mountOverview() {
  const host = document.body.appendChild(document.createElement('div'))
  const app = createApp(await loadCloud())
  app.use(ElementPlus).use(createI18n({ legacy: false, locale: 'en', messages: { en } }))
  app.directive('perm', () => {})
  app.mount(host)
  return () => {
    app.unmount()
    host.remove()
  }
}

describe.skipIf(!loadCloud)('D4b Cloud 总览联动', () => {
  it('核心服务优先，日志携带正确的实例，单条与全部重放各自刷新，过期时保留卡片并禁用日志', async () => {
    vi.spyOn(ElMessage, 'success').mockReturnValue({ close: vi.fn() })
    api.fetchCloudOverview
      .mockResolvedValueOnce(overview(['mugsun-admin', 'mugsun-auth']))
      .mockRejectedValueOnce(new Error('offline'))
    api.fetchCloudOutboxSummary.mockResolvedValue({
      counts: { DEAD: 1 },
      deadEvents: [{ id: 'event-1', topic: 'demo', retryCount: 2 }]
    })
    api.replayCloudOutboxEvents.mockResolvedValue({ replayed: 1 })
    api.fetchCloudInstanceLoggers.mockResolvedValue({
      serviceId: 'mugsun-auth',
      instanceId: 'mugsun-auth-1',
      filter: 'root',
      loggers: [{ name: 'demo.logger', configuredLevel: null, effectiveLevel: 'INFO' }]
    })
    const unmount = await mountOverview()
    const text = en.pages.cloud.overview
    const buttons = (label: string) =>
      Array.from(document.querySelectorAll<HTMLButtonElement>('button')).filter(
        (button) => button.textContent?.trim() === label
      )
    try {
      await vi.waitFor(() => expect(buttons(text.loggersBtn)).toHaveLength(2))
      expect(document.querySelector('.cloud-svc-cell')?.textContent).toContain('mugsun-auth')
      expect(buttons(text.loggersBtn).map((btn) => btn.disabled)).toEqual([false, true])
      expect(document.querySelector('.cloud-kpi-grid')?.textContent).toContain('25.0%')
      buttons(text.outboxReplayOne)[0].click()
      await vi.waitFor(() => expect(api.fetchCloudOutboxSummary).toHaveBeenCalledTimes(2))
      expect(api.replayCloudOutboxEvents).toHaveBeenLastCalledWith(['event-1'])
      buttons(text.outboxReplayAll)[0].click()
      await vi.waitFor(() => expect(api.fetchCloudOutboxSummary).toHaveBeenCalledTimes(3))
      expect(api.replayCloudOutboxEvents).toHaveBeenLastCalledWith(undefined)
      buttons(text.loggersBtn)[0].click()
      await vi.waitFor(() =>
        expect(document.querySelector('.cloud-drawer-body')?.textContent).toContain('demo.logger')
      )
      expect(api.fetchCloudInstanceLoggers).toHaveBeenCalledWith('mugsun-auth', 'mugsun-auth-1', '')
      document.querySelector<HTMLButtonElement>('.cloud-hero-bar__actions button')!.click()
      await vi.waitFor(() =>
        expect(document.querySelector('.cloud-page > .el-alert')?.textContent).toContain('offline')
      )
      expect(buttons(text.loggersBtn).map((btn) => btn.disabled)).toEqual([true, true])
      expect(document.querySelector('.cloud-kpi-grid')?.textContent).toContain('25.0%')
    } finally {
      unmount()
    }
  })

  it('刷新保留实例筛选，过期的 Outbox 失败不能覆盖最新摘要', async () => {
    const data = overview(['mugsun-auth', 'mugsun-system'])
    api.fetchCloudOverview.mockResolvedValue(data)
    let rejectOld!: (error: Error) => void
    api.fetchCloudOutboxSummary
      .mockReturnValueOnce(
        new Promise<never>((_, reject) => {
          rejectOld = reject
        })
      )
      .mockResolvedValueOnce({ counts: { PENDING: 12, DEAD: 0 } })
    const unmount = await mountOverview()
    try {
      const rows = () => document.querySelectorAll('.cloud-svc-cell')
      await vi.waitFor(() => expect(rows()).toHaveLength(2))
      const keyword = document.querySelector<HTMLInputElement>('.cloud-filter-input input')!
      keyword.value = '  SySteM  '
      keyword.dispatchEvent(new Event('input', { bubbles: true }))
      await vi.waitFor(() => expect(rows()).toHaveLength(1))
      document.querySelector<HTMLButtonElement>('.cloud-hero-bar__actions button')!.click()
      await vi.waitFor(() =>
        expect(document.querySelector('.cloud-outbox-actions')?.textContent).toContain(
          'PENDING: 12'
        )
      )
      rejectOld(new Error('old outbox failure'))
      await Promise.resolve()
      await nextTick()
      expect(document.querySelector('.cloud-outbox-healthy')).not.toBeNull()
      expect(document.querySelector('.cloud-page')?.textContent).not.toContain('old outbox failure')
      expect(rows()).toHaveLength(1)
      expect(rows()[0].textContent).toContain('mugsun-system')
      expect(document.querySelectorAll('.cloud-kpi-card')).toHaveLength(5)
    } finally {
      unmount()
    }
  })

  it('换肤重绘，空数据释放两个图表，再次加载时绑定新宿主', async () => {
    const data = overview(['mugsun-system'])
    api.fetchCloudOverview
      .mockResolvedValueOnce(data)
      .mockResolvedValueOnce(overview([]))
      .mockResolvedValueOnce(data)
    api.fetchCloudOutboxSummary.mockResolvedValue({ counts: {} })
    const unmount = await mountOverview()
    const refresh = () =>
      document.querySelector<HTMLButtonElement>('.cloud-hero-bar__actions button')!.click()
    try {
      await vi.waitFor(() => expect(charts.init).toHaveBeenCalledTimes(2))
      const [heap, health] = charts.init.mock.results.map((entry) => entry.value)
      document.documentElement.style.setProperty('--el-color-primary', 'rgb(22, 33, 44)')
      settings.isDark = true
      await nextTick()
      expect(heap.setOption).toHaveBeenLastCalledWith(
        expect.objectContaining({
          series: [
            expect.objectContaining({ itemStyle: expect.objectContaining({ color: '#16212c' }) }),
            expect.anything()
          ]
        })
      )
      expect(charts.init).toHaveBeenCalledTimes(2)
      refresh()
      await vi.waitFor(() => expect(heap.dispose).toHaveBeenCalledOnce())
      expect(health.dispose).toHaveBeenCalledOnce()
      refresh()
      await vi.waitFor(() => expect(charts.init).toHaveBeenCalledTimes(4))
      expect(charts.init.mock.calls[2][0]).not.toBe(charts.init.mock.calls[0][0])
    } finally {
      unmount()
    }
    for (const result of charts.init.mock.results)
      expect(result.value.dispose).toHaveBeenCalledOnce()
  })
})
