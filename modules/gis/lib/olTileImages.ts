import type ImageTile from 'ol/ImageTile'
import type Tile from 'ol/Tile'
import TileState from 'ol/TileState'
import { loadAuthedTileBlob, TileEmptyError } from './authTile'

interface TileEvents {
  start: () => void
  cancel?: () => void
  success: () => void
  fail: (error: unknown) => void
}

/** 每个底图或栅格图层独占请求和待解码的 URL。移除图层时图片可能永远不会触发 load。 */
export function createTileImageLoader(events?: TileEvents) {
  const controller = new AbortController()
  const { signal } = controller
  // 请求期间还没有 Blob，拿到 URL 后继续跟踪到图片解码结束。
  const pending = new Map<ImageTile, (() => void) | undefined>()

  function currentImage(tile: ImageTile, url?: string) {
    // OL 也可能在图层仍存活时单独淘汰瓦片，此时 getImage() 已经为空。
    const image = !signal.aborted && tile.getState() === TileState.LOADING ? tile.getImage() : null
    if (image instanceof HTMLImageElement) return image
    if (url !== undefined) URL.revokeObjectURL(url)
    if (pending.delete(tile)) events?.cancel?.()
  }

  function display(tile: ImageTile, image: HTMLImageElement, url: string) {
    const release = () => {
      if (pending.get(tile) !== release) return
      pending.delete(tile)
      if (image.onload === release) image.onload = null
      if (image.onerror === release) image.onerror = null
      URL.revokeObjectURL(url)
    }
    pending.set(tile, release)
    image.onload = image.onerror = release
    image.src = url
  }

  function load(item: Tile, src: string) {
    const tile = item as ImageTile
    if (signal.aborted) {
      // 已排队的旧图层可能在销毁后才启动。等 ImageTile.load 绑定完监听再一起解绑。
      queueMicrotask(() => tile.dispose())
      return
    }
    if (pending.has(tile)) return
    pending.set(tile, undefined)
    events?.start()
    void loadAuthedTileBlob(src, signal).then(
      (url) => {
        const image = currentImage(tile, url)
        if (!image) return
        display(tile, image, url)
        events?.success()
      },
      (error: unknown) => {
        const url = error instanceof TileEmptyError ? error.objectUrl : undefined
        const image = currentImage(tile, url)
        if (!image) return
        if (url !== undefined) display(tile, image, url)
        else {
          pending.delete(tile)
          // 真实加载失败走 ImageTile 的错误处理，解除 load/error 监听并允许重试。
          image.dispatchEvent(new Event('error'))
        }
        if (!signal.aborted) events?.fail(error)
      }
    )
  }

  function dispose() {
    if (signal.aborted) return
    controller.abort()
    for (const [tile, release] of pending) {
      if (release) release()
      else events?.cancel?.()
      // dispose 同步转为 EMPTY，释放队列并解绑图片监听，主动取消不触发 tileloaderror。
      if (tile.getState() === TileState.LOADING) tile.dispose()
    }
    pending.clear()
  }
  return { load, dispose }
}
