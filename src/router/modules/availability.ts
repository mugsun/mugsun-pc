import { isAiRuntimeOn, isCloudRuntimeOn, isGisRuntimeOn, isTrackRuntimeOn } from '@/modules/flags'
import { asyncRoutes } from '../routes/asyncRoutes'

/** 静态路由来自可裁剪的 glob，后端返回菜单或启用标志都不能恢复缺失的模块。 */
export function availableModules(info: Partial<Api.Auth.UserInfo> | undefined) {
  const roots = new Set(asyncRoutes.map((route) => route.path))
  return {
    gis: roots.has('/gis') && isGisRuntimeOn(info),
    track: roots.has('/track') && isTrackRuntimeOn(info),
    ai: roots.has('/ai') && isAiRuntimeOn(info),
    cloud: roots.has('/cloud') && isCloudRuntimeOn(info)
  }
}

export function isModulePathAvailable(path: string, modules: ReturnType<typeof availableModules>) {
  const root = path.replace(/^\//, '').split('/', 1)[0]
  return !Object.hasOwn(modules, root) || modules[root as keyof typeof modules]
}
