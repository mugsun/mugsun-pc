export interface TilesetOptions {
  heightOffset: number
  opacity: number
  wireframe: boolean
}

export function normalizeTilesetOptions(
  raw: Partial<TilesetOptions> = {},
  baseHeight = 0
): TilesetOptions {
  const height = raw.heightOffset ?? baseHeight
  const opacity = raw.opacity ?? 1
  return {
    heightOffset: Number.isFinite(height) ? height : 0,
    opacity: Number.isFinite(opacity) ? Math.min(1, Math.max(0, opacity)) : 1,
    wireframe: raw.wireframe === true
  }
}
