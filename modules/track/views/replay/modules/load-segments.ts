import { fetchTrackReplayData, type TrackReplayDetail } from '@/api/track'
import { assembleReplayBlocks, groupReplayBlocksBySegment } from '../../shared/replayEvents'

type Chunk = Extract<Awaited<ReturnType<typeof fetchTrackReplayData>>, unknown[]>
export interface ReplaySegment {
  events: Chunk
  first: number
  last: number
  skipped: number
  incomplete: boolean
  error: string
}

export async function loadSegments(
  sessionId: string,
  blocks: TrackReplayDetail['blocks'],
  isCurrent: () => boolean
): Promise<ReplaySegment[]> {
  const segments: ReplaySegment[] = []
  for (const group of groupReplayBlocksBySegment(blocks)) {
    const chunks: (Chunk | null)[] = []
    let skipped = 0
    let next = 0
    for (const seq of group.seqs) {
      if (!isCurrent()) return []
      // One gap marker is enough to suspend playback until a fresh snapshot.
      if (seq > next) {
        skipped += seq - next
        chunks.push(null)
      }
      next = seq + 1
      const chunk = await fetchTrackReplayData({
        sessionId,
        seq,
        ...(group.segmentId ? { segmentId: group.segmentId } : {})
      }).catch(() => null)
      if (
        Array.isArray(chunk) &&
        chunk.length &&
        chunk.every((event) => Number.isFinite(event?.timestamp))
      ) {
        chunks.push(chunk)
      } else {
        chunks.push(null)
        skipped++
      }
    }
    const { events, incompleteTail, noSnapshot } = assembleReplayBlocks(chunks)
    segments.push({
      events,
      first: events[0]?.timestamp ?? 0,
      last: events[events.length - 1]?.timestamp ?? 0,
      skipped,
      incomplete: incompleteTail,
      error: !chunks.some(Boolean) ? 'allBlocksMissing' : noSnapshot ? 'noSnapshot' : ''
    })
  }
  return segments
}
