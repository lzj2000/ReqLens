/**
 * AES 可选输入输出编码
 */
export type RestrictedEncoding = 'base64' | 'hex' | 'utf8'

/**
 * 受限模式支持的 AES 算法
 */
export type RestrictedAesAlgorithm = 'aes-cbc-pkcs7' | 'aes-gcm'

/**
 * 单个 AES 解密配置
 */
export interface RestrictedAesConfig {
  algorithm: RestrictedAesAlgorithm
  cipherEncoding: RestrictedEncoding
  key: string
  keyEncoding: RestrictedEncoding
  iv: string
  ivEncoding: RestrictedEncoding
  outputEncoding: RestrictedEncoding
}

/**
 * Rule 的受限模式配置
 */
export interface RestrictedRuleConfig {
  request?: RestrictedAesConfig
  response?: RestrictedAesConfig
  query?: RestrictedAesConfig
}

/**
 * 校验 AES 配置合法性
 */
function validateRestrictedAesConfig(config: RestrictedAesConfig, keyBytes: Uint8Array): void {
  // WebCrypto 仅支持 16/24/32 字节密钥
  const validKeyLengths = [16, 24, 32]
  if (!validKeyLengths.includes(keyBytes.byteLength))
    throw new Error('AES key 长度必须是 16/24/32 字节')

  // GCM 推荐 12 字节 nonce，过短输入通常是误配
  if (config.algorithm === 'aes-gcm' && config.ivEncoding === 'utf8' && config.iv.length < 12)
    throw new Error('AES-GCM 建议使用至少 12 字节 IV')
}

/**
 * utf8 编码器
 */
const textEncoder = new TextEncoder()
/**
 * utf8 解码器
 */
const textDecoder = new TextDecoder()

/**
 * base64 文本转 Uint8Array
 */
function base64ToBytes(base64: string): Uint8Array {
  // atob 可在浏览器环境稳定可用，满足扩展运行条件
  const raw = atob(base64)
  const bytes = new Uint8Array(raw.length)
  for (let index = 0; index < raw.length; index += 1)
    bytes[index] = raw.charCodeAt(index)
  return bytes
}

/**
 * Uint8Array 转 base64 文本
 */
function bytesToBase64(bytes: Uint8Array): string {
  // 控制在扩展本地进行编码，避免引入外部依赖
  const chars: string[] = []
  for (let index = 0; index < bytes.length; index += 1)
    chars.push(String.fromCharCode(bytes[index]))
  return btoa(chars.join(''))
}

/**
 * hex 文本转 Uint8Array
 */
function hexToBytes(hex: string): Uint8Array {
  // 统一去掉空格，便于用户粘贴带分隔符的数据
  const normalizedHex = hex.replace(/\s+/g, '')
  if (normalizedHex.length % 2 !== 0)
    throw new Error('Hex 字符串长度必须为偶数')

  const bytes = new Uint8Array(normalizedHex.length / 2)
  for (let index = 0; index < normalizedHex.length; index += 2) {
    const byte = Number.parseInt(normalizedHex.slice(index, index + 2), 16)
    if (Number.isNaN(byte))
      throw new Error('Hex 字符串包含非法字符')
    bytes[index / 2] = byte
  }
  return bytes
}

/**
 * Uint8Array 转 hex 文本
 */
function bytesToHex(bytes: Uint8Array): string {
  // 低位补零保持两位十六进制格式
  return Array.from(bytes).map(byte => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * 按配置编码解析文本为二进制
 */
function parseBytesByEncoding(input: string, encoding: RestrictedEncoding): Uint8Array {
  // 受限模式显式编码转换，避免隐式推断导致误解密
  if (encoding === 'base64')
    return base64ToBytes(input)

  if (encoding === 'hex')
    return hexToBytes(input)

  return textEncoder.encode(input)
}

/**
 * 按编码将二进制转回文本
 */
function stringifyBytesByEncoding(input: Uint8Array, encoding: RestrictedEncoding): string {
  // 输出编码由规则决定，便于用户后续继续处理
  if (encoding === 'base64')
    return bytesToBase64(input)

  if (encoding === 'hex')
    return bytesToHex(input)

  return textDecoder.decode(input)
}

/**
 * 将 Uint8Array 转成独立 ArrayBuffer，兼容 TypeScript 对 BufferSource 的严格约束
 */
function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  // 通过新建 Uint8Array 强制复制到独立 ArrayBuffer
  const copied = new Uint8Array(bytes.byteLength)
  copied.set(bytes)
  return copied.buffer
}

/**
 * 使用 WebCrypto 执行受限 AES 解密
 */
export async function decryptByRestrictedAes(input: string, config: RestrictedAesConfig): Promise<string> {
  // 密钥是 AES 必填项，提前校验可以给出更清晰错误
  if (!config.key)
    throw new Error('AES key 不能为空')

  // 两种算法都依赖 iv/nonce，提前阻断配置错误
  if (!config.iv)
    throw new Error('IV 不能为空')

  // 根据配置做显式编码转换，避免边界层 unknown 下沉
  const cipherBytes = parseBytesByEncoding(input, config.cipherEncoding)
  const keyBytes = parseBytesByEncoding(config.key, config.keyEncoding)
  const ivBytes = parseBytesByEncoding(config.iv, config.ivEncoding)

  // 提前校验参数，避免把底层报错直接暴露给用户
  validateRestrictedAesConfig(config, keyBytes)

  // 通过不同算法选择 WebCrypto 参数
  const webCryptoAlgorithm = config.algorithm === 'aes-gcm' ? 'AES-GCM' : 'AES-CBC'

  // 导入 key 后执行 decrypt
  const cryptoKey = await crypto.subtle.importKey('raw', toArrayBuffer(keyBytes), webCryptoAlgorithm, false, ['decrypt'])
  const algorithm = config.algorithm === 'aes-gcm'
    ? { name: 'AES-GCM', iv: ivBytes }
    : { name: 'AES-CBC', iv: ivBytes }

  const decrypted = await crypto.subtle.decrypt(algorithm, cryptoKey, toArrayBuffer(cipherBytes))
  return stringifyBytesByEncoding(new Uint8Array(decrypted), config.outputEncoding)
}
