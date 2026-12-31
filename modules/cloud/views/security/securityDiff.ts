import type { CloudSecurityOverview } from '@/api/cloud'
import {
  diffFields,
  duplicates,
  isRecord,
  nonBlank,
  unique,
  type ChangeReview,
  type CheckTarget
} from '../traffic/changeReview'

export type SecurityDraft = Pick<
  CloudSecurityOverview,
  | 'strictAllowlist'
  | 'mtlsEnabled'
  | 'protectedExactPaths'
  | 'protectedPrefixPaths'
  | 'extraAllowedCallers'
>

export function securityDraft(data: CloudSecurityOverview): SecurityDraft {
  return {
    strictAllowlist: data.strictAllowlist,
    mtlsEnabled: data.mtlsEnabled,
    protectedExactPaths: data.protectedExactPaths ?? [],
    protectedPrefixPaths: data.protectedPrefixPaths ?? [],
    extraAllowedCallers: data.extraAllowedCallers ?? {}
  }
}

function callers(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

export function parseSecurityDraft(value: unknown): SecurityDraft {
  if (
    !isRecord(value) ||
    Object.keys(value).length !== 5 ||
    typeof value.strictAllowlist !== 'boolean' ||
    typeof value.mtlsEnabled !== 'boolean' ||
    !Array.isArray(value.protectedExactPaths) ||
    !Array.isArray(value.protectedPrefixPaths) ||
    !isRecord(value.extraAllowedCallers) ||
    !Object.values(value.extraAllowedCallers).every(callers) ||
    !value.protectedExactPaths.every(
      (row) =>
        isRecord(row) &&
        typeof row.path === 'string' &&
        callers(row.callers) &&
        Object.keys(row).length === 2
    ) ||
    !value.protectedPrefixPaths.every(
      (row) =>
        isRecord(row) &&
        typeof row.prefix === 'string' &&
        callers(row.callers) &&
        Object.keys(row).length === 2
    )
  )
    throw new Error('security')
  return {
    strictAllowlist: value.strictAllowlist,
    mtlsEnabled: value.mtlsEnabled,
    protectedExactPaths: value.protectedExactPaths,
    protectedPrefixPaths: value.protectedPrefixPaths,
    extraAllowedCallers: value.extraAllowedCallers as Record<string, string[]>
  }
}

function rules(policy: SecurityDraft) {
  return [
    ...policy.protectedExactPaths.map((row) => ({
      type: 'protectedExactPaths',
      path: row.path,
      callers: row.callers
    })),
    ...policy.protectedPrefixPaths.map((row) => ({
      type: 'protectedPrefixPaths',
      path: row.prefix,
      callers: row.callers
    })),
    ...Object.entries(policy.extraAllowedCallers).map(([path, callers]) => ({
      type: 'extraAllowedCallers',
      path,
      callers
    }))
  ].map((row) => ({ ...row, id: row.type + '[' + row.path + ']' }))
}

export function securityDiff(
  before: SecurityDraft,
  after: SecurityDraft
): ChangeReview & {
  affectedPaths: string[]
  granted: string[]
  revoked: string[]
} {
  const diff = [
    ...diffFields(before.strictAllowlist, after.strictAllowlist, 'strictAllowlist'),
    ...diffFields(before.mtlsEnabled, after.mtlsEnabled, 'mtlsEnabled')
  ]
  const globalChange = diff.length > 0
  const warnings = new Set<string>()
  if (before.strictAllowlist && !after.strictAllowlist) warnings.add('strictOff')
  if (before.mtlsEnabled && !after.mtlsEnabled) warnings.add('mtlsOff')
  const oldRules = rules(before)
  const newRules = rules(after)
  const previous = new Map(oldRules.map((row) => [row.id, row]))
  const proposed = new Map(newRules.map((row) => [row.id, row]))
  const affectedPaths = new Set<string>()
  const granted: string[] = []
  const revoked: string[] = []
  for (const id of unique([...previous.keys(), ...proposed.keys()])) {
    const left = previous.get(id)
    const right = proposed.get(id)
    const path = (right ?? left)!.path
    const added = (right?.callers ?? []).filter((caller) => !left?.callers.includes(caller))
    const removed = (left?.callers ?? []).filter((caller) => !right?.callers.includes(caller))
    if (globalChange || !left || !right || added.length || removed.length) affectedPaths.add(path)
    if (!left || !right) diff.push(...diffFields(left?.callers, right?.callers, id))
    for (const caller of added) {
      granted.push(id + ' → ' + caller)
      if (caller.includes('*')) warnings.add('wildcardCaller')
      if (left) diff.push(...diffFields(undefined, caller, id + '.callers'))
    }
    for (const caller of removed) {
      revoked.push(id + ' → ' + caller)
      if (right) diff.push(...diffFields(caller, undefined, id + '.callers'))
    }
  }
  const repeated = duplicates(newRules.map((row) => row.id))
  const targets: CheckTarget[] = []
  newRules.forEach((row, index) => {
    const invalidPath =
      !nonBlank(row.path) ||
      (row.type !== 'extraAllowedCallers' && !row.path.startsWith('/')) ||
      /\s/.test(row.path)
    const repeatedCallers = duplicates(row.callers)
    const issue = invalidPath || repeated.has(row.id) ? 'invalidPath' : undefined
    targets.push({ id: 'path:' + index, label: row.id, payload: row, issue })
    row.callers.forEach((caller, pos) => {
      const invalid = !nonBlank(caller) || /\s/.test(caller) || repeatedCallers.has(caller)
      targets.push({
        id: 'caller:' + index + ':' + pos,
        label: row.id + ' → ' + caller,
        payload: { path: row.path, caller },
        issue: issue ?? (invalid ? 'invalidCaller' : undefined)
      })
    })
  })
  return {
    diff,
    targets,
    warnings: [...warnings],
    risk: warnings.size
      ? 'high'
      : diff.some((change) => change.field !== 'strictAllowlist' && change.field !== 'mtlsEnabled')
        ? 'medium'
        : 'low',
    affectedPaths: [...affectedPaths],
    granted,
    revoked
  }
}
