export function passwordPolicy(password: string, confirmation = '') {
  const checks = {
    length: password.length >= 8,
    uppercase: /[A-Z]/.test(password),
    lowercase: /[a-z]/.test(password),
    digit: /\d/.test(password),
    special: /[^A-Za-z0-9\s]/.test(password),
    matches: password.length > 0 && password === confirmation
  }
  // Confirmation is a separate check. Retyping a password cannot make it stronger.
  const kinds = [checks.uppercase, checks.lowercase, checks.digit, checks.special].filter(
    Boolean
  ).length
  const score =
    kinds < 2 ? Math.min(30, password.length * 3) : (checks.length ? 40 : 0) + kinds * 15
  const level =
    score === 100
      ? 'very-strong'
      : score >= 85
        ? 'strong'
        : score >= 45 && kinds >= 2
          ? 'fair'
          : 'weak'
  return { checks, kindCount: kinds, score, level } as const
}

export function isProfileDirty(
  saved: Readonly<Record<string, unknown>>,
  draft: Readonly<Record<string, unknown>>
) {
  return Object.keys(draft).some((key) => !Object.is(saved[key], draft[key]))
}

interface SecurityInfo {
  email?: string | null
  phone?: string | null
  status?: number | string
  needChangePassword?: boolean
}

export function securitySummary(info: SecurityInfo) {
  const phone = !!info.phone?.trim()
  const email = !!info.email?.trim()
  const bound = Number(phone) + Number(email)
  const status =
    String(info.status) === '0' ? 'disabled' : String(info.status) === '1' ? 'active' : 'unknown'
  const level =
    status === 'disabled' || info.needChangePassword || !bound
      ? 'attention'
      : bound === 1
        ? 'partial'
        : 'complete'
  const suggestions = [
    ...(info.needChangePassword ? ['change'] : ['unique']),
    ...(!phone ? ['bindPhone'] : []),
    ...(!email ? ['bindEmail'] : [])
  ]
  return { phone, email, bound, status, level, suggestions } as const
}
