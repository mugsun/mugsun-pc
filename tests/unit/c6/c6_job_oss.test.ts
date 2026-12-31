import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import { describe, expect, it, vi } from 'vitest'
import en from '@/locales/langs/en.json'
import zh from '@/locales/langs/zh.json'
import { explainCron } from '@/views/system/job/cronExplain'
import { durationSparkline, elapsedMs } from '@/views/system/job/durationSparkline'
import {
  classifyFile,
  formatFileSize,
  isSafeUrl,
  preflightFile
} from '@/views/system/attach/filePreflight'
import {
  inferParamType,
  isSensitiveKey,
  maskParamValue,
  validateParamValue
} from '@/views/system/param/paramGuard'
import { inspectSmsConfig, maskCredential } from '@/views/system/sms/smsConfigInspect'
import {
  previewSerialNumber,
  previewSerialNumbers
} from '@/views/system/serial-number/serialPreview'
import {
  hasHolidayConflict,
  holidayStats,
  readHolidayYear
} from '@/views/system/holiday/holidayStats'

describe('cron', () => {
  it.each([
    ['*/5 * * * *', '每 5 分钟', 'Every 5 minutes'],
    ['0 0 8 ? * MON-FRI', '周一至周五', 'Monday–Friday'],
    ['0 0 2 L * ? 2026', '最后一天', 'Last day'],
    ['0 0 8 15W * ?', '工作日', 'Weekday'],
    ['0 0 8 ? * MON#2', '第二个周一', 'second Monday'],
    ['0 0 8 ? * 6L', '最后一个周五', 'Last Friday'],
    ['0 0 8 ? JAN,MAR MON', '3月', 'March'],
    ['@hourly', '每小时', 'Every hour']
  ])('explains %s in both languages', (expr, cn, english) => {
    expect(explainCron(expr, 'zh')).toContain(cn)
    expect(explainCron(expr, 'en')).toContain(english)
  })
  it.each(['', 'v1', '*/0 * * * *', '0 0 25 * * ?', '0 0 0 31 FEB ?', '0 0 0 ? * MON#6'])(
    'rejects invalid fields in %s',
    (expr) => {
      expect(explainCron(expr, 'zh')).toBe(zh.c6JobOss.cron.invalid)
      expect(explainCron(expr, 'en')).toBe(en.c6JobOss.cron.invalid)
    }
  )
})

describe('duration', () => {
  it('uses valid samples in chronological order, including zero', () => {
    expect(durationSparkline([0, -1, 12, NaN, 6], 12, 8)).toEqual({
      points: '0,8 6,0 12,4',
      count: 3,
      min: 0,
      avg: 6,
      max: 12,
      latest: 6
    })
    expect(elapsedMs({ actualTriggerTime: 10, finishedTime: 16 })).toBe(6)
    expect(elapsedMs({ actualTriggerTime: 10, finishedTime: 9 })).toBeUndefined()
    expect(elapsedMs({ actualTriggerTime: 10 })).toBeUndefined()
  })
  it('centres flat lines and single points', () => {
    expect(durationSparkline([], 10, 8)).toBeNull()
    expect(durationSparkline([2], 10, 8)?.points).toBe('5,4')
    expect(durationSparkline([2, 2], 10, 8)?.points).toBe('0,4 10,4')
  })
})

describe('attachments', () => {
  const file = { name: 'v1.png', type: 'image/png', size: 8 }
  it('checks the limit before upload and refuses ambiguous files', () => {
    expect(preflightFile(file, 8)).toMatchObject({ ok: true, kind: 'image' })
    expect(preflightFile(file, 7)).toMatchObject({ ok: false, code: 'size' })
    expect(preflightFile({ ...file, size: 0 })).toMatchObject({ ok: false, code: 'empty' })
    expect(preflightFile({ ...file, name: 'v1' })).toMatchObject({ code: 'extension' })
    expect(preflightFile({ ...file, name: 'v1.EXE' })).toMatchObject({ code: 'blocked' })
    expect(preflightFile({ ...file, name: 'v1.cmd.png' })).toMatchObject({ code: 'blocked' })
    expect(preflightFile({ ...file, type: 'text/html' })).toMatchObject({ code: 'blocked' })
    expect(preflightFile({ ...file, type: 'image/jpeg' })).toMatchObject({ code: 'mime' })
    expect(formatFileSize(1024)).toBe('1 KB')
    expect(formatFileSize(0)).toBe('0 B')
  })
  it.each([
    ['', 'PNG', 'image'],
    ['application/json', '', 'json'],
    ['application/pdf', '', 'pdf'],
    ['text/plain', 'txt', 'text'],
    ['', 'zip', 'other'],
    ['text/html', 'txt', 'other']
  ])('classifies %s %s', (mime, ext, kind) => {
    expect(classifyFile(mime, ext)).toBe(kind)
  })
  it('accepts relative paths and web links only', () => {
    for (const url of ['https://s1', 'http://s1', '/r1', './v1', 'v1/r1'])
      expect(isSafeUrl(url)).toBe(true)
    for (const url of ['javascript:v1', 'data:v1', 'blob:v1', '//s1', '/\\s1', 'ftp://s1', ''])
      expect(isSafeUrl(url)).toBe(false)
  })
})

