import type { TrackOverviewData, TrackTrendPoint } from '@/api/track'
import type { LineDataItem } from '@/types/component/chart'

export function overviewCards(cards?: Partial<TrackOverviewData['cards']> | null) {
  return {
    pv: cards?.pv ?? 0,
    uv: cards?.uv ?? 0,
    sessionCount: cards?.sessionCount ?? 0,
    eventCount: cards?.eventCount ?? 0,
    avgSessionDurationMs: cards?.avgSessionDurationMs ?? 0,
    bounceRate: cards?.bounceRate ?? 0,
    settledSessionCount: cards?.settledSessionCount ?? null
  }
}

export function eventsPerSession(cards: ReturnType<typeof overviewCards>) {
  return cards.sessionCount > 0 ? (cards.eventCount / cards.sessionCount).toFixed(2) : null
}

/** 页面排行「平均停留」统一秒级 1 位小数（同列可比，>1s 为主场景；不再 ms/s 混排） */
export const fmtAvgStay = (ms?: number | null): string => {
  if (ms === undefined || ms === null || !Number.isFinite(Number(ms))) return '-'
  return `${(Number(ms) / 1000).toFixed(1)}s`
}

export function trendData(
  list: TrackTrendPoint[],
  formatClock: (time?: number) => string,
  labels: { sessions: string; events: string }
) {
  const byDay = list.some((r) => r.date !== undefined)
  const axis = list.map((r) => (byDay ? String(r.date).slice(5) : formatClock(r.time)))
  const series: LineDataItem[] = [
    { name: 'PV', data: list.map((r) => Number(r.pv ?? 0)), showAreaColor: true },
    {
      name: labels.sessions,
      data: list.map((r) => Number(r.sessionCount ?? 0))
    },
    { name: labels.events, data: list.map((r) => Number(r.eventCount ?? 0)) }
  ]
  if (byDay) {
    series.splice(1, 0, { name: 'UV', data: list.map((r) => Number(r.uv ?? 0)) })
  }
  return { axis, series, empty: series.every((item) => item.data.every((v) => v === 0)) }
}
