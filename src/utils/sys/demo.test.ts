import { describe, expect, it } from 'vitest'
import { resolveDemoConfig } from './demo'

describe('resolveDemoConfig', () => {
  it('returns runtime credentials when runtime enabled is true', () => {
    expect(
      resolveDemoConfig({ enabled: true, username: ' demo ', password: 'DemoPassword!' }, {})
    ).toEqual({
      enabled: true,
      username: 'demo',
      password: 'DemoPassword!'
    })
  })

  it('prefers runtime config over build-time env when enabled is true', () => {
    expect(
      resolveDemoConfig(
        { enabled: true, username: 'runtime-user', password: 'runtime-pass' },
        {
          VITE_DEMO_MODE: 'true',
          VITE_DEMO_USERNAME: 'build-user',
          VITE_DEMO_PASSWORD: 'build-pass'
        }
      )
    ).toEqual({
      enabled: true,
      username: 'runtime-user',
      password: 'runtime-pass'
    })
  })

  it('allows explicit runtime enabled=false to override build-time VITE_DEMO_MODE=true', () => {
    expect(
      resolveDemoConfig(
        { enabled: false, username: 'runtime-user', password: 'runtime-pass' },
        {
          VITE_DEMO_MODE: 'true',
          VITE_DEMO_USERNAME: 'build-user',
          VITE_DEMO_PASSWORD: 'build-pass'
        }
      )
    ).toEqual({
      enabled: false,
      username: '',
      password: ''
    })
  })

  it('falls back to build-time env when runtime is null or undefined', () => {
    const env = {
      VITE_DEMO_MODE: 'true',
      VITE_DEMO_USERNAME: '  visitor  ',
      VITE_DEMO_PASSWORD: 'secret'
    }
    expect(resolveDemoConfig(null, env)).toEqual({
      enabled: true,
      username: 'visitor',
      password: 'secret'
    })
    expect(resolveDemoConfig(undefined, env)).toEqual({
      enabled: true,
      username: 'visitor',
      password: 'secret'
    })
  })

  it('falls back to build-time env when runtime enabled is not boolean', () => {
    expect(
      resolveDemoConfig(
        { username: 'ignored' },
        {
          VITE_DEMO_MODE: 'true',
          VITE_DEMO_USERNAME: 'fallback',
          VITE_DEMO_PASSWORD: 'pw'
        }
      )
    ).toEqual({
      enabled: true,
      username: 'fallback',
      password: 'pw'
    })
  })

  it('returns disabled config by default', () => {
    expect(resolveDemoConfig(null, {})).toEqual({
      enabled: false,
      username: '',
      password: ''
    })
    expect(resolveDemoConfig(undefined, { VITE_DEMO_MODE: 'false' })).toEqual({
      enabled: false,
      username: '',
      password: ''
    })
  })

  it('handles missing username and password cleanly when enabled', () => {
    expect(resolveDemoConfig({ enabled: true }, {})).toEqual({
      enabled: true,
      username: '',
      password: ''
    })
  })
})
