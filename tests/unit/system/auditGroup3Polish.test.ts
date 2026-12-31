import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { compileStyle, parse } from '@vue/compiler-sfc'
import { createApp, defineComponent, h, nextTick, type App } from 'vue'
import ElementPlus from 'element-plus'
import { createI18n } from 'vue-i18n'
import zh from '@/locales/langs/zh.json'
import en from '@/locales/langs/en.json'

const mockReplayDetail = vi.hoisted(() => vi.fn())

vi.mock('@/api/track', () => ({
  fetchTrackReplayDetail: (...args: unknown[]) => mockReplayDetail(...args)
}))

vi.mock('@/store/modules/user', () => ({
  useUserStore: () => ({ accessToken: '' })
}))

const ROOT = resolve(__dirname, '../../..')
const trackTest = it.skipIf(!existsSync(resolve(ROOT, 'modules/track')))
const gisTest = it.skipIf(!existsSync(resolve(ROOT, 'modules/gis')))
const ReplayEntryButton = Object.values(
  import.meta.glob<import('vue').Component>(
    '../../../modules/track/views/shared/ReplayEntryButton.vue',
    {
      eager: true,
      import: 'default'
    }
  )
)[0]
const { applyCesiumBasemap, flyCesiumTo, scheduleCesiumRender } =
  Object.values(
    import.meta.glob<Record<string, (...args: any[]) => any>>(
      '../../../modules/gis/lib/cesiumMap.ts',
      { eager: true }
    )
  )[0] ?? {}
const read = (rel: string) => readFileSync(resolve(ROOT, rel), 'utf-8')

let mountedApp: App | null = null

afterEach(() => {
  mountedApp?.unmount()
  mountedApp = null
  document.body.innerHTML = ''
  mockReplayDetail.mockReset()
})

function compileSfcStyles(relPath: string): string {
  const { descriptor } = parse(read(relPath))
  return descriptor.styles
    .map((block) => {
      const res = compileStyle({
        source: block.content,
        filename: relPath,
        id: 'data-v-g3',
        scoped: Boolean(block.scoped),
        preprocessLang: block.lang as 'scss' | undefined
      })
      expect(res.errors).toEqual([])
      return res.code
    })
    .join('\n')
}

function sumFactoryColumnWidths(block: string): number {
  let total = 0
  for (const m of block.matchAll(/\b(?:minWidth|width):\s*(\d+)/g)) {
    total += Number(m[1])
  }
  return total
}

async function mountReplayButton(props: { sessionId?: string; enabled?: boolean }) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const i18n = createI18n({ legacy: false, locale: 'zh', messages: { zh, en } })
  const Wrapper = defineComponent({
    setup() {
      return () => h(ReplayEntryButton, props)
    }
  })
  mountedApp = createApp(Wrapper)
  mountedApp.use(ElementPlus).use(i18n)
  mountedApp.mount(host)
  await nextTick()
  await Promise.resolve()
  await nextTick()
  return host
}

