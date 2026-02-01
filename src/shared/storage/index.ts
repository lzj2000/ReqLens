/**
 * 解密规则配置
 */
export interface DecryptionRule {
  /** 规则 ID (UUID) */
  id: string
  /** 域名匹配正则字符串 */
  domainRegex: string
  /** 请求体解密脚本 */
  requestScript: string
  /** 响应体解密脚本 */
  responseScript: string
  /** 是否启用 */
  enabled: boolean
}

/**
 * 存储键定义
 */
export const STORAGE_KEYS = {
  DECRYPTION_RULES: 'decryption_rules',
}

/**
 * 获取所有解密规则
 */
export async function getDecryptionRules(): Promise<DecryptionRule[]> {
  // 环境兜底：如果在非扩展环境（如 localhost），返回空数组或 Mock 数据
  if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) {
    console.warn('chrome.storage.local is not available, falling back to localStorage or empty.')
    const raw = localStorage.getItem(STORAGE_KEYS.DECRYPTION_RULES)
    return raw ? JSON.parse(raw) : []
  }

  const result = await chrome.storage.local.get(STORAGE_KEYS.DECRYPTION_RULES)
  return result[STORAGE_KEYS.DECRYPTION_RULES] || []
}

/**
 * 保存解密规则
 */
export async function saveDecryptionRules(rules: DecryptionRule[]): Promise<void> {
  // 环境兜底
  if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) {
    localStorage.setItem(STORAGE_KEYS.DECRYPTION_RULES, JSON.stringify(rules))
    return
  }

  await chrome.storage.local.set({ [STORAGE_KEYS.DECRYPTION_RULES]: rules })
}
