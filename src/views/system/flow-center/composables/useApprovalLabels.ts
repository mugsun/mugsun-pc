import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { approvalStatus, type ApprovalRecord } from './useApprovalTimeline'

export function useApprovalLabels() {
  const { t } = useI18n()
  const STATUS = computed<Record<string, string>>(() => ({
    '0': t('pages.system.flowCenter.statusDraft'),
    '1': t('pages.system.flowCenter.statusApproving'),
    '2': t('pages.system.flowCenter.approved'),
    '3': t('pages.system.flowCenter.statusAutoDone'),
    '4': t('pages.system.flowCenter.statusTerminated'),
    '5': t('pages.system.flowCenter.statusVoided'),
    '6': t('pages.system.flowCenter.statusRevoked'),
    '7': t('pages.system.flowCenter.statusTakenBack'),
    '8': t('pages.system.flowCenter.statusCompleted'),
    '9': t('pages.system.flowCenter.returned'),
    '10': t('pages.system.flowCenter.statusExpired'),
    '11': t('pages.system.flowCenter.statusRetrieved'),
    '12': t('pages.system.flowCenter.statusRestarted'),
    '13': t('pages.system.flowCenter.statusSaved')
  }))
  const statusText = (h: ApprovalRecord): string =>
    STATUS.value[String(h.flowStatus)] || t('pages.system.flowCenter.statusFallback')
  const statusTag = (h: ApprovalRecord) => approvalStatus(h).statusTagType
  const skipText = (s: string): string =>
    ({
      PASS: t('pages.system.flowCenter.pass'),
      REJECT: t('pages.system.flowCenter.reject'),
      NONE: t('pages.system.flowCenter.submit')
    })[s] ||
    s ||
    '-'
  return { statusText, statusTag, skipText }
}
