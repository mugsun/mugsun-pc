import request from '@/utils/http'

export type HolidayRow = {
  id: ApiId
  holidayDate: string
  holidayYear: number
  holidayName: string
  dayType: string | number
  remark?: string
}

export interface HolidayDayInfo {
  date: string
  dayOfWeek: number
  dayType: 'WORKDAY' | 'WEEKEND' | 'HOLIDAY' | 'ADJUSTED_WORKDAY'
  workday: boolean
  holidayName: string | null
  configured: boolean
}

export function fetchHolidayPage(
  params: ApiPageQuery & { year?: number; name?: string; dayType?: string }
) {
  return request.get<ApiPageResult<HolidayRow>>({ url: '/api/system/holiday/page', params })
}

export function fetchSaveHoliday(data: Partial<HolidayRow>) {
  return request.post<void>({ url: '/api/system/holiday/submit', data, showSuccessMessage: true })
}

export function fetchRemoveHoliday(ids: Array<string | number>) {
  return request.post<void>({
    url: '/api/system/holiday/remove',
    data: ids,
    showSuccessMessage: true
  })
}

export function fetchInitHolidayYear(year: number) {
  return request.post<{ year: number; inserted: number }>({
    url: '/api/system/holiday/init-year',
    params: { year },
    showSuccessMessage: true
  })
}

export function fetchCheckHoliday(date: string) {
  return request.get<HolidayDayInfo>({ url: '/api/system/holiday/check', params: { date } })
}

export function fetchAddWorkdays(start: string, days: number) {
  return request.get<{
    startDate: string
    offset: number
    targetDate: string
    dayInfo: HolidayDayInfo
  }>({
    url: '/api/system/holiday/add-workdays',
    params: { start, days }
  })
}

export function fetchHolidayPresetYears() {
  return request.get<number[]>({ url: '/api/system/holiday/preset-years' })
}
