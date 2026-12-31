import { h } from 'vue'
import { ElTag, ElProgress } from 'element-plus'
import type { ColumnOption } from '@/types/component'
import { assetNeedsPoll } from './kbUploadFile'
import type { RetryRecord, KbAssetItem } from './composables/useKbAssetOps'

export function kbStatusTag(t: (key: string) => string, st = '') {
  const s = (st || '').trim().toLowerCase()
  if (s === 'success') return { type: 'success' as const, label: t('aiKbDetail.statSuccess') }
  if (s === 'failed') return { type: 'danger' as const, label: t('aiKbDetail.statFailed') }
  if (s === 'pending') return { type: 'warning' as const, label: t('aiKbDetail.statPending') }
  if (s === 'keyword') return { type: 'info' as const, label: t('aiKbDetail.statKeyword') }
  return { type: 'info' as const, label: st || t('aiKbDetail.unknown') }
}

export function kbAssetColumns(
  t: (key: string, named?: Record<string, unknown>) => string,
  retryHistory: ReadonlyMap<KbAssetItem['id'], RetryRecord>
): ColumnOption<KbAssetItem>[] {
  return [
    {
      prop: 'fileName',
      label: t('aiKbDetail.colFileName'),
      minWidth: 148,
      fixed: 'left',
      showOverflowTooltip: true
    },
    { prop: 'fileType', label: t('aiKbDetail.colType'), width: 80 },
    {
      prop: 'segmentCount',
      label: t('aiKbDetail.colSegments'),
      width: 90,
      align: 'right',
      headerAlign: 'right',
      className: 'tabular-nums'
    },
    {
      prop: 'vectorStatus',
      label: t('aiKbDetail.colVectorStatus'),
      width: 108,
      showOverflowTooltip: false,
      formatter: (row: KbAssetItem) => {
        const tag = kbStatusTag(t, row.vectorStatus)
        return h(ElTag, { type: tag.type, size: 'small', effect: 'light' }, () => tag.label)
      }
    },
    {
      prop: 'progress',
      label: t('aiKbDetail.colProgress'),
      width: 100,
      showOverflowTooltip: false,
      formatter: (row: KbAssetItem) => {
        const pct = Number.isFinite(row.progress)
          ? Math.max(0, Math.min(100, row.progress ?? 0))
          : 0
        const pending = assetNeedsPoll(row.vectorStatus)
        if (pending) {
          return h(ElProgress, { percentage: pct, strokeWidth: 10 })
        }
        return `${pct}%`
      }
    },
    {
      prop: 'failReason',
      label: t('aiKbDetail.colFailReason'),
      minWidth: 136,
      showOverflowTooltip: true,
      formatter: (row: KbAssetItem) => {
        const reason = String(row.failReason || '').trim()
        const history = retryHistory.get(row.id)
        if (history) {
          const summary = t('c5AiRagOps.asset.history', {
            n: history.attempts,
            time: new Date(history.checkedAt).toLocaleString(),
            result: t(
              history.result === 'failed' ? 'c5AiRagOps.asset.failed' : 'c5AiRagOps.asset.accepted'
            )
          })
          return h('span', { title: summary }, [
            reason,
            h('small', { class: 'retry-history' }, summary)
          ])
        }
        if (!reason) return '—'
        return h(
          'span',
          {
            class: 'kb-fail-reason',
            title: reason
          },
          reason
        )
      }
    }
  ]
}
