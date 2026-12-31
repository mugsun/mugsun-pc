export interface DemoRuntimeConfig {
  enabled?: boolean
  username?: string
  password?: string
}

export interface DemoConfig {
  readonly enabled: boolean
  readonly username: string
  readonly password: string
}

interface DemoEnvConfig {
  readonly VITE_DEMO_MODE?: string
  readonly VITE_DEMO_USERNAME?: string
  readonly VITE_DEMO_PASSWORD?: string
}

const DISABLED_DEMO_CONFIG: DemoConfig = {
  enabled: false,
  username: '',
  password: ''
}

/**
 * 解析只读演示站配置：优先使用运行时 window.__MUGSUN_DEMO__（由容器启动脚本按环境变量生成），
 * 未注入或 enabled 非布尔值时回退到构建期 VITE_DEMO_* 环境变量。
 */
export function resolveDemoConfig(
  runtime: DemoRuntimeConfig | null | undefined,
  env: DemoEnvConfig
): DemoConfig {
  if (runtime && typeof runtime === 'object' && typeof runtime.enabled === 'boolean') {
    if (!runtime.enabled) {
      return DISABLED_DEMO_CONFIG
    }
    return {
      enabled: true,
      username: (runtime.username ?? '').trim(),
      password: runtime.password ?? ''
    }
  }

  if (env.VITE_DEMO_MODE === 'true') {
    return {
      enabled: true,
      username: (env.VITE_DEMO_USERNAME ?? '').trim(),
      password: env.VITE_DEMO_PASSWORD ?? ''
    }
  }

  return DISABLED_DEMO_CONFIG
}

export function getDemoConfig(): DemoConfig {
  const runtime = typeof window !== 'undefined' ? window.__MUGSUN_DEMO__ : null
  return resolveDemoConfig(runtime, import.meta.env)
}
