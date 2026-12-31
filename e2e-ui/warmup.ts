/**
 * globalSetup：正式检查前把所有路由打开一遍，让 vite dev server 完成冷编译。
 * 否则第一个组合里个别弹窗组件编译慢，会在等待时间内打不开。
 */
import { chromium, type FullConfig } from '@playwright/test'
import { mockAll, seedSession } from './support/session'

export default async function warmup(config: FullConfig) {
  const baseURL = config.projects[0].use.baseURL as string
  const browser = await chromium.launch(config.projects[0]?.use?.launchOptions)
  const page = await browser.newPage({ baseURL })
  await seedSession(page, 'zh', 'light')
  await mockAll(page)
  await page.goto('/')
  await page.waitForFunction(() => (document.querySelector('#app') as any)?.__vue_app__, null, {
    timeout: 120_000
  })
  const started = Date.now()
  // 直接调用每个路由的懒加载函数：等 import() 完成，dev server 就把页面及其依赖都编译好了。
  // 冷缓存首次访问时 Vite optimizeDeps 可能触发一次页面重载，自动重试一次避免偶发 Execution context destroyed。
  const runWarmup = () =>
    page.evaluate(async () => {
      const router = (document.querySelector('#app') as any).__vue_app__.config.globalProperties
        .$router
      const loaders = router
        .getRoutes()
        .map((r: any) => r.components?.default)
        .filter((c: any) => typeof c === 'function')
      const failed: string[] = []
      for (const r of router.getRoutes()) {
        const load = r.components?.default
        if (typeof load !== 'function') continue
        await Promise.resolve(load()).catch((e: Error) =>
          failed.push(`${r.path}: ${String(e?.message || e).split('\n')[0]}`)
        )
      }
      return { n: loaders.length, failed }
    })
  let result: { n: number; failed: string[] }
  try {
    result = await runWarmup()
  } catch (err) {
    if (!/Execution context was destroyed/i.test(String(err))) throw err
    await page.waitForLoadState('domcontentloaded', { timeout: 30_000 }).catch(() => {})
    await page.waitForFunction(() => (document.querySelector('#app') as any)?.__vue_app__, null, {
      timeout: 120_000
    })
    result = await runWarmup()
  }
  const { n, failed } = result
  if (failed.length) {
    await browser.close()
    // 单个路由组件加载失败（编译错误/模块缺失）直接判失败，不吞掉
    throw new Error(`[warmup] ${failed.length} 个路由组件加载失败：\n  ${failed.join('\n  ')}`)
  }
  console.log(
    `[warmup] ${n} 个路由组件预热完成，用时 ${Math.round((Date.now() - started) / 1000)}s`
  )
  await browser.close()
}