describe('Group 3 (track + gis) 根治与防回归守卫', () => {
  trackTest('#76 track/overview: 双表防空态闪现、列宽适配 1280、趋势图重绘', () => {
    const src = read('modules/track/views/overview/index.vue')
    expect(src).toMatch(/const\s+loading\s*=\s*ref\(true\)/)
    expect(src).toMatch(/const\s+pagesLoading\s*=\s*ref\(true\)/)
    expect(src).toContain('v-if="!loading && !pagesLoading"')
    expect(src).toMatch(/track-region-table[\s\S]*?v-if="!loading"/)
    expect(src).toContain('inst.setOption(option, true)')

    // 页面排行 top 模式列宽总和 <= 420px，确保 1280px 12 栅格卡内平均停留完整可见
    const pageRankTable =
      src.match(/data-testid="track-page-rank-table"[\s\S]*?<\/ElTable>/)?.[0] ?? ''
    const topCols =
      pageRankTable.match(/<template v-if="pageRankShown === 'top'">[\s\S]*?<\/template>/)?.[0] ??
      ''
    let topSum = 56 + 120
    for (const m of topCols.matchAll(/\bwidth="(\d+)"/g)) {
      topSum += Number(m[1])
    }
    expect(topSum).toBeLessThanOrEqual(420)
  })

  trackTest('#78 track/event: 390px 取消固定列并收紧列宽，趋势抽屉重绘', () => {
    const src = read('modules/track/views/event/index.vue')
    expect(src).toContain('useWindowSize')
    expect(src).toContain(':columns="displayColumns"')
    expect(src).toMatch(/isNarrow\.value[\s\S]*?fixed:\s*undefined/)
    expect(src).toContain('inst.setOption(option, true)')
  })

  trackTest(
    '#80 track/error + ReplayEntryButton: 未开启回放时不请求 /replay/detail 并展示占位符 —',
    async () => {
      const errSrc = read('modules/track/views/error/index.vue')
      expect(errSrc).toContain('selectedApp')
      expect(errSrc).toContain('replayEnabled')
      expect(errSrc).toContain('enabled: replayEnabled.value')

      const disabledHost = await mountReplayButton({ sessionId: 'sess-1', enabled: false })
      expect(mockReplayDetail).not.toHaveBeenCalled()
      expect(disabledHost.querySelector('.track-replay-empty')?.textContent?.trim()).toBe('—')
      expect(disabledHost.querySelector('button')).toBeNull()

      mountedApp?.unmount()
      mountedApp = null

      mockReplayDetail.mockResolvedValueOnce({ replay: { lastSeq: 2 } })
      const enabledHost = await mountReplayButton({ sessionId: 'sess-2', enabled: true })
      expect(mockReplayDetail).toHaveBeenCalledWith({ sessionId: 'sess-2' })
      expect(enabledHost.querySelector('button')).not.toBeNull()
    }
  )

  trackTest('#81 track/error-issue: 首帧防空态闪现且 1280px 列宽总和 <= 920px', () => {
    const src = read('modules/track/views/error-issue/index.vue')
    expect(src).toMatch(/const\s+initialLoading\s*=\s*ref\(true\)/)
    expect(src).toContain(':loading="tableLoading"')
    const factoryBlock =
      src.match(/columnsFactory:\s*\(\)\s*=>\s*\[[\s\S]*?\]\s*\n\s*\}/)?.[0] ?? ''
    const total = sumFactoryColumnWidths(factoryBlock)
    expect(total).toBeGreaterThan(700)
    expect(total).toBeLessThanOrEqual(920)
  })

  trackTest('#82 track/replay: 禁用 undefined radio 值并收紧 10 列宽总和 <= 920px', () => {
    const src = read('modules/track/views/replay/index.vue')
    expect(src).not.toContain(':value="undefined"')
    expect(src).toContain('value="all"')
    const factoryBlock =
      src.match(/columnsFactory:\s*\(\)\s*=>\s*\[[\s\S]*?\]\s*\n\s*\}/)?.[0] ?? ''
    const total = sumFactoryColumnWidths(factoryBlock)
    expect(total).toBeGreaterThan(700)
    expect(total).toBeLessThanOrEqual(920)
  })

  trackTest('#88 track/app: 应用管理列宽总和 <= 920px 且接入代码片段支持折行与横向滚动', () => {
    const src =
      read('modules/track/views/app/index.vue') +
      read('modules/track/views/app/composables/useAppManagement.ts')
    const crudBlock =
      src.match(
        /useCrud\(\{[\s\S]*?columnsFactory:\s*\(\)\s*=>\s*\[([\s\S]*?)\]\s*\n\s*\}\)/
      )?.[1] ?? ''
    const total = sumFactoryColumnWidths(crudBlock)
    expect(total).toBeGreaterThan(700)
    expect(total).toBeLessThanOrEqual(920)
    expect(src).toMatch(
      /\.track-created-snippet\s*\{[\s\S]*?overflow-x:\s*auto;[\s\S]*?white-space:\s*pre-wrap;/
    )
  })

  gisTest('#89 GIS 工作区底图、渲染泵、DOM 归位及 1280/390 HUD 避让', () => {
    const wsSrc = read('modules/gis/views/workspace/index.vue')
    const { descriptor } = parse(wsSrc)
    const template = descriptor.template?.content ?? ''

    // <div class="gis-query"> 必须位于 overlay tab pane 内部，不得落在 ElTabs 直接子级
    const overlayPane =
      template.match(/<ElTabPane[\s\S]*?name="overlay"[\s\S]*?<\/ElTabPane>/)?.[0] ?? ''
    expect(overlayPane).toContain('class="gis-query"')
    const afterSketch = template.match(/<\/ElTabPane>\s*<div class="gis-query">/) ?? null
    expect(afterSketch).toBeNull()

    // ensureCesium 新建后 applySpec 不得重复调用 applyCesiumBasemap
    expect(wsSrc).toMatch(
      /const created = await ensureCesium\(spec\.view3d\)[\s\S]*?if \(!created\)/
    )
    // ResizeObserver 动态设置 --gis-hud-top-h 并接入 mobile-toggle
    expect(wsSrc).toContain("'--gis-hud-top-h'")
    expect(wsSrc).toContain('hudTopResizeObs')
    expect(wsSrc).toContain('class="gis-mobile-toggle"')
    expect(wsSrc).not.toMatch(/@media\s*\(width\s*<=\s*768px\)\s*\{[\s\S]*?display:\s*contents/)

    const compiledWs = compileSfcStyles('modules/gis/views/workspace/index.vue')
    expect(compiledWs).toContain('var(--gis-hud-top-h, 72px)')
    expect(compiledWs).toContain('filter: brightness(0.78) contrast(1.06) saturate(0.88)')

    // cesiumMap.ts 必须监听 tileLoadProgressEvent 并提供 scheduleCesiumRender 与 lookAt 相机聚焦
    const cesiumSrc = read('modules/gis/lib/cesiumMap.ts')
    expect(cesiumSrc).toContain('tileLoadProgressEvent')
    expect(cesiumSrc).toContain('export function scheduleCesiumRender')
    expect(cesiumSrc).toContain('.then(triggerRender, triggerRender)')
    expect(cesiumSrc).not.toMatch(/requestImage[\s\S]*?\.finally\(/)

    const requestRender = vi.fn()
    const lookAt = vi.fn()
    const lookAtTransform = vi.fn()
    const fakeViewer = {
      isDestroyed: () => false,
      scene: { requestRender, globe: { tilesLoaded: true } },
      camera: { lookAt, lookAtTransform }
    } as any
    const fakeCesium = {
      Cartesian3: { fromDegrees: (lon: number, lat: number, h: number) => ({ lon, lat, h }) },
      Math: { toRadians: (deg: number) => (deg * Math.PI) / 180 },
      HeadingPitchRange: class {
        constructor(
          public heading: number,
          public pitch: number,
          public range: number
        ) {}
      },
      Matrix4: { IDENTITY: 'IDENTITY' }
    } as any

    scheduleCesiumRender(fakeViewer, 2)
    expect(requestRender).toHaveBeenCalled()

    flyCesiumTo(
      fakeCesium,
      fakeViewer,
      { lon: 116.397428, lat: 39.90923, height: 18000, heading: 0, pitch: -55 },
      'xyz'
    )
    expect(lookAt).toHaveBeenCalledTimes(1)
    expect(lookAtTransform).toHaveBeenCalledWith('IDENTITY')
  })

  gisTest('#89 cesiumMap: 瓦片失败时重绘且无未捕获异常', async () => {
    const unhandled: unknown[] = []
    const onUnhandled = (reason: unknown) => {
      unhandled.push(reason)
    }
    process.on('unhandledRejection', onUnhandled)
    try {
      const requestRender = vi.fn()
      const added: any[] = []
      const container = document.createElement('div')
      const fakeViewer = {
        isDestroyed: () => false,
        container,
        scene: { requestRender, globe: { tilesLoaded: true } },
        imageryLayers: {
          removeAll: vi.fn(),
          addImageryProvider: (p: any) => added.push(p)
        }
      } as any
      const fakeCesium = {
        Resource: class {
          constructor(public opts: any) {}
        },
        WebMercatorTilingScheme: class {},
        UrlTemplateImageryProvider: class {
          errorEvent = { addEventListener: vi.fn() }
          requestImage() {
            return Promise.reject(new Error('tile 404'))
          }
        }
      } as any

      applyCesiumBasemap(fakeCesium, fakeViewer, 'xyz', 'vec')
      expect(added.length).toBeGreaterThan(0)
      await expect(added[0].requestImage(0, 0, 1)).rejects.toThrow('tile 404')
      await new Promise((r) => setTimeout(r, 20))
      expect(unhandled).toEqual([])
      expect(requestRender).toHaveBeenCalled()
    } finally {
      process.off('unhandledRejection', onUnhandled)
    }
  })

  gisTest('#90/#94 GIS 窄屏层级、暗色瓦片、滑块配色及拼写检查', () => {
    const shellCss = read('modules/gis/views/gis-shell.css')
    expect(shellCss).toMatch(
      /@media\s*\(width\s*<=\s*768px\)[\s\S]*?\.gis-map-shell \.gis-hud-panel[\s\S]*?z-index:\s*12;/
    )
    expect(shellCss).toMatch(
      /html\.dark \.gis-map-shell \.ol-layer canvas\s*\{[\s\S]*?filter:\s*brightness\(0\.78\)/
    )

    const compiledPlayer = compileSfcStyles('modules/gis/views/lab/PlayerPane.vue')
    expect(compiledPlayer).toMatch(/html\.dark \.gis-lab-play\[data-v-g3\] \.el-slider__button/)

    const analyzeSrc = read('modules/gis/views/analyze/index.vue')
    expect(analyzeSrc).toMatch(/type="textarea"[\s\S]*?spellcheck="false"/)
  })
})