describe('parameters', () => {
  it('checks the selected kind or infers it from the key and value', () => {
    expect(inferParamType('[]')).toBe('json')
    expect(inferParamType('v1', 'k1.int')).toBe('integer')
    expect(validateParamValue('{"k1":1}', 'json')).toBe(true)
    expect(validateParamValue('{', 'auto')).toBe(false)
    expect(validateParamValue('TRUE', 'boolean')).toBe(true)
    expect(validateParamValue('0', 'boolean')).toBe(false)
    expect(validateParamValue('-12', 'integer')).toBe(true)
    expect(validateParamValue('1.2', 'integer')).toBe(false)
    expect(validateParamValue('v1', 'auto', 'k1.json')).toBe(false)
    expect(validateParamValue('v1', 'text')).toBe(true)
    expect(validateParamValue(' ', 'text')).toBe(false)
  })
  it('masks both sensitive keys and server-flagged values unless revealed', () => {
    for (const key of ['Secret', 'PASSWORD', 'Token', 'Key']) expect(isSensitiveKey(key)).toBe(true)
    expect(isSensitiveKey('k1')).toBe(false)
    const row = { paramKey: 'Key', paramValue: 'v1' }
    expect(maskParamValue(row)).not.toContain('v1')
    expect(maskParamValue(row, true)).toBe('v1')
    expect(maskParamValue({ sensitive: true, paramValue: 'v1' })).not.toContain('v1')
    expect(maskParamValue({ paramKey: 'k1', paramValue: 'v1' })).toBe('v1')
  })
})

describe('SMS configuration', () => {
  const config = {
    category: 'alibaba',
    accessKey: 'k1',
    secretKey: 's1',
    signature: 'v1',
    templateId: 'r1'
  }
  it('checks provider-specific requirements and whitespace', () => {
    expect(inspectSmsConfig(config)).toMatchObject({ complete: true, missingCount: 0 })
    expect(inspectSmsConfig({ ...config, secretKey: ' ' }).missing).toEqual(['secretKey'])
    expect(inspectSmsConfig({ ...config, category: 'huawei' }).missing).toEqual([
      'endpoint',
      'sender'
    ])
    expect(inspectSmsConfig({ ...config, category: 'qiniu' }).missing).toEqual(['templateVar'])
    expect(inspectSmsConfig({ ...config, category: 'yunpian', templateVar: 'v1' }).complete).toBe(
      true
    )
  })
  it('never echoes credentials', () => {
    expect(maskCredential('s1')).not.toContain('s1')
    expect(maskCredential('k1')).not.toContain('k1')
    expect(maskCredential()).toBe('—')
  })
})

describe('serial numbers', () => {
  const date = new Date(2026, 11, 31)
  const rule = { format: 'ORD-[yyyy][mm][dd]-[nnnn]', initNumber: 1, stepRandomRange: 2 }
  it('renders a repeatable preview without consuming the counter', () => {
    expect(previewSerialNumber(rule, date)).toBe('ORD-20261231-0001')
    expect(previewSerialNumbers(rule, date, 3)).toEqual([
      'ORD-20261231-0001',
      'ORD-20261231-0003',
      'ORD-20261231-0005'
    ])
    expect(previewSerialNumbers({ format: '[yy][mm]-[n]', initNumber: 9 }, date, 2)).toEqual([
      '2612-9',
      '2612-10'
    ])
    expect(rule.initNumber).toBe(1)
  })
  it('returns no examples for malformed patterns, invalid dates or counts', () => {
    expect(previewSerialNumbers({ format: 'v1' }, date)).toEqual([])
    expect(previewSerialNumbers(rule, new Date(NaN))).toEqual([])
    expect(previewSerialNumbers(rule, date, 0)).toEqual([])
    expect(previewSerialNumbers({ ...rule, stepRandomRange: 0 }, date)).toEqual([])
  })
})

describe('holiday calendar', () => {
  const day = {
    id: '1',
    holidayYear: 2026,
    holidayName: 'v1',
    holidayDate: '2026-01-01',
    dayType: 'HOLIDAY'
  }
  const work = { ...day, id: '2', holidayDate: '2026-01-03', dayType: 'WORKDAY' }
  it('counts unique valid dates only within the target year', () => {
    expect(
      holidayStats(
        [
          day,
          day,
          work,
          { ...day, holidayDate: '2027-01-01' },
          { ...day, holidayDate: '2026-02-30' }
        ],
        2026
      )
    ).toEqual({ holidays: 1, workdays: 1, total: 2 })
    expect(holidayStats([day], 2027).total).toBe(0)
  })
  it('rejects duplicate creates and edits except the same row', () => {
    expect(hasHolidayConflict([day], day.holidayDate)).toBe(true)
    expect(hasHolidayConflict([day], day.holidayDate, 1)).toBe(false)
    expect(hasHolidayConflict([day, work], work.holidayDate, day.id)).toBe(true)
    expect(hasHolidayConflict([day], work.holidayDate)).toBe(false)
  })
  it('follows a server-side page cap and fails closed on a repeated page', async () => {
    const load = vi.fn(async ({ pageNum }: { pageNum: number }) => ({
      records: [pageNum === 1 ? day : work],
      totalRow: 2
    }))
    expect(await readHolidayYear(2026, load)).toEqual([day, work])
    expect(load).toHaveBeenLastCalledWith({ pageNum: 2, pageSize: 100, year: 2026 })
    await expect(
      readHolidayYear(2026, async () => ({ records: [day], totalRow: 2 }))
    ).rejects.toThrow()
  })
})

