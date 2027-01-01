import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const config = readFileSync('docker/nginx/default.conf.template', 'utf8').replace(/#.*$/gm, '')
const headers = 'include /etc/nginx/conf.d/security-headers.inc;'

function locationBlock(name: string) {
  const body = config.match(new RegExp(`location\\s+${name}\\s*\\{([^}]+)\\}`))?.[1]
  expect(body, name).toBeDefined()
  return body!
}

describe('Nginx 静态文件缓存', () => {
  it.each([
    ['/assets/', 'public, max-age=31536000, immutable'],
    ['/cesiumStatic/', 'public, max-age=86400']
  ])('%s 只在成功响应中设置公开缓存，缺失时转到专用位置', (name, policy) => {
    const body = locationBlock(name)
    expect(body).toContain(headers)
    expect(body.match(/add_header\s+Cache-Control\s+[^;]+;/gi)).toEqual([
      `add_header Cache-Control "${policy}";`
    ])
    expect(body).toContain('try_files $uri =404;')
    expect(body).toContain('error_page 404 = @asset_not_found;')
  })

  it('静态 404 保留安全头且始终禁止缓存', () => {
    const body = locationBlock('@asset_not_found')
    expect(body).toContain(headers)
    expect(body).toContain('add_header Cache-Control "no-store" always;')
    expect(body).not.toMatch(/immutable|max-age/i)
    expect(body).toContain('return 404;')
  })
})
