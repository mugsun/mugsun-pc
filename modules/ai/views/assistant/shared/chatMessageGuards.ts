type SessionId = string | number | null | undefined

export function isUserStoppedMessage(msg: {
  state?: string
  pending?: boolean
  error?: unknown
}): boolean {
  return msg.state === 'cancelled' && !msg.pending && !msg.error
}

export function canWriteBackToSession(
  originSessionId: SessionId,
  currentSessionId: SessionId,
  isCurrentOwner: boolean,
  listHasTarget: boolean
): boolean {
  return (
    originSessionId != null &&
    originSessionId === currentSessionId &&
    isCurrentOwner &&
    listHasTarget
  )
}
