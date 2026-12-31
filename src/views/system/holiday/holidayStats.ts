import type { HolidayRow } from '@/api/holiday'

type CalendarEntry = Pick<HolidayRow, 'holidayDate' | 'dayType'> & Partial<Pick<HolidayRow, 'id'>>

export function holidayStats(rows: readonly CalendarEntry[], year: number) {
  const dates = new Map<string, CalendarEntry['dayType']>()
  for (const row of rows) {
    const raw = typeof row?.holidayDate === 'string' ? row.holidayDate : ''
    const date = raw.slice(0, 10)
    if (!date.startsWith(year + '-') || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue
    const parsed = new Date(date)
    if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) continue
    dates.set(date, row.dayType)
  }
  let holidays = 0
  let workdays = 0
  for (const type of dates.values()) {
    if (type === 'HOLIDAY') holidays++
    if (type === 'WORKDAY' || type === 'ADJUSTED_WORKDAY') workdays++
  }
  return { holidays, workdays, total: dates.size }
}

export function hasHolidayConflict(
  rows: readonly Pick<CalendarEntry, 'id' | 'holidayDate'>[],
  date: string,
  editingId?: HolidayRow['id']
): boolean {
  return (
    !!date &&
    rows.some(
      (row) =>
        typeof row?.holidayDate === 'string' &&
        row.holidayDate.slice(0, 10) === date.slice(0, 10) &&
        (editingId == null || row.id == null || String(row.id) !== String(editingId))
    )
  )
}

type YearPage = { records: HolidayRow[]; totalRow?: number; total?: number }

// 按年取全，不复用带关键字、类型过滤的当前列表。防止服务端限制单页大小或重复响应。
export async function readHolidayYear(
  year: number,
  load: (params: { year: number; pageNum: number; pageSize: number }) => Promise<YearPage>
): Promise<HolidayRow[]> {
  const rows: HolidayRow[] = []
  const seen = new Set<string>()
  for (let pageNum = 1; ; pageNum++) {
    const page = await load({ year, pageNum, pageSize: 100 })
    const total = Number(page.totalRow ?? page.total)
    if (!Number.isSafeInteger(total) || total < 0 || !Array.isArray(page.records)) throw new Error()
    for (const row of page.records) {
      const id = String(row.id)
      if (seen.has(id)) throw new Error()
      seen.add(id)
      rows.push(row)
    }
    if (rows.length >= total) return rows
    if (!page.records.length) throw new Error()
  }
}
