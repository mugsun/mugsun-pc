import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick, type App } from 'vue'
import { createI18n } from 'vue-i18n'
import { createPinia } from 'pinia'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import ElementPlus from 'element-plus'
import en from '@/locales/langs/en.json'
import RateLimit from '@/views/system/rate-limit/index.vue'

const page = vi.hoisted(() => vi.fn())
vi.mock('@/api/rate-limit', () => ({ fetchRateLimitPage: page }))
vi.mock('@/api/table-column', () => ({ fetchGetTableColumn: async () => null }))
vi.mock('@/locales', () => ({ default: { global: { te: () => false } }, $t: (k: string) => k }))
vi.mock('@/hooks/core/useCommon', () => ({ useCommon: () => ({ scrollToTop: vi.fn() }) }))
vi.mock('@/utils/permission', () => ({ hasPerm: () => false }))
vi.mock('@/components/core/base/art-svg-icon/index.vue', () => ({ default: () => null }))
vi.mock('@/components/core/forms/art-button-more/index.vue', () => ({ default: () => null }))

let app: App | undefined
async function mountRateLimit(onFirstRender?: () => void) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/rules', component: RateLimit }]
  })
  await router.push('/rules')
  app = createApp(RouterView)
    .use(createPinia())
    .use(router)
    .use(createI18n({ legacy: false, locale: 'en', messages: { en } }))
    .use(ElementPlus)
  app.component('ArtSvgIcon', () => null)
  app.directive('perm', {})
  app.directive('ripple', {})
  app.mount(document.body.appendChild(document.createElement('div')))
  // 必须在下一次 Vue 更新之前检查，防止漏掉 useCrud 从 idle 到 loading 的空帧。
  onFirstRender?.()
  await nextTick()
}

afterEach(() => {
  app?.unmount()
  app = undefined
  document.body.replaceChildren()
  page.mockReset()
})

const readSrc = (rel: string) => readFileSync(resolve(process.cwd(), rel), 'utf-8')

function sumTableColumnWidths(tableMarkup: string): number {
  const colRegex = /<ElTableColumn\b[^>]*>/g
  let total = 0
  for (const match of tableMarkup.matchAll(colRegex)) {
    const tag = match[0]
    const w = tag.match(/\b(?:min-width|width)="(\d+)"/)
    if (w) total += Number(w[1])
  }
  return total
}

function checkRateLimitWidths(src: string) {
  const rules = [...src.matchAll(/<ArtTable\b[^>]*>[\s\S]*?<\/ArtTable>/g)]
  const logs = [...src.matchAll(/<ElTable\b[^>]*>[\s\S]*?<\/ElTable>/g)]
  expect(rules).toHaveLength(1)
  expect(rules[0][0]).toContain(':columns="columns"')
  expect(logs).toHaveLength(1)
  expect(logs[0][0]).toContain(':data="logRows"')

  const factory = src.match(/columnsFactory:\s*\(\)\s*=>\s*\[([\s\S]*?)\]/)?.[1]
  const columns = factory?.trim().split(/}\s*,\s*{/) ?? []
  const widths = [
    columns.map((col) => Number(col.match(/\b(?:minWidth|width):\s*(\d+)\s*(?=,|}|$)/)?.[1])),
    [...logs[0][0].matchAll(/<ElTableColumn\b[^>]*>/g)].map(([tag]) =>
      Number(tag.match(/\s(?:min-width|width)="(\d+)"/)?.[1])
    )
  ]
  for (const table of widths) {
    expect(table.length).toBeGreaterThan(0)
    for (const width of table) expect(width).toBeGreaterThan(0)
    const total = table.reduce((sum, width) => sum + width, 0)
    expect(total).toBeGreaterThan(0)
    expect(total).toBeLessThanOrEqual(960)
  }
}

