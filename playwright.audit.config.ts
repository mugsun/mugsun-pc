import fs from 'node:fs'
import { defineConfig, devices } from '@playwright/test'

/**
 * 全路由真实交互验收与回归配置（无头 Chromium，对接已运行的 :3006 与 :8080）。
 *
 * 环境变量：
 * - SMOKE_BASE_URL：前端基址，默认 http://localhost:3006
 * - AUDIT_ARTIFACT_DIR：视频、关键帧与遥测 JSON 输出目录（不设时不落盘 mp4，适合日常 CI 回归）
 * - AUDIT_COLLECT=1：采证模式，单页异常记录进遥测 JSON 但不中断同组后续页面
 */
const systemChrome = [
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].find((p) => fs.existsSync(p))

export default defineConfig({
  testDir: './e2e-audit',
  timeout: 180_000,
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
