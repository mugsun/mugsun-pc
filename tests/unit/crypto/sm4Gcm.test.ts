import { describe, expect, it } from 'vitest'
import { decryptSm4Gcm, encryptSm4Gcm, encryptSm4GcmWithIv } from '@/utils/crypto/sm4Gcm'

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2)
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  }
  return out
}

// 与 mugsun-core crypto/api-crypto-vectors.json 一致的官方跨端测试向量
const ENCRYPT_VECTORS = [
  {
    sm4Hex: '000102030405060708090a0b0c0d0e0f',
    ivHex: '000000000000000000000000',
    plaintext: '',
    ciphertext: 'AAAAAAAAAAAAAAAA+tXy0zpkS/3nnpr2TKrb7A=='
  },
  {
    sm4Hex: '000102030405060708090a0b0c0d0e0f',
    ivHex: '0f0e0d0c0b0a090807060504',
    plaintext: 'hello',
    ciphertext: 'Dw4NDAsKCQgHBgUEzkKYElZ0M+IWm9bASiURdkRuIbHg'
  },
  {
    sm4Hex: '00112233445566778899aabbccddeeff',
    ivHex: 'a1a2a3a4a5a6a7a8a9aaabac',
    plaintext: '{"userName":"张三","pwd":"P@ss w0rd/+="}',
    ciphertext:
      'oaKjpKWmp6ipqqus+yXrnYh/dYTMKrJtQBD6wEebvL5h2IGrdAFWoO4E3uw7Cjans1JWBEbszzqFLAvBGLZM6FQgWWgVqQ=='
  },
  {
    sm4Hex: '00112233445566778899aabbccddeeff',
    ivHex: '101112131415161718191a1b',
    plaintext: '0123456789abcdef0123456789abcdef!',
    ciphertext:
      'EBESExQVFhcYGRob8uUXrMWqqxUW8P3t9RnQlkACV2888mJ7u882vpqhSSetapFW11eNCVvY5c3sUHH8AA=='
  }
]

const INVALID_KEY = Array.from(hexToBytes('00112233445566778899aabbccddeeff'))
const INVALID_CIPHERTEXTS = [
  'oKKjpKWmp6ipqqus+yXrnYh/dYTMKrJtQBD6wEebvL5h2IGrdAFWoO4E3uw7Cjans1JWBEbszzqFLAvBGLZM6FQgWWgVqQ==',
  'oaKjpKWmp6ipqqus+yXrnYh/dYTNKrJtQBD6wEebvL5h2IGrdAFWoO4E3uw7Cjans1JWBEbszzqFLAvBGLZM6FQgWWgVqQ==',
  'oaKjpKWmp6ipqqus+yXrnYh/dYTMKrJtQBD6wEebvL5h2IGrdAFWoO4E3uw7Cjans1JWBEbszzqFLAvBGLZM6FQgWWgVqA==',
  'oaKjpKWmp6ipqqus+yXrnYh/dYTMKrJtQBD6wEebvL5h2IGrdAFWoO4E3uw7Cjans1JWBEbszzqFLAvBGLZM6FQgWWgV',
  'oaKjpKWmp6ipqqus+yXrnYh/dYTMKrJtQBD6',
  'oaKjpKWmp6ipqqus+yXrnYh/dYTMKrJtQBD6wEebvL5h2IGrdAFWoO4E3uw7Cjans1JWBEbszzqFLAvBGLZM6FQgWWgVqQ',
  'oaKjpKWmp6ipqqus-yXrnYh_dYTMKrJtQBD6wEebvL5h2IGrdAFWoO4E3uw7Cjans1JWBEbszzqFLAvBGLZM6FQgWWgVqQ==',
  'oaKjpKWmp6ipqqus+yXrnYh/dYTMKrJtQBD6wEebvL5h2IGrdAFWoO4E3uw7Cjans1JWBEbszzqFLAvBGLZM6FQgWWgVqR==',
  'oaKjpKWm p6ipqqus+yXrnYh/dYTMKrJtQBD6wEebvL5h2IGrdAFWoO4E3uw7Cjans1JWBEbszzqFLAvBGLZM6FQgWWgVqQ==',
  'a1a2a3a4a5a6a7a8a9aaabacfb25eb9d887f7584cc2ab26d4010fac0479bbcbe61d881ab740156a0ee04deec3b0a36a7b352560446eccf3a852c0bc118b64ce85420596815a9',
  'oaKjpKWmp6ipqqus+yXrnYh/dYTMKrJtQBD6wEebvL5h2IGrdAFWoO4E3uw7Cjans1JWBEbszzqFLAvBGLZM6FQgWWgVqQ===',
  ''
]

describe('sm4Gcm 跨端互操作（对齐 mugsun-core ApiCryptoService）', () => {
  it.each(ENCRYPT_VECTORS)(
    '官方测试向量加密与解密逐字节一致 ($plaintext)',
    ({ sm4Hex, ivHex, plaintext, ciphertext }) => {
      const key = Array.from(hexToBytes(sm4Hex))
      const iv = hexToBytes(ivHex)
      expect(encryptSm4GcmWithIv(plaintext, key, iv)).toBe(ciphertext)
      expect(decryptSm4Gcm(ciphertext, key)).toBe(plaintext)
    }
  )

  it('随机 IV 往返加解密一致且两次密文不同', () => {
    const key = Array.from(hexToBytes('00112233445566778899aabbccddeeff'))
    const plain = JSON.stringify({ text: '你好，Mugsun 国密加解密！' })
    const c1 = encryptSm4Gcm(plain, key)
    const c2 = encryptSm4Gcm(plain, key)
    expect(c1).not.toBe(c2)
    expect(decryptSm4Gcm(c1, key)).toBe(plain)
    expect(decryptSm4Gcm(c2, key)).toBe(plain)
  })

  it.each(INVALID_CIPHERTEXTS)('篡改或畸形密文一律拒绝 (%s)', (bad) => {
    expect(() => decryptSm4Gcm(bad, INVALID_KEY)).toThrow('接口密文无效')
  })
})