const root = resolve(__dirname, '../../../src/views/system')
const source = (file: string) => readFileSync(resolve(root, file), 'utf8')
const modules = ['job', 'job-server', 'oss', 'attach', 'param', 'sms', 'serial-number', 'holiday']

function countUntyped(file: string, code: string) {
  const blocks = file.endsWith('.vue') ? parse(code, { filename: file }).descriptor : undefined
  const scripts = blocks ? [blocks.script?.content, blocks.scriptSetup?.content] : [code]
  let count = 0
  const visit = (node: ts.Node) => {
    if (node.kind === ts.SyntaxKind.AnyKeyword) count++
    ts.forEachChild(node, visit)
  }
  for (const script of scripts)
    if (script)
      visit(ts.createSourceFile(file, script, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS))
  return count
}

describe('module invariants', () => {
  it.each(modules)('checks %s scripts, templates, styles and comments', (name) => {
    const files = readdirSync(resolve(root, name), { recursive: true, encoding: 'utf8' }).filter(
      (file) => /\.(vue|ts)$/.test(file)
    )
    expect(files.length).toBeGreaterThan(0)
    for (const file of files) {
      const code = source(name + '/' + file)
      expect(countUntyped(file, code), file).toBe(0)
      expect(code, file).not.toMatch(/#[0-9a-fA-F]{3,8}/)
      expect(code, file).not.toMatch(/v[-]html\b|Math\s*\.\s*random\s*\(/)
    }
  })
  it('preserves job confirmations and the shared URL copy guard', () => {
    expect(source('job/index.vue').trimEnd().split('\n').length).toBeLessThan(600)
    expect(source('job/index.vue')).toContain('confirmDangerAction')
    expect(source('job-server/index.vue')).toMatch(
      /acting\.value = true[\s\S]*?await confirmDangerAction[\s\S]*?finally[\s\S]*?acting\.value = false/
    )
    expect(source('oss/index.vue')).toContain('row.ossDomain')
    expect(source('oss/index.vue')).toContain('CopyUrlButton')
    expect(source('attach/modules/copy-url-button.vue')).toContain('isSafeUrl(props.url)')
  })
  it('guards serial record drawers against stale responses and close/deactivation', () => {
    const src = source('serial-number/index.vue')
    expect(src).toContain('let recordsSeq = 0')
    expect(src).toMatch(/const seq = \+\+recordsSeq[\s\S]*if \(seq !== recordsSeq\) return/)
    expect(src).toMatch(
      /const clearRecords = \(\) => \{[\s\S]*recordsSeq\+\+[\s\S]*records\.value = \[\]/
    )
    expect(src).toMatch(/watch\(\s*recordVisible,\s*\(visible\)/)
  })
  it('stops attachment preview work while inactive and resumes from current rows', () => {
    const src = source('attach/index.vue')
    expect(src).toContain('let isActive = true')
    expect(src).toMatch(/onDeactivated\(\(\) => \{[\s\S]*isActive = false[\s\S]*clearPreviews\(\)/)
    expect(src).toMatch(
      /onActivated\(\(\) => \{[\s\S]*if \(activatedOnce\) loadPreviews\(data\.value\)/
    )
    expect(src).toMatch(/if \(isActive && !signal\.aborted && !thumbnails\.has\(row\.id\)\)/)
    expect(src).toMatch(/watch\(data, \(rows\) => \{[\s\S]*if \(isActive\) loadPreviews\(rows\)/)
  })
  it('keeps sensitive content inside both tracking guards', () => {
    for (const path of [
      'param/index.vue',
      'param/modules/param-dialog.vue',
      'sms/modules/sms-dialog.vue',
      'sms/modules/sms-config-badge.vue'
    ]) {
      expect(source(path), path).toMatch(/<[^>]*class="[^"]*rr-block[^"]*"[^>]*data-track-mask/)
    }
  })
  it('keeps all campaign keys and named placeholders aligned', () => {
    function signature(value: unknown, path = ''): string[] {
      if (typeof value === 'string')
        return [path + (value.match(/\{\w+\}/g) ?? []).sort().join(',')]
      if (!value || typeof value !== 'object') return []
      return Object.entries(value)
        .flatMap(([key, child]) => signature(child, path + '.' + key))
        .sort()
    }
    expect(signature(zh.c6JobOss)).toEqual(signature(en.c6JobOss))
    expect(JSON.stringify(en)).not.toMatch(/\p{Script=Han}/u)
  })
})
