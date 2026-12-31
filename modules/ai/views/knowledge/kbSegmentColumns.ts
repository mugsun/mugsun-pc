import { h } from 'vue'
import { ElButton, ElSwitch, ElTag } from 'element-plus'
import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
import type { ColumnOption } from '@/types/component'

/** 改分段内容、启用停用要的权限码，和后端 /segment/submit、/segment/status 查的是同一个 */
export const KB_SEGMENT_EDIT_PERM = 'ai:kb-seg:edit'

/** loadSegs 会过滤无 id 的记录，并补齐正文和启用状态。 */
export type KbSegmentRow = ApiRow<'AiKnowledgeSegment'> & {
  content: string
  enabled: number
}

export interface KbSegmentColumnDeps {
  t: (key: string) => string
  /** 当前账号有没有 KB_SEGMENT_EDIT_PERM；没有就只能看 */
  canEdit: boolean
  statusTag: (status?: string) => {
    type: 'success' | 'danger' | 'warning' | 'info'
    label: string
  }
  onToggle: (row: KbSegmentRow, enabled: boolean) => void
  onEdit: (row: KbSegmentRow) => void
}

/** 分段表格的列。没有编辑权限时启用开关只显示状态、不能点，也没有操作列 */
export function kbSegmentColumns(deps: KbSegmentColumnDeps): ColumnOption<KbSegmentRow>[] {
  const { t, canEdit, statusTag, onToggle, onEdit } = deps
  const cols: ColumnOption<KbSegmentRow>[] = [
    { prop: 'seq', label: '#', width: 64, fixed: 'left', className: 'tabular-nums' },
    { prop: 'content', label: t('aiKbDetail.content'), minWidth: 280, showOverflowTooltip: true },
    {
      prop: 'tokenCount',
      label: 'Tokens',
      width: 96,
      align: 'right',
      headerAlign: 'right',
      className: 'tabular-nums'
    },
    {
      prop: 'vectorStatus',
      label: t('aiKbDetail.colVector'),
      width: 104,
      showOverflowTooltip: false,
      formatter: (row) => {
        const tag = statusTag(row.vectorStatus)
        return h(ElTag, { type: tag.type, size: 'small' }, () => tag.label)
      }
    },
    {
      prop: 'enabled',
      label: t('aiKbDetail.enabled'),
      width: 100,
      showOverflowTooltip: false,
      formatter: (row) =>
        h(ElSwitch, {
          modelValue: row.enabled === 1,
          disabled: !canEdit,
          'onUpdate:modelValue': (v: string | number | boolean) => {
            if (!canEdit) return
            onToggle(row, v === true || v === 1 || v === '1')
          },
          size: 'small'
        })
    }
  ]
  if (canEdit) {
    cols.push({
      prop: 'operation',
      label: t('aiKbDetail.colActions'),
      width: 104,
      fixed: 'right',
      formatter: (row) =>
        h(
          ElButton,
          {
            'data-gate-action': 'edit',
            link: true,
            type: 'primary',
            size: 'small',
            onClick: () => onEdit(row)
          },
          () => [h(ArtSvgIcon, { icon: 'ri:edit-line', class: 'btn-icon' }), t('aiKbDetail.edit')]
        )
    })
  }
  return cols
}
