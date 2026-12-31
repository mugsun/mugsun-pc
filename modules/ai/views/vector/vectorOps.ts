import type { ConnectionId } from '../datasource/datasourceOps'

// Both connection endpoints use the same result envelope and flat form values.
export {
  isFormSnapshotDirty,
  normalizeTestOutcome,
  type AiTestResult,
  type TestOutcome
} from '../datasource/datasourceOps'

export interface VectorRow {
  id: ConnectionId
  name: string
  builtinFlag?: number
  storeType?: string
  type?: string
  host?: string
  url?: string
  dimensions?: number
  remark?: string
}