describe('Module 4 system-config pages polish (zero empty flash, 1280px fit, single toast)', () => {
  it('DictTreeView initializes loading=true, catches load errors, and fits 1280px viewport (<= 960px)', () => {
    const src = readSrc('src/views/system/dict/components/DictTreeView.vue')
    expect(src).toMatch(/const\s+loading\s*=\s*ref\(true\)/)
    expect(src).toMatch(/fields\.tag[\s\S]*?width="96"/)
    expect(src).toMatch(/const loadData[\s\S]*?catch\s*\{[\s\S]*?finally\s*\{/)
    const tableBlock = src.match(/<ElTable[\s\S]*?<\/ElTable>/)?.[0] ?? ''
    const totalWidth = sumTableColumnWidths(tableBlock)
    expect(totalWidth).toBeGreaterThan(0)
    expect(totalWidth).toBeLessThanOrEqual(960)
  })

  it('SerialNumber initializes loading=true and keeps formatPlaceholder compact', () => {
    const src = readSrc('src/views/system/serial-number/index.vue')
    expect(src).toMatch(/const\s+loading\s*=\s*ref\(true\)/)
    const zh = JSON.parse(readSrc('src/locales/langs/zh.json'))
    const en = JSON.parse(readSrc('src/locales/langs/en.json'))
    expect(zh.pages.system.serialNumber.formatPlaceholder.length).toBeLessThanOrEqual(24)
    expect(en.pages.system.serialNumber.formatPlaceholder.length).toBeLessThanOrEqual(26)
  })

  it('Region initializes loading=true and clears validation on change as well as blur', () => {
    const src = readSrc('src/views/system/region/index.vue')
    expect(src).toMatch(/const\s+loading\s*=\s*ref\(true\)/)
    expect(src).toMatch(/codeRequired[\s\S]*?trigger:\s*\['blur',\s*'change'\]/)
  })

  it('CryptoDemo suppresses interceptor toast on echo POST to prevent double error toast', () => {
    const src = readSrc('src/views/system/crypto/index.vue')
    expect(src).toMatch(/url:\s*'\/api\/system\/crypto\/echo'[\s\S]*?showErrorMessage:\s*false/)
  })

  it('限流规则首帧和 pending 均显示骨架，成功返回零条后显示业务空态', async () => {
    const pending = Promise.withResolvers<unknown>()
    page.mockReturnValueOnce(pending.promise)
    const loading = () => {
      expect(document.querySelector('.art-table-skeleton[aria-busy="true"]')).toBeTruthy()
      expect(document.body.textContent).not.toContain(en.pages.system.rateLimit.emptyRules)
    }
    await mountRateLimit(loading)
    expect(page).toHaveBeenCalledOnce()
    loading()
    pending.resolve({ records: [], totalRow: 0 })
    await vi.waitFor(() =>
      expect(document.body.textContent).toContain(en.pages.system.rateLimit.emptyRules)
    )
    expect(document.querySelector('.art-table-skeleton')).toBeNull()
  })

  it('限流规则失败时显示错误并可重试', async () => {
    page
      .mockRejectedValueOnce(new Error('rate-offline'))
      .mockResolvedValueOnce({ records: [], totalRow: 0 })
    await mountRateLimit()
    const table = () => document.querySelector('.art-table')?.textContent
    await vi.waitFor(() => expect(table()).toContain('rate-offline'))
    expect(document.querySelector('.art-table-skeleton')).toBeNull()
    document.querySelector<HTMLButtonElement>('.art-table [data-gate-action="query"]')!.click()
    await vi.waitFor(() => expect(table()).toContain(en.pages.system.rateLimit.emptyRules))
    expect(page).toHaveBeenCalledTimes(2)
    expect(table()).not.toContain('rate-offline')
  })

  it('RateLimit rules and logs each have positive column widths and fit 960px', () => {
    checkRateLimitWidths(readSrc('src/views/system/rate-limit/index.vue'))
  })

  it.each([
    ['<ArtTable\n', '<MissingTable\n'],
    ['<ElTable ', '<MissingTable '],
    ['width: 56,', ''],
    ['width="56"', ''],
    ['minWidth: 120', 'minWidth: 0'],
    ['min-width="112"', 'min-width="auto"'],
    // 单列仍远小于上限，但两种表格的总宽分别变为 961px。
    ['width: 56,', 'width: 103,'],
    ['width="56"', 'width="137"']
  ])('RateLimit rejects invalid markup: %s → %s', (from, to) => {
    const src = readSrc('src/views/system/rate-limit/index.vue')
    expect(src).toContain(from)
    expect(() => checkRateLimitWidths(src.replace(from, to))).toThrow()
  })
})
