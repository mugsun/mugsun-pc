import { h, type VNode, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useWindowSize } from '@vueuse/core'
import { ElButton, ElDropdown, ElDropdownItem, ElDropdownMenu } from 'element-plus'
import ArtButtonTable from '@/components/core/forms/art-button-table/index.vue'
import ArtDictTag from '@/components/core/base/art-dict-tag/index.vue'
import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
import { DICT_CODE } from '@/utils/constants'
import { formatTableTime } from '@/utils/date'
import type { ColumnOption } from '@/types/component'
import type { UserRow } from './userOrgTreeUtils'

interface UserActions {
  permissions: () => {
    view: boolean
    grant: boolean
    reset: boolean
    lock: boolean
    manage: boolean
    logs: boolean
    edit: boolean
    remove: boolean
  }
  showPermissions: (row: UserRow) => void
  showUserRole: (row: UserRow) => void
  resetPwd: (row: UserRow) => void
  openLock: (row: UserRow) => void
  toggleLeader: (row: UserRow) => void
  toggleStatus: (row: UserRow) => void
  edit: (row: UserRow) => void
  remove: (row: UserRow) => void
}

export function useUserColumns(selfId: Ref<string>, actions: UserActions) {
  const { t } = useI18n()
  const router = useRouter()
  const { width } = useWindowSize()
  // 表格列工厂（与列持久化共用同一份出厂默认）
  return (): ColumnOption<UserRow>[] => [
    {
      type: 'selection',
      width: 48,
      fixed: width.value <= 768 ? false : 'left',
      selectable: (row: UserRow) => String(row.id) !== selfId.value
    },
    {
      type: 'index',
      width: 64,
      fixed: width.value <= 768 ? false : 'left',
      label: t('table.column.index')
    },
    {
      prop: 'username',
      label: t('pages.system.user.fields.username'),
      width: 140,
      fixed: width.value <= 768 ? false : 'left',
      showOverflowTooltip: true
    },
    {
      prop: 'realName',
      label: t('pages.system.user.fields.realName'),
      minWidth: 110,
      showOverflowTooltip: true,
      formatter: (row: UserRow) => row.realName || '—'
    },
    {
      prop: 'nickname',
      label: t('pages.system.user.fields.nickname'),
      minWidth: 110,
      showOverflowTooltip: true,
      formatter: (row: UserRow) => row.nickname || '—'
    },
    {
      prop: 'code',
      label: t('pages.system.user.fields.code'),
      minWidth: 140,
      className: 'font-mono-code',
      showOverflowTooltip: true,
      formatter: (row: UserRow) => row.code || '—'
    },
    {
      prop: 'sex',
      label: t('pages.system.user.fields.sex'),
      width: 96,
      align: 'center',
      showOverflowTooltip: false,
      formatter: (row: UserRow) => h(ArtDictTag, { code: DICT_CODE.USER_SEX, value: row.sex })
    },
    {
      prop: 'deptName',
      label: t('pages.system.user.fields.dept'),
      minWidth: 124,
      showOverflowTooltip: true,
      formatter: (row: UserRow) => row.deptName || '—'
    },
    {
      prop: 'postName',
      label: t('pages.system.user.fields.post'),
      minWidth: 116,
      showOverflowTooltip: true,
      formatter: (row: UserRow) => row.postName || '—'
    },
    {
      prop: 'leaderName',
      label: t('pages.system.user.fields.leader'),
      minWidth: 110,
      showOverflowTooltip: true,
      formatter: (row: UserRow) => row.leaderName || '—'
    },
    {
      prop: 'isLeader',
      label: t('pages.system.user.fields.isLeader'),
      width: 84,
      align: 'center',
      formatter: (row: UserRow) => (Number(row.isLeader) === 1 ? '✓' : '—')
    },
    {
      prop: 'roleNames',
      label: t('pages.system.user.fields.role'),
      minWidth: 140,
      showOverflowTooltip: true,
      formatter: (row: UserRow) => row.roleNames || '—'
    },
    {
      prop: 'phone',
      label: t('pages.system.user.fields.phone'),
      width: 132,
      className: 'tabular-nums',
      showOverflowTooltip: true,
      formatter: (row: UserRow) => row.phone || '—'
    },
    {
      prop: 'status',
      label: t('pages.system.user.fields.status'),
      width: 100,
      align: 'center',
      showOverflowTooltip: false,
      // 字典运行时驱动状态标签
      formatter: (row: UserRow) => h(ArtDictTag, { code: DICT_CODE.USER_STATUS, value: row.status })
    },
    {
      prop: 'createTime',
      label: t('pages.system.user.fields.createTime'),
      width: 176,
      className: 'tabular-nums',
      formatter: (row: UserRow) => formatTableTime(row.createTime)
    },
    {
      prop: 'operation',
      label: t('pages.system.user.fields.operation'),
      width: 220,
      fixed: width.value <= 768 ? false : 'right',
      // 操作列由 h() 渲染（指令够不到），高频操作外露、低频收进「更多」下拉，释放桌面列宽并避免移动端挤压
      formatter: (row: UserRow) => {
        const isSelf = String(row.id) === selfId.value
        const moreItems: VNode[] = []
        const can = actions.permissions()
        if (can.view) {
          moreItems.push(
            h(ElDropdownItem, { command: 'permissions' }, () =>
              t('pages.system.user.effectiveTitle')
            )
          )
        }
        if (can.grant) {
          moreItems.push(
            h(ElDropdownItem, { command: 'grant' }, () => t('pages.system.user.grant'))
          )
        }
        if (can.reset) {
          moreItems.push(
            h(ElDropdownItem, { command: 'resetPwd' }, () => t('pages.system.user.resetPassword'))
          )
        }
        if (can.lock && !isSelf) {
          moreItems.push(h(ElDropdownItem, { command: 'lock' }, () => t('pages.system.user.lock')))
        }
        if (can.manage) {
          moreItems.push(
            h(ElDropdownItem, { command: 'status' }, () =>
              t(Number(row.status) === 1 ? 'c6OrgDict.user.disable' : 'c6OrgDict.user.enable')
            )
          )
          moreItems.push(
            h(ElDropdownItem, { command: 'toggleLeader' }, () =>
              t(
                row.isLeader === 1 ? 'pages.system.user.unsetLeader' : 'pages.system.user.setLeader'
              )
            )
          )
        }
        if (can.logs) {
          moreItems.push(
            h(ElDropdownItem, { command: 'authLog' }, () => t('pages.system.user.authLog'))
          )
        }
        const onMoreCommand = (cmd: string) => {
          if (cmd === 'permissions') actions.showPermissions(row)
          else if (cmd === 'status') actions.toggleStatus(row)
          else if (cmd === 'grant') actions.showUserRole(row)
          else if (cmd === 'resetPwd') actions.resetPwd(row)
          else if (cmd === 'lock') actions.openLock(row)
          else if (cmd === 'toggleLeader') actions.toggleLeader(row)
          else if (cmd === 'authLog') {
            router.push({
              path: '/system/login-log',
              query: { username: row.username, exact: '1' }
            })
          }
        }
        return h('div', { class: 'user-row-actions' }, [
          can.edit ? h(ArtButtonTable, { type: 'edit', onClick: () => actions.edit(row) }) : null,
          can.remove && !isSelf
            ? h(ArtButtonTable, { type: 'delete', onClick: () => actions.remove(row) })
            : null,
          moreItems.length
            ? h(
                ElDropdown,
                { trigger: 'click', onCommand: onMoreCommand },
                {
                  default: () =>
                    h(
                      ElButton,
                      {
                        link: true,
                        type: 'primary',
                        size: 'small',
                        'data-gate-ignore': 'shell'
                      },
                      () => [
                        t('pages.system.user.more'),
                        h(ArtSvgIcon, { icon: 'ri:arrow-down-s-line', class: 'btn-icon' })
                      ]
                    ),
                  dropdown: () => h(ElDropdownMenu, null, () => moreItems)
                }
              )
            : null
        ])
      }
    }
  ]
}
