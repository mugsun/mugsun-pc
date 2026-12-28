import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { ref } from 'vue'

const mockLocaleRef = ref<string>('zh')

vi.mock('@/locales', () => ({
  default: {
    global: {
      locale: mockLocaleRef
    }
  },
  $t: (key: string, named?: Record<string, unknown>) => `${key}:${named?.value ?? ''}`
}))

const { useSettingStore } = await import('@/store/modules/setting')
const {
  getActiveLocale,
  getActiveTimeZone,
  getSystemTimeZone,
  isValidTimeZone,
  formatDateTime,
  formatDate,
  formatNumber,
  formatRelativeTime
} = await import('@/utils/intl')
const { formatTableTime, formatTableDate } = await import('@/utils/date')

describe('utils/intl', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    mockLocaleRef.value = 'zh'
    document.documentElement.lang = 'zh-CN'
  })

  afterEach(() => {
    useSettingStore().setTimeZone('')
  })

  describe('getActiveLocale', () => {
    it('按 i18n locale 解析为 BCP 47 标签', () => {
      mockLocaleRef.value = 'zh'
      expect(getActiveLocale()).toBe('zh-CN')

      mockLocaleRef.value = 'en'
      expect(getActiveLocale()).toBe('en-US')

      mockLocaleRef.value = 'en-GB'
      expect(getActiveLocale()).toBe('en-US')
    })

    it('i18n locale 为空时回退 document.documentElement.lang', () => {
      mockLocaleRef.value = ''
      document.documentElement.lang = 'en'
      expect(getActiveLocale()).toBe('en-US')

      document.documentElement.lang = 'zh-CN'
      expect(getActiveLocale()).toBe('zh-CN')
    })
  })

  describe('getActiveTimeZone', () => {
    it('默认为空时回退系统时区', () => {
      const sysTz = getSystemTimeZone()
      expect(isValidTimeZone(sysTz)).toBe(true)
      expect(getActiveTimeZone()).toBe(sysTz)
    })

    it('优先使用 setting store 的合法 timeZone 偏好', () => {
      const setting = useSettingStore()
      setting.setTimeZone('UTC')
      expect(getActiveTimeZone()).toBe('UTC')

      setting.setTimeZone('Asia/Shanghai')
      expect(getActiveTimeZone()).toBe('Asia/Shanghai')
    })

    it('非法时区偏好安全回退系统时区不抛错', () => {
      const setting = useSettingStore()
      setting.setTimeZone('Invalid/Not_A_Zone')
      expect(getActiveTimeZone()).toBe(getSystemTimeZone())
      expect(isValidTimeZone('Invalid/Not_A_Zone')).toBe(false)
      expect(isValidTimeZone('   ')).toBe(false)
    })
  })

  describe('formatDateTime & formatDate', () => {
    const sampleIso = '2026-08-27T20:15:30Z'

    it('空值与非法输入兜底返回 -', () => {
      expect(formatDateTime(undefined)).toBe('-')
      expect(formatDateTime(null)).toBe('-')
      expect(formatDateTime('')).toBe('-')
      expect(formatDateTime('not-a-date')).toBe('-')
      expect(formatDateTime(new Date(NaN))).toBe('-')
      expect(formatDate(undefined)).toBe('-')
      expect(formatDate('bad-date')).toBe('-')
    })

    it('UTC 与 Asia/Shanghai 正确跨日与偏移 8 小时', () => {
      const setting = useSettingStore()
      mockLocaleRef.value = 'en'

      setting.setTimeZone('UTC')
      expect(formatDateTime(sampleIso)).toContain('08/27/2026')
      expect(formatDateTime(sampleIso)).toContain('20:15:30')
      expect(formatDate(sampleIso)).toContain('08/27/2026')

      setting.setTimeZone('Asia/Shanghai')
      expect(formatDateTime(sampleIso)).toContain('08/28/2026')
      expect(formatDateTime(sampleIso)).toContain('04:15:30')
      expect(formatDate(sampleIso)).toContain('08/28/2026')
    })

    it('不同 locale 下输出格式随语言变化', () => {
      const setting = useSettingStore()
      setting.setTimeZone('UTC')

      mockLocaleRef.value = 'zh'
      const zhFormatted = formatDateTime(sampleIso)
      mockLocaleRef.value = 'en'
      const enFormatted = formatDateTime(sampleIso)

      expect(zhFormatted).not.toBe(enFormatted)
      expect(zhFormatted).toContain('2026/08/27')
      expect(enFormatted).toContain('08/27/2026')
    })

    it('支持自定义 options 而不强制附加年月日', () => {
      useSettingStore().setTimeZone('UTC')
      mockLocaleRef.value = 'zh'
      expect(
        formatDateTime(sampleIso, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      ).toBe('20:15')
    })

    it('options 传入非法 timeZone 时安全兜底不抛错', () => {
      useSettingStore().setTimeZone('UTC')
      mockLocaleRef.value = 'zh'
      const out = formatDateTime(sampleIso, {
        timeZone: 'Invalid/Zone',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23'
      })
      expect(out).toBe('20:15')
    })

    it('utils/date 的 formatTableTime / formatTableDate 复用 setting 时区', () => {
      const setting = useSettingStore()
      setting.setTimeZone('UTC')
      expect(formatTableTime(sampleIso)).toBe('2026-08-27 20:15:30')
      expect(formatTableDate(sampleIso)).toBe('2026-08-27')

      setting.setTimeZone('Asia/Shanghai')
      expect(formatTableTime(sampleIso)).toBe('2026-08-28 04:15:30')
      expect(formatTableDate(sampleIso)).toBe('2026-08-28')
    })
  })

  describe('formatNumber', () => {
    it('按当前语言格式化千分位与小数', () => {
      mockLocaleRef.value = 'en'
      expect(formatNumber(1234567.89)).toBe('1,234,567.89')
      expect(formatNumber('1000')).toBe('1,000')
      expect(formatNumber(0)).toBe('0')
      expect(formatNumber(12.3, { minimumFractionDigits: 2, maximumFractionDigits: 2 })).toBe(
        '12.30'
      )
    })

    it('空值或非有限数兜底返回 -', () => {
      expect(formatNumber(undefined)).toBe('-')
      expect(formatNumber(null)).toBe('-')
      expect(formatNumber('')).toBe('-')
      expect(formatNumber(Number.NaN)).toBe('-')
      expect(formatNumber(Number.POSITIVE_INFINITY)).toBe('-')
      expect(formatNumber('abc')).toBe('-')
    })
  })

  describe('formatRelativeTime', () => {
    const base = '2026-08-28T12:00:00Z'

    it('英文与中文下正确格式化相对时间', () => {
      mockLocaleRef.value = 'en'
      expect(formatRelativeTime('2026-08-28T11:57:00Z', base)).toBe('3 minutes ago')
      expect(formatRelativeTime('2026-08-28T14:00:00Z', base)).toBe('in 2 hours')
      expect(formatRelativeTime('2026-08-26T12:00:00Z', base)).toBe('2 days ago')
      expect(formatRelativeTime('2026-08-28T11:59:45Z', base)).toBe('15 seconds ago')
      expect(formatRelativeTime('2026-08-14T12:00:00Z', base)).toBe('2 weeks ago')
      expect(formatRelativeTime('2026-06-28T12:00:00Z', base)).toBe('2 months ago')
      expect(formatRelativeTime('2024-08-28T12:00:00Z', base)).toBe('2 years ago')

      mockLocaleRef.value = 'zh'
      expect(formatRelativeTime('2026-08-28T11:57:00Z', base)).toBe('3分钟前')
      expect(formatRelativeTime('2026-08-28T14:00:00Z', base)).toBe('2小时后')
    })

    it('非法目标或基准时间返回 -', () => {
      expect(formatRelativeTime('not-a-date', base)).toBe('-')
      expect(formatRelativeTime(base, 'not-a-date')).toBe('-')
      expect(formatRelativeTime(null, base)).toBe('-')
    })
  })
})
