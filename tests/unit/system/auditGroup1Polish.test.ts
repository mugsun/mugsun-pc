import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import zh from '@/locales/langs/zh.json'
import en from '@/locales/langs/en.json'

const ROOT = resolve(__dirname, '../../..')
const readSrc = (rel: string) => readFileSync(resolve(ROOT, rel), 'utf-8')

function sumElTableColumnWidths(tableMarkup: string): number {
  let total = 0
  for (const m of tableMarkup.matchAll(/<ElTableColumn\b[^>]*>/g)) {
    const w = m[0].match(/\b(?:min-)?width="(\d+)"/)
    expect(w, m[0]).not.toBeNull()
    total += Number(w![1])
  }
  return total
}

function sumVisibleColumnsFactoryWidths(src: string): number {
  const start = src.indexOf('columnsFactory: () => [')
  if (start < 0) return 0
  let depth = 0
  let end = -1
  for (let i = src.indexOf('[', start); i < src.length; i++) {
    if (src[i] === '[') depth++
    else if (src[i] === ']') {
      depth--
      if (depth === 0) {
        end = i + 1
        break
      }
    }
  }
  if (end < 0) return 0
  const body = src.slice(src.indexOf('[', start) + 1, end - 1)
  let total = 0
  let objDepth = 0
  let objStart = -1
  for (let i = 0; i < body.length; i++) {
    const ch = body[i]
    if (ch === '{') {
      if (objDepth === 0) objStart = i
      objDepth++
    } else if (ch === '}') {
      objDepth--
      if (objDepth === 0 && objStart >= 0) {
        const chunk = body.slice(objStart, i + 1)
        if (!/\bchecked:\s*false\b/.test(chunk) && !/\bvisible:\s*false\b/.test(chunk)) {
          const w = chunk.match(/\b(?:minWidth|width):\s*(\d+)/)
          expect(w, chunk).not.toBeNull()
          total += Number(w![1])
        }
        objStart = -1
      }
    }
  }
  return total
}

function tableWidth(src: string, index = 0): number {
  const tables = [...src.matchAll(/<(ElTable|ArtTable)\b[\s\S]*?<\/\1>/g)]
  const table = tables[index]?.[0]
  expect(table, `缺少第 ${index + 1} 张表格`).toBeTruthy()
  const width = table.includes(':columns="columns"')
    ? sumVisibleColumnsFactoryWidths(src)
    : sumElTableColumnWidths(table)
  expect(width).toBeGreaterThan(0)
  return width
}

const textOf = (msgs: unknown, key: string): unknown =>
  key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], msgs)

