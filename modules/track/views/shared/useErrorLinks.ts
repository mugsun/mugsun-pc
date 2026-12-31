import { computed, h, ref, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { ElButton } from 'element-plus'
import type { TrackErrorDetailRow, TrackId } from '@/api/track'
import { hasPerm } from '@/utils/permission'

export function useErrorLinks(appKey: Ref<string>) {
  const { t } = useI18n()
  const router = useRouter()
  const canReplay = computed(() => hasPerm('sys:track-replay:view'))
  const canViewUser = computed(() => hasPerm('sys:track-user:list'))
  const replayVisible = ref(false)
  const replaySessionId = ref('')
  const replayAppKey = ref('')
  const errorTs = ref<number>()

  function openReplay(
    sessionId: string | null | undefined,
    time?: number | string | null,
    key?: string
  ) {
    if (!canReplay.value || !sessionId?.trim()) return
    replayAppKey.value = key?.trim() || appKey.value
    replaySessionId.value = sessionId.trim()
    errorTs.value =
      time != null && String(time).trim() !== '' && Number.isFinite(Number(time))
        ? Number(time)
        : undefined
    replayVisible.value = true
  }

  function hasIdentity(distinctId?: string | null, userId?: TrackId | null) {
    return !!distinctId?.trim() || /^\d+$/.test(String(userId ?? '').trim())
  }

  function openUser(distinctId?: string | null, key?: string, userId?: TrackId | null) {
    if (!canViewUser.value || !hasIdentity(distinctId, userId)) return
    const visitor = distinctId?.trim()
    const uid = String(userId ?? '').trim()
    const query = {
      appKey: key?.trim() || appKey.value,
      ...(visitor ? { distinctId: visitor } : {}),
      ...(uid ? { userId: uid } : {})
    }
    return router.push({ path: '/track/user', query })
  }

  function eventActions(row: TrackErrorDetailRow) {
    const link = (label: string, action: () => void) =>
      h(
        ElButton,
        {
          'data-gate-action': 'query',
          link: true,
          type: 'primary',
          size: 'small',
          onClick: (event: MouseEvent) => {
            event.stopPropagation()
            action()
          }
        },
        () => label
      )
    return h('div', { style: { display: 'flex', flexWrap: 'wrap', rowGap: '4px' } }, [
      canViewUser.value &&
        row.distinctId?.trim() &&
        link(t('pages.track.cohort.timeline'), () => openUser(row.distinctId, row.appKey)),
      canReplay.value &&
        row.sessionId?.trim() &&
        link(t('pages.track.shared.replay'), () => openReplay(row.sessionId, row.time, row.appKey))
    ])
  }

  return {
    canReplay,
    canViewUser,
    hasIdentity,
    replayVisible,
    replaySessionId,
    replayAppKey,
    errorTs,
    openReplay,
    openUser,
    eventActions
  }
}
