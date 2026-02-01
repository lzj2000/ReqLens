import { defaultRules } from '../../../rules.config'

export const STORAGE_KEYS = {
  DECRYPTION_RULES: 'decryption_rules',
}

export interface DecryptionRule {
  id: string
  domainRegex: string
  requestScript: string
  responseScript: string
  queryScript?: string
  enabled: boolean
}

/**
 * 获取所有解密规则
 */
export async function getDecryptionRules(): Promise<DecryptionRule[]> {
  // 环境兜底：如果在非扩展环境（如 localhost），返回空数组或 Mock 数据
  if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) {
    console.warn('chrome.storage.local is not available, falling back to localStorage or empty.')
    const raw = localStorage.getItem(STORAGE_KEYS.DECRYPTION_RULES)
    const localRules = raw ? JSON.parse(raw) : []
    // 合并默认规则（去重，ID 相同的以本地存储为准，或者我们可以让默认规则始终存在且不可删除）
    // 这里简单策略：如果本地没有任何规则，就使用默认规则。
    // 或者：始终合并默认规则，但要注意不要重复添加。
    // 更好的策略：将默认规则和用户规则合并，用户规则优先（如果 ID 冲突）

    // 这里采用：将默认规则合并进去，如果用户修改过（ID相同），则以用户保存的为准。
    // 但我们的默认规则 ID 是固定的。
    const mergedMap = new Map<string, DecryptionRule>()
    defaultRules.forEach(r => mergedMap.set(r.id, r))
    localRules.forEach((r: DecryptionRule) => mergedMap.set(r.id, r))
    return Array.from(mergedMap.values())
  }

  const result = await chrome.storage.local.get(STORAGE_KEYS.DECRYPTION_RULES)
  const storedRules = result[STORAGE_KEYS.DECRYPTION_RULES] || []

  // 合并逻辑同上
  const mergedMap = new Map<string, DecryptionRule>()
  defaultRules.forEach(r => mergedMap.set(r.id, r))
  storedRules.forEach((r: DecryptionRule) => mergedMap.set(r.id, r))

  return Array.from(mergedMap.values())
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
