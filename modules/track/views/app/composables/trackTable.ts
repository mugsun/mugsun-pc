import { h } from 'vue'
import { ElTag } from 'element-plus'
import { useI18n } from 'vue-i18n'
import type { TrackPage } from '@/api/track'

export function useEnabledTag() {
  const { t } = useI18n()
  const enabledTag = (v: unknown) =>
    v === 1 || v === true
      ? h(ElTag, { type: 'success', size: 'small' }, () => t('pages.track.shared.enabled'))
      : h(ElTag, { type: 'info', size: 'small' }, () => t('pages.track.shared.disabled'))
  return enabledTag
}

export function adaptTrackPage<T>(resp: TrackPage<T>) {
  return {
    records: resp?.records ?? [],
    total: resp?.totalRow ?? 0,
    current: resp?.pageNumber ?? 1,
    size: resp?.pageSize ?? 20
  }
}
