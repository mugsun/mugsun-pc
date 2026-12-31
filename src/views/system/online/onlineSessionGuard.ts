type Identity = string | number | null

export interface SessionIdentity {
  userId?: Identity
  loginId?: Identity
  sessionId?: Identity
  token?: string | null
  accessToken?: string | null
  username?: string | null
  userName?: string | null
  account?: string | null
  ip?: string | null
}

function identifiers(...values: (Identity | undefined)[]): string[] {
  return values.map((value) => String(value ?? '').trim()).filter(Boolean)
}

function accounts(row: SessionIdentity) {
  return identifiers(row.account, row.username, row.userName)
}

function matches(left: string[], right: string[]) {
  return left.some((value) => right.includes(value))
}

/** 会话列表通常只带 tokenMask，不从掩码猜测令牌。保护本人所有终端，ID 不转数字。 */
export function isCurrentUserSession(
  row: SessionIdentity,
  currentUser?: SessionIdentity | null
): boolean {
  if (!currentUser) return false
  return (
    matches(
      identifiers(row.token, row.accessToken),
      identifiers(currentUser.token, currentUser.accessToken)
    ) ||
    matches(identifiers(row.sessionId), identifiers(currentUser.sessionId)) ||
    matches(
      identifiers(row.userId, row.loginId),
      identifiers(currentUser.userId, currentUser.loginId)
    ) ||
    matches(accounts(row), accounts(currentUser))
  )
}

export function evaluateForceLogoutSelection<T extends SessionIdentity>(
  rows: readonly T[],
  currentUser?: SessionIdentity | null
) {
  const kickable: T[] = []
  const blockedSelf: T[] = []
  for (const row of rows) {
    if (isCurrentUserSession(row, currentUser)) blockedSelf.push(row)
    else kickable.push(row)
  }

  const limit = 5
  const targets = kickable.slice(0, limit).map((row) => {
    const account = accounts(row)[0] ?? row.loginId ?? row.userId ?? '—'
    return String(account) + ' (' + (row.ip?.trim() || '—') + ')'
  })
  if (kickable.length > limit) targets.push('+' + (kickable.length - limit))
  const identified =
    currentUser != null &&
    (accounts(currentUser).length > 0 ||
      identifiers(
        currentUser.userId,
        currentUser.loginId,
        currentUser.sessionId,
        currentUser.token,
        currentUser.accessToken
      ).length > 0)
  return {
    kickable,
    blockedSelf,
    summary: targets.join(' · '),
    canProceed: identified && kickable.length > 0
  }
}
