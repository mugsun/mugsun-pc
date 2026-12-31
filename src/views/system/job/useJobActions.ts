import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import { isDangerTextMatch, type confirmDangerAction } from '@/utils/ui/confirmDanger'
import { fetchRunJob, fetchEnableJob, fetchDisableJob, fetchDeleteJob } from '@/api/system-manage'
import type { JobRow, JobTarget } from './useJobEditor'

export function useJobActions(
  snapshot: (row: JobRow) => JobTarget,
  isCurrent: (target: JobTarget) => boolean,
  serverName: (id?: string) => string | undefined,
  loadData: () => Promise<void>
) {
  const { t } = useI18n()
  type Action = 'run' | 'enable' | 'disable' | 'remove'
  const busy = ref(false)

  // 保留命令式调用方的 MessageBox 契约，同样要求逐字确认目标。页面使用统一危险操作弹窗。
  const confirmCommand: typeof confirmDangerAction = async (options) => {
    await ElMessageBox.confirm(
      [
        options.description,
        t('common.dangerConfirm.placeholder', { text: options.expectedText })
      ].join(' · '),
      options.title,
      {
        type: 'warning',
        showInput: true,
        beforeClose(action, instance, done) {
          if (
            action === 'confirm' &&
            !isDangerTextMatch(String(instance.inputValue ?? ''), options.expectedText)
          ) {
            ElMessage.warning(t('common.dangerConfirm.placeholder', { text: options.expectedText }))
            return
          }
          done()
        },
        confirmButtonText: options.confirmButtonText,
        cancelButtonText: t('common.cancel')
      }
    )
    return true
  }

  const changeJob = async (row: JobRow, action: Action, confirm = confirmCommand) => {
    const target = snapshot(row)
    if (busy.value || target.id == null || !isCurrent(target)) return
    busy.value = true
    try {
      const api = {
        run: fetchRunJob,
        enable: fetchEnableJob,
        disable: fetchDisableJob,
        remove: fetchDeleteJob
      }[action]
      const [titleKey, messageKey, buttonKey] = {
        run: ['pages.system.job.runNow', 'pages.system.job.runConfirm', 'runNow'],
        enable: ['c6JobOss.job.resumeTitle', 'c6JobOss.job.resumeConfirm', 'enable'],
        disable: ['pages.system.job.disableTitle', 'pages.system.job.disableConfirm', 'disable'],
        remove: ['pages.system.job.removeTitle', 'pages.system.job.removeConfirm', 'remove']
      }[action]
      const server = serverName(target.serverId)
      const description = t(messageKey, { name: row.jobName, id: target.id })
      const context = t('c6JobOss.job.target', {
        id: target.id,
        server: server || target.serverId || t('c6JobOss.job.defaultServer')
      })
      const confirmed = await confirm({
        title: t(titleKey),
        description: description + ' · ' + context,
        expectedText: row.jobName.trim() || String(target.id),
        confirmButtonText: t('pages.system.job.' + buttonKey),
        cancelButtonText: t('common.cancel')
      })
      if (!confirmed || !isCurrent(target)) return
      await api(target.id, target.serverId)
      if (action !== 'run' && isCurrent(target)) await loadData()
    } catch {
      /* 取消或请求失败时保留列表 */
    } finally {
      busy.value = false
    }
  }

  const run = (row: JobRow, confirm = confirmCommand) => changeJob(row, 'run', confirm)

  return { busy, run, changeJob }
}
