import { c6JobOss as en } from '@/locales/langs/en.json'
import { c6JobOss as zh } from '@/locales/langs/zh.json'

type Locale = 'zh' | 'en'
type Field = 'second' | 'minute' | 'hour' | 'day' | 'month' | 'weekday' | 'year'
type Dictionary = typeof en.cron

const macros = new Map([
  ['@YEARLY', '0 0 1 1 *'],
  ['@ANNUALLY', '0 0 1 1 *'],
  ['@MONTHLY', '0 0 1 * *'],
  ['@WEEKLY', '0 0 * * SUN'],
  ['@DAILY', '0 0 * * *'],
  ['@MIDNIGHT', '0 0 * * *'],
  ['@HOURLY', '0 * * * *']
])
const months = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ')
const weekdays = 'SUN MON TUE WED THU FRI SAT'.split(' ')
const bounds: Record<Field, readonly [number, number]> = {
  second: [0, 59],
  minute: [0, 59],
  hour: [0, 23],
  day: [1, 31],
  month: [1, 12],
  weekday: [0, 7],
  year: [1970, 2199]
}

function format(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key]))
}

function describeField(
  field: Field,
  raw: string,
  words: Dictionary,
  quartz: boolean,
  separator: string
): string | undefined {
  const [min, max] = field === 'weekday' && quartz ? [1, 7] : bounds[field]
  const names = field === 'month' ? months : field === 'weekday' ? weekdays : []
  const numberOf = (part: string): number => {
    const named = names.indexOf(part)
    if (named >= 0) return named + min
    const value = /^\d+$/.test(part) ? Number(part) : NaN
    return value >= min && value <= max ? value : NaN
  }
  const label = (n: number) => {
    if (field === 'weekday') return words.days.split(' ')[(n - min) % 7]
    if (field === 'month') return words.months.split(' ')[n - 1]
    return String(n)
  }

  if (raw === '*' || (raw === '?' && (field === 'day' || field === 'weekday'))) return ''
  if (field === 'day') {
    if (raw === 'L') return words.lastDay
    if (raw === 'LW') return words.lastWeekday
    const offset = /^L-(\d+)$/.exec(raw)
    if (offset && +offset[1] > 0 && +offset[1] <= 30)
      return format(words.lastOffset, { n: +offset[1] })
    const nearest = /^(\d+)W$/.exec(raw)
    if (nearest && Number.isFinite(numberOf(nearest[1])))
      return format(words.nearWeekday, { n: +nearest[1] })
  }
  if (field === 'weekday') {
    if (raw === 'L') return label(7)
    const special = /^([A-Z]{3}|\d+)(?:L|#([1-5]))$/.exec(raw)
    if (special && Number.isFinite(numberOf(special[1]))) {
      const day = label(numberOf(special[1]))
      if (!special[2]) return format(words.lastOfMonth, { day })
      return format(words.nthOfMonth, { day, ordinal: words.ordinals.split(' ')[+special[2] - 1] })
    }
  }

  const parts: string[] = []
  for (const item of raw.split(',')) {
    const match = /^(\*|[A-Z]{3}|\d+)(?:-([A-Z]{3}|\d+))?(?:\/(\d+))?$/.exec(item)
    if (!match) return
    const [, start, end, interval] = match
    if (start === '*' && (end || !interval)) return
    const from = start === '*' ? min : numberOf(start)
    const to = end ? numberOf(end) : interval ? max : from
    if (!Number.isFinite(from) || !Number.isFinite(to) || from > to) return
    if (interval && (+interval < 1 || +interval > max - min + 1)) return
    const range =
      from === to ? label(from) : format(words.range, { from: label(from), to: label(to) })
    parts.push(interval ? format(words.step, { range, n: +interval }) : range)
  }
  const n = parts.join(separator)
  if (field === 'day') return format(words.day, { n })
  if (field === 'year') return format(words.year, { n })
  return n
}

function describeTime(raw: string[], labels: string[], words: Dictionary, join: string): string {
  const [s, m, h] = raw
  const [second, minute, hour] = labels
  const fixed = (v: string) => /^\d+$/.test(v)
  const pad = (v: string) => String(+v).padStart(2, '0')
  if (fixed(s) && fixed(m) && fixed(h)) {
    return [pad(h), pad(m), ...(+s ? [pad(s)] : [])].join(':')
  }
  const interval = (v: string, singular: string, plural: string) => {
    const step = /^(?:\*|0+)\/(\d+)$/.exec(v)
    if (v === '*' || (step && +step[1] === 1)) return singular
    return step ? format(plural, { n: +step[1] }) : ''
  }
  const phrases: string[] = []
  // 整点和整分省略零值，非零秒或按秒触发时保留分钟约束。
  if (hour) {
    phrases.push(interval(h, words.everyHour, words.hours) || format(words.atHour, { n: hour }))
  } else if (fixed(m)) {
    phrases.push(words.everyHour)
  }
  if (m === '*') {
    if (fixed(s)) phrases.push(words.everyMinute)
  } else if (+m !== 0 || +s !== 0) {
    phrases.push(
      interval(m, words.everyMinute, words.minutes) || format(words.atMinute, { n: minute })
    )
  }
  if (s === '*') phrases.push(words.everySecond)
  else if (+s !== 0)
    phrases.push(
      interval(s, words.everySecond, words.seconds) || format(words.atSecond, { n: second })
    )
  return phrases.join(join)
}

/** 只解释表达式，不预测触发时间；调度器的校验结果仍为准。 */
export function explainCron(expr: string, locale: Locale): string {
  const words = (locale === 'zh' ? zh : en).cron
  const input = expr.trim().toUpperCase()
  if (!input || input.length > 512) return words.invalid
  const raw = (macros.get(input) ?? input).split(/\s+/)
  if (raw.length === 5) raw.unshift('0')
  if (raw.length !== 6 && raw.length !== 7) return words.invalid
  if (raw[3] === '?' && raw[5] === '?') return words.invalid

  // 六位数字星期有两种约定。带问号时优先 Quartz，含星期 0 时按 Spring。
  const quartz = raw.length === 7 || (raw[3] === '?' && !/\b0\b/.test(raw[5]))
  const fields: Field[] = ['second', 'minute', 'hour', 'day', 'month', 'weekday', 'year']
  const labels: string[] = []
  for (const [index, value] of raw.entries()) {
    const label = describeField(fields[index], value, words, quartz, locale === 'zh' ? '、' : ', ')
    if (label === undefined) return words.invalid
    labels.push(label)
  }
  // 固定月份和日期的明显冲突；年份通配时允许闰日。
  if (/^\d+$/.test(raw[3])) {
    const month = months.indexOf(raw[4]) + 1 || Number(raw[4])
    const year = Number(raw[6]) || 2000
    if (month && +raw[3] > new Date(Date.UTC(year, month, 0)).getUTCDate()) return words.invalid
  }
  const join = locale === 'zh' ? '，' : ', '
  const [, , , day, month, weekday, year] = labels
  const calendar = [year, month, day, weekday].filter(Boolean)
  if (!day && !weekday && raw.slice(0, 3).every((v) => /^\d+$/.test(v)))
    calendar.push(words.everyDay)
  const time = describeTime(raw, labels, words, join)
  const result = [...calendar, time].join(join)
  if (!/(^|[,-])\d/.test(raw[5])) return result
  return result + ' · ' + format(words.weekdayRule, { rule: quartz ? words.quartz : words.spring })
}
