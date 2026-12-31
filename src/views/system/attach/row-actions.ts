/**
 * 附件表格操作列（下载 / 删除）
 *
 * 从 index.vue 抽出，便于挂载测试：删除按钮按 sys:file:remove（FileController 同码）
 * 判断，没有权限时不渲染。
 *
 * @module views/system/attach/row-actions
 */

import { h, type VNode } from 'vue'
import { ElButton } from 'element-plus'
import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
import { hasPerm } from '@/utils/permission'
import type { AttachmentRow } from './previewFile'
import CopyUrlButton from './modules/copy-url-button.vue'
import { isSafeUrl } from './filePreflight'

export interface AttachRowActionOptions {
  t: (key: string) => string
  onDownload: (row: AttachmentRow) => void
  onDelete: (row: AttachmentRow) => void
}

export function renderAttachRowActions(row: AttachmentRow, opts: AttachRowActionOptions): VNode {
  return h('div', { class: 'attach-row-actions' }, [
    isSafeUrl(row.url) ? h(CopyUrlButton, { url: row.url, compact: true }) : null,
    h(
      ElButton,
      {
        'data-gate-action': 'export',
        link: true,
        type: 'primary',
        size: 'small',
        onClick: () => opts.onDownload(row)
      },
      () => [
        h(ArtSvgIcon, { icon: 'ri:download-line', class: 'btn-icon' }),
        opts.t('pages.system.attach.downloadBtn')
      ]
    ),
    hasPerm('sys:file:remove')
      ? h(
          ElButton,
          {
            'data-gate-action': 'delete',
            link: true,
            type: 'danger',
            size: 'small',
            class: 'attach-row-delete',
            onClick: () => opts.onDelete(row)
          },
          () => [
            h(ArtSvgIcon, { icon: 'ri:delete-bin-line', class: 'btn-icon' }),
            opts.t('common.delete')
          ]
        )
      : null
  ])
}