describe('Group 1 系统管理 16 页精修与 1280px 视口守卫', () => {
  it('#32 message: 首帧 loading=true + onActivated 刷新 + 无未读禁用全部已读与防重入', () => {
    const src = readSrc('src/views/system/message/index.vue')
    expect(src).toContain('const loading = ref(true)')
    expect(src).toContain('onActivated(')
    expect(src).toContain('const readingAll = ref(false)')
    expect(src).toContain('pages.system.message.noUnreadTip')
    expect(src).toMatch(/messageStore\.unreadCount\s*<=\s*0\s*&&\s*!rows\.value\.some/)
    expect(src).toMatch(/:disabled="readingAll \|\| noUnread"/)
    expect(src).toContain('if (readingAll.value || noUnread.value) return')
  })

  it('#36 notify-channel: 内置三渠道齐备隐藏新增、无可删行隐藏批删、区分新增/编辑凭据占位符', () => {
    const src = readSrc('src/views/system/notify-channel/index.vue')
    expect(src).toContain("const BUILTIN_CHANNELS = ['in_app', 'mail', 'sms'] as const")
    expect(src).toContain('v-if="showAddBtn"')
    expect(src).toContain('v-if="hasDeletableRows"')
    expect(src).toContain('pages.system.notifyChannel.credentialAddPlaceholder')
    expect(src).toContain('pages.system.notifyChannel.secretPlaceholder')
    expect(src).toContain('const loading = ref(true)')
  })

  it('#38 help-doc: 左右双表收敛为编辑+ArtButtonMore 适配 1280/1440，批删按勾选态禁用', () => {
    const src = readSrc('src/views/system/help-doc/index.vue')
    expect(src).toContain(':disabled="!selectedCatalog || !selectedDocs.length"')
    expect(src).toContain('ArtButtonMore')
    expect(tableWidth(src, 0)).toBeLessThanOrEqual(350)
    expect(tableWidth(src, 1)).toBeLessThanOrEqual(510)
  })

  it('#40 feedback / #46 online / #47 client / #48 job: 表格列宽 <= 960px，job 空值统一 —', () => {
    for (const rel of [
      'src/views/system/feedback/index.vue',
      'src/views/system/online/index.vue',
      'src/views/system/client/index.vue',
      'src/views/system/job/index.vue'
    ]) {
      const src = readSrc(rel)
      const width = tableWidth(src)
      expect(width, `${rel} total width=${width}`).toBeGreaterThan(0)
      expect(width, `${rel} total width=${width}`).toBeLessThanOrEqual(960)
    }
    const jobSrc = readSrc('src/views/system/job/index.vue')
    expect(jobSrc).not.toMatch(/formatTableTime\(new Date\(ts\)\.toISOString\(\)\)\s*:\s*'-'/)
    expect(jobSrc).toContain("if (!ts) return '—'")
  })

  it('#43 sms: 列表总宽 <= 960px，弹窗补齐 4 项必填校验（编辑态豁免 secretKey）', () => {
    const listSrc = readSrc('src/views/system/sms/index.vue')
    expect(tableWidth(listSrc)).toBeLessThanOrEqual(960)

    const dlgSrc = readSrc('src/views/system/sms/modules/sms-dialog.vue')
    expect(dlgSrc).toContain("t('pages.system.sms.signatureRequired')")
    expect(dlgSrc).toContain("t('pages.system.sms.templateIdRequired')")
    expect(dlgSrc).toContain("t('pages.system.sms.accessKeyRequired')")
    expect(dlgSrc).toContain("t('pages.system.sms.secretKeyRequired')")
    expect(dlgSrc).toMatch(/secretKey:\s*\n?\s*props\.type === 'add'/)
  })

  it('#49 job-server: 4 个必填校验改为专用 *Required 文案，消除裸字段名红字', () => {
    const src = readSrc('src/views/system/job-server/index.vue')
    expect(src).toContain("t('pages.system.jobServer.nameRequired')")
    expect(src).toContain("t('pages.system.jobServer.serverUrlRequired')")
    expect(src).toContain("t('pages.system.jobServer.appNameRequired')")
    expect(src).toContain("t('pages.system.jobServer.passwordRequired')")
  })

  it('#41 attach / #51 login-log / #52 log / #53 api-log / #54 error-log / #55 usual-log / #56 data-audit: 可见列总宽 <= 960px', () => {
    const pages = [
      'src/views/system/attach/index.vue',
      'src/views/system/login-log/index.vue',
      'src/views/system/log/index.vue',
      'src/views/system/api-log/index.vue',
      'src/views/system/error-log/index.vue',
      'src/views/system/usual-log/index.vue',
      'src/views/system/data-audit/index.vue'
    ]
    for (const rel of pages) {
      const src = readSrc(rel)
      const width = sumVisibleColumnsFactoryWidths(src)
      expect(width, `${rel} visible width=${width}`).toBeGreaterThan(0)
      expect(width, `${rel} visible width=${width}`).toBeLessThanOrEqual(960)
    }

    const loginLogSrc = readSrc('src/views/system/login-log/index.vue')
    expect(loginLogSrc).toMatch(/prop:\s*'browser'[\s\S]{0,120}checked:\s*false/)
    expect(loginLogSrc).toMatch(/prop:\s*'os'[\s\S]{0,120}checked:\s*false/)
    expect(loginLogSrc).toMatch(/prop:\s*'device'[\s\S]{0,120}checked:\s*false/)

    const errorLogSrc = readSrc('src/views/system/error-log/index.vue')
    expect(errorLogSrc).toContain('ArtButtonMore')
  })

  it('#56 data-audit: 接入全量 18 个表名映射且单侧快照自动切 line-by-line', () => {
    const src = readSrc('src/views/system/data-audit/index.vue')
    const expectedKeys = [
      'pages.system.dataAudit.bizSysUser',
      'pages.system.dataAudit.bizSysRole',
      'pages.system.dataAudit.bizSysDept',
      'pages.system.dataAudit.bizSysPost',
      'pages.system.dataAudit.bizSysMenu',
      'pages.system.dataAudit.bizSysDict',
      'pages.system.dataAudit.bizSysParam',
      'pages.system.dataAudit.bizSysTenant',
      'pages.system.dataAudit.bizSysTenantPackage',
      'pages.system.dataAudit.bizSysTenantDatasource',
      'pages.system.dataAudit.bizSysApiKey',
      'pages.system.dataAudit.bizSysOauthClient',
      'pages.system.dataAudit.bizSysNotice',
      'pages.system.dataAudit.bizSysMessage',
      'pages.system.dataAudit.bizSysOss',
      'pages.system.dataAudit.bizSysSms',
      'pages.system.dataAudit.bizSysClient',
      'pages.system.dataAudit.bizCustomer'
    ]
    for (const key of expectedKeys) {
      expect(src, `缺少 ${key}`).toContain(key)
      expect(textOf(zh, key)).toBeTruthy()
      expect(textOf(en, key)).toBeTruthy()
    }
    expect(src).toMatch(/hasBothSnapshots/)
    expect(src).toMatch(/narrow\.value\s*\|\|\s*!hasBothSnapshots\(before,\s*after\)/)
  })
})
