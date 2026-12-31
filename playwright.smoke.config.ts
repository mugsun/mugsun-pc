import fs from 'node:fs'
import { defineConfig, devices } from '@playwright/test'

/**
 * 黄金冒烟 E2E（无头 Chromium，~15-20 秒）：
 * 针对已启动的真实 mugsun-boot(:8080) + mugsun-pc(:3006)，零 mock、不依赖 PowerJob。
 * 验证登录 → /api/auth/ws-ticket（单次无取消）→ WebSocket 真实建连 → /api/auth/refresh 双令牌轮换
 * → 核心页面（工作台/用户管理/代码生成/在线表单）零报错 → 带 Authorization 登出。
 *
 * 用法：pnpm test:smoke（可通过 SMOKE_BASE_URL / SMOKE_USER / SMOKE_PASS / SMOKE_TENANT 覆盖）
 */
const systemChrome = [
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].find((p) => fs.existsSync(p))

export default defineConfig({
  testDir: './e2e-smoke',
  timeout: 45_000,
  expect: { timeout: 10_000 },
  retries: 0,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: process.env.SMOKE_BASE_URL || 'http://localhost:3006',
    headless: true,
    launchOptions: systemChrome && !process.env.CI ? { executablePath: systemChrome } : undefined,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    locale: 'zh-CN',
    viewport: { width: 1440, height: 900 },
    actionTimeout: 10_000
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }]
})
