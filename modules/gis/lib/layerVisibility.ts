export function filterLayers<T extends { name?: string; kind?: string }>(
  rows: readonly T[],
  keyword: string
): T[] {
  const query = keyword.trim().toLowerCase()
  return rows.filter(
    (row) => !query || [row.name, row.kind].some((text) => text?.toLowerCase().includes(query))
  )
}

interface Visibility {
  id: string
  visible: boolean
}

export interface LayerSolo {
  id: string
  before: ReadonlyMap<string, boolean>
}

type Action = { all: boolean } | { solo: string } | Visibility

/** Switching solo targets keeps the original snapshot. Manual changes exit solo first. */
export function nextLayerVisibility(
  rows: readonly Visibility[],
  action: Action,
  previous?: LayerSolo
): { visibility: Map<string, boolean>; solo?: LayerSolo } {
  const visibility = new Map(
    rows.map(({ id, visible }) => [id, previous?.before.get(id) ?? visible])
  )
  if ('all' in action) {
    for (const { id } of rows) visibility.set(id, action.all)
  } else if ('solo' in action) {
    if (action.solo !== previous?.id && visibility.has(action.solo)) {
      const solo = { id: action.solo, before: new Map(visibility) }
      for (const { id } of rows) visibility.set(id, id === action.solo)
      return { visibility, solo }
    }
  } else if (visibility.has(action.id)) {
    visibility.set(action.id, action.visible)
  }
  return { visibility }
}
