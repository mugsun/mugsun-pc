import type { CloudLanesOverview, CloudRouteEntry, CloudRoutesOverview } from '@/api/cloud'
import {
  diffFields,
  duplicates,
  isRecord,
  nonBlank,
  unique,
  type ChangeReview,
  type CheckTarget
} from './changeReview'

export interface TrafficDraft {
  rules: unknown[]
  headerFrom: unknown[]
  routes: CloudRouteEntry[]
}

export function trafficDraft(lanes: CloudLanesOverview, routes: CloudRoutesOverview): TrafficDraft {
  return {
    rules: lanes.rules ?? [],
    headerFrom: lanes.headerFrom ?? [],
    routes: routes.routes ?? []
  }
}

export function parseTrafficDraft(value: unknown): TrafficDraft {
  if (
    !isRecord(value) ||
    Object.keys(value).some((key) => !['rules', 'routes', 'headerFrom'].includes(key)) ||
    !Array.isArray(value.rules) ||
    !Array.isArray(value.headerFrom) ||
    !Array.isArray(value.routes) ||
    !value.routes.every(
      (route) => isRecord(route) && Array.isArray(route.predicates) && Array.isArray(route.filters)
    )
  ) {
    throw new Error('traffic')
  }
  return { rules: value.rules, headerFrom: value.headerFrom, routes: value.routes }
}

function paths(route: CloudRouteEntry) {
  const patterns = (route.predicates ?? [])
    .flatMap((predicate) => {
      if (typeof predicate === 'string')
        return predicate.match(/^Path\s*=\s*(.+)/i)?.[1]?.split(',') ?? []
      if (!isRecord(predicate) || String(predicate.name).toLowerCase() !== 'path') return []
      const args = predicate.args
      return Array.isArray(args) || isRecord(args) ? Object.values(args).filter(nonBlank) : []
    })
    .map((path) => path.trim())
    .filter((path) => path.startsWith('/'))
  return patterns.length ? patterns : ['/**']
}

function routeService(route: CloudRouteEntry) {
  const uri = String(route.uri ?? '')
  return uri.match(/^(?:lb:)?(?:lb|https?|wss?):\/\/([^:/?#]+)/i)?.[1] ?? ''
}

function routeIssue(route: CloudRouteEntry, repeated: Set<string>) {
  const id = String(route.id ?? '')
  if (!nonBlank(id) || repeated.has(id)) return 'invalidId'
  if (
    !nonBlank(route.uri) ||
    !/^[a-z][\w+.-]*:\S+$/i.test(route.uri) ||
    (/^(?:lb|https?):/i.test(route.uri) && !routeService(route))
  )
    return 'invalidUri'
  if (route.order != null && !Number.isFinite(Number(route.order))) return 'invalidRule'
  if (
    [...route.predicates, ...route.filters].some(
      (entry) => !nonBlank(entry) && !(isRecord(entry) && nonBlank(entry.name))
    )
  )
    return 'invalidRule'
}

function laneTargets(key: 'rules' | 'headerFrom', rows: unknown[]): CheckTarget[] {
  return rows.map((item, index) => {
    const id = key + '[' + index + ']'
    const valid = nonBlank(item) || (isRecord(item) && Object.keys(item).length > 0)
    return {
      id,
      label: id,
      payload: item,
      issue: valid ? undefined : 'invalidRule',
      skip: valid && isRecord(item) && item.enabled === false
    }
  })
}

export function trafficDiff(
  before: TrafficDraft,
  after: TrafficDraft,
  matrix: CloudLanesOverview['serviceLaneMatrix']
): ChangeReview & {
  services: string[]
  instanceCount: number
  routeIds: string[]
  paths: string[]
} {
  const diff = [
    ...diffFields(before.rules, after.rules, 'rules'),
    ...diffFields(before.headerFrom, after.headerFrom, 'headerFrom')
  ]
  const lanesChanged = diff.length > 0
  const warnings = new Set<string>()
  if (before.rules.length && !after.rules.length) warnings.add('emptyLanes')
  const known = Object.keys(matrix)
  const services = new Set<string>(lanesChanged ? known : [])
  const byName = new Map(known.map((name) => [name.toLowerCase(), name]))
  const routeIds: string[] = []
  const affectedPaths: string[] = []
  const indexRoutes = (rows: CloudRouteEntry[]) =>
    new Map(rows.map((row) => [String(row.id ?? ''), row]))
  const previous = indexRoutes(before.routes)
  const proposed = indexRoutes(after.routes)
  const oldOrder = [...previous.keys()].filter((id) => proposed.has(id))
  const newOrder = [...proposed.keys()].filter((id) => previous.has(id))
  const reordered = new Set(oldOrder.filter((id, index) => newOrder[index] !== id))
  if (reordered.size)
    diff.push({ field: 'routes.order', kind: 'changed', before: oldOrder, after: newOrder })
  for (const id of unique([...previous.keys(), ...proposed.keys()])) {
    const left = previous.get(id)
    const right = proposed.get(id)
    const changes = diffFields(left, right, 'routes[' + id + ']')
    const changed = changes.length > 0 || reordered.has(id)
    if (!changed && !lanesChanged) continue
    diff.push(...changes)
    routeIds.push(id)
    if (!right) warnings.add('deletedRoute')
    for (const row of [left, right]) {
      if (!row) continue
      const patterns = paths(row)
      affectedPaths.push(...patterns)
      if (changed && patterns.some((path) => /[*?]/.test(path))) warnings.add('wildcardRoute')
      const service = routeService(row)
      if (service) services.add(byName.get(service.toLowerCase()) ?? service)
    }
  }
  const repeated = duplicates(after.routes.map((route) => String(route.id ?? '')))
  const targets = [
    ...laneTargets('rules', after.rules),
    ...laneTargets('headerFrom', after.headerFrom),
    ...after.routes.map((route, index) => ({
      id: 'routes[' + index + ']',
      label: 'routes[' + index + '] ' + String(route.id ?? ''),
      payload: route,
      issue: routeIssue(route, repeated)
    }))
  ]
  const instanceCount = [...services].reduce(
    (sum, name) =>
      sum +
      (Object.hasOwn(matrix, name) ? Object.values(matrix[name]).reduce((a, b) => a + b, 0) : 0),
    0
  )
  return {
    diff,
    warnings: [...warnings],
    targets,
    risk: warnings.size
      ? 'high'
      : lanesChanged || diff.some((change) => change.kind !== 'added')
        ? 'medium'
        : 'low',
    services: [...services],
    instanceCount,
    routeIds,
    paths: unique(affectedPaths)
  }
}
