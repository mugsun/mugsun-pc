/** Empty-state predicates keep zero as a valid measured value. */
export const hasChartData = (values: readonly number[] | null | undefined): boolean =>
  Array.isArray(values) && values.length > 0

export const hasSeriesData = (
  series: readonly { data?: readonly number[] | null }[] | null | undefined
): boolean =>
  Array.isArray(series) && series.length > 0 && series.some((item) => hasChartData(item.data))

/** Monotonic animation generation used to discard callbacks from old props. */
export const createAnimationGeneration = () => {
  let current = 0
  return {
    next: () => ++current,
    isCurrent: (generation: number) => generation === current,
    invalidate: () => {
      current += 1
    }
  }
}
