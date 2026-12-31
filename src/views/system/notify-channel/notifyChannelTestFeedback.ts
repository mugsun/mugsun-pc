import { ApiStatus } from '@/utils/http/status'
import { describeRequestFailure, type FailureReason } from '../message/requestFailure'

export type ChannelTestTarget = { id: ApiId; name: string }
export type ChannelTestResult =
  { ok: true; channel: ApiEntity<'SysNotifyChannel'> | null } | { ok: false; error: unknown }

export interface ChannelTestFeedback {
  connected: boolean
  durationMs: number
  testedAt: number
  code: number | null
  reason: FailureReason | 'missing' | null
  disabled: boolean
}

/** The HTTP client unwraps successful responses. Report the envelope code, not an inferred HTTP status. */
export function notifyChannelTestFeedback(
  id: ApiId,
  result: ChannelTestResult,
  durationMs: number,
  testedAt: number
): ChannelTestFeedback {
  const timing = { durationMs: Math.max(0, Math.round(durationMs)), testedAt }
  if (!result.ok) {
    return { ...timing, connected: false, disabled: false, ...describeRequestFailure(result.error) }
  }
  const channel = result.channel
  const connected = channel?.id != null && String(channel.id) === String(id)
  return {
    ...timing,
    connected,
    disabled: connected && channel?.status === 0,
    code: ApiStatus.success,
    reason: connected ? null : 'missing'
  }
}
