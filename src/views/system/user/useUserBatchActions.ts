import { onDeactivated, onScopeDispose, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { updateUserStatus } from '@/api/user'
import { useUserStore } from '@/store/modules/user'
import { confirmDangerAction } from '@/utils/ui/confirmDanger'
import { userImpactPreview, wouldDisableSelf, type UserTarget } from './userOrgTreeUtils'

export function useUserImpact() {
  const { t } = useI18n()
  const preview = (users: readonly UserTarget[]) => {
    const { count, names, remaining } = userImpactPreview(users)
    const more = remaining ? t('c6OrgDict.user.more', { count: remaining }) : ''
    return t('c6OrgDict.user.impact', { count, names: names.join(', '), more })
  }

  const confirmChange = (users: readonly UserTarget[], title: string, detail = '') =>
    confirmDangerAction({
      title,
      description: [detail, preview(users)].filter(Boolean).join(' '),
      expectedText:
        users.length === 1 ? users[0].username || String(users[0].id) : String(users.length),
      confirmButtonText: t('common.confirm'),
      cancelButtonText: t('common.cancel')
    })

  // Only single-account endpoints exist. Keep the request rate bounded and report partial failures.
  const applyToUsers = async (
    users: readonly UserTarget[],
    write: (id: ApiId) => Promise<void>,
    active: () => boolean
  ) => {
    const failures: UserTarget[] = []
    for (const user of users) {
      if (!active()) return
      try {
        await write(user.id)
      } catch {
        failures.push(user)
      }
    }
    if (!active()) return
    if (failures.length) {
      ElMessage.warning(t('c6OrgDict.user.failed', { users: preview(failures) }))
    } else {
      ElMessage.success(t('c6OrgDict.user.completed', { count: users.length }))
    }
  }
  return { preview, confirmChange, applyToUsers }
}

export function useUserBatchActions() {
  const { t } = useI18n()
  const store = useUserStore()
  const { confirmChange, applyToUsers } = useUserImpact()
  const statusBusy = ref(false)
  let generation = 0
  onScopeDispose(() => generation++)
  onDeactivated(() => generation++)

  const blocked = (rows: readonly UserTarget[]) => {
    if (store.getUserInfo.userId == null || wouldDisableSelf(rows, store.getUserInfo.userId, 0)) {
      ElMessage.warning(t('c6OrgDict.user.selfDisable'))
      return true
    }
    return false
  }

  const confirmDisable = async (rows: readonly UserTarget[]) => {
    if (!rows.length || blocked(rows)) return false
    const ok = await confirmChange(rows, t('c6OrgDict.user.disable'))
    return ok && !blocked(rows)
  }

  const changeStatus = async (rows: UserTarget[], status: 0 | 1) => {
    if (statusBusy.value || !rows.length || (status === 0 && blocked(rows))) return false
    const targets = rows.filter((row) => Number(row.status) !== status)
    if (!targets.length) {
      ElMessage.info(t('c6OrgDict.user.unchanged'))
      return false
    }
    const seq = generation
    const operator = store.getUserInfo.userId
    const active = () => seq === generation && store.getUserInfo.userId === operator
    statusBusy.value = true
    try {
      const ok =
        status === 0
          ? await confirmDisable(targets)
          : await confirmChange(targets, t('c6OrgDict.user.enable'))
      if (!ok || !active()) return false
      await applyToUsers(targets, (id) => updateUserStatus(id, status), active)
      return active()
    } finally {
      statusBusy.value = false
    }
  }

  return { changeStatus, confirmDisable, statusBusy }
}
