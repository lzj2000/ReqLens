import type { RestrictedAesConfig, RestrictedRuleConfig } from '../decryption/restricted'
import { defaultRules } from '../../../rules.config'

export const STORAGE_KEYS = {
  DECRYPTION_RULES: 'decryption_rules',
}

/**
 * 解密规则执行模式
 */
export type DecryptionMode = 'script' | 'restricted'

/**
 * 解密规则统一结构
 */
export interface DecryptionRule {
  id: string
  domainRegex: string
  requestScript: string
  responseScript: string
  queryScript?: string
  enabled: boolean
  mode?: DecryptionMode
  restrictedConfig?: RestrictedRuleConfig
}

/**
 * 受限模式默认配置
 */
const DEFAULT_RESTRICTED_AES_CONFIG: RestrictedAesConfig = {
  algorithm: 'aes-cbc-pkcs7',
  cipherEncoding: 'base64',
  key: '',
  keyEncoding: 'utf8',
  iv: '',
  ivEncoding: 'utf8',
  outputEncoding: 'utf8',
}

/**
 * 获取受限模式默认配置副本
 */
function createDefaultRestrictedAesConfig(): RestrictedAesConfig {
  // 使用工厂函数避免多个规则共享同一对象引用
  return { ...DEFAULT_RESTRICTED_AES_CONFIG }
}

/**
 * 归一化单条规则，兼容旧版本存储结构
 */
function normalizeRule(rule: DecryptionRule): DecryptionRule {
  // 旧规则默认是脚本模式，避免破坏既有逻辑
  const mode = rule.mode ?? 'script'

  // 受限模式需要兜底配置，避免渲染和执行分支访问 undefined
  if (mode === 'restricted') {
    return {
      ...rule,
      mode,
      restrictedConfig: {
        request: rule.restrictedConfig?.request ?? createDefaultRestrictedAesConfig(),
        response: rule.restrictedConfig?.response ?? createDefaultRestrictedAesConfig(),
        query: rule.restrictedConfig?.query ?? createDefaultRestrictedAesConfig(),
      },
    }
  }

  return {
    ...rule,
    mode,
  }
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

    // 这里采用：将默认规则合并进去，如果用户修改过（ID相同），则以用户保存的为准
    const mergedMap = new Map<string, DecryptionRule>()
    defaultRules.forEach(r => mergedMap.set(r.id, normalizeRule(r)))
    localRules.forEach((r: DecryptionRule) => mergedMap.set(r.id, normalizeRule(r)))
    return Array.from(mergedMap.values())
  }

  const result = await chrome.storage.local.get(STORAGE_KEYS.DECRYPTION_RULES)
  const storedRules = result[STORAGE_KEYS.DECRYPTION_RULES] || []

  // 合并逻辑同上
  const mergedMap = new Map<string, DecryptionRule>()
  defaultRules.forEach(r => mergedMap.set(r.id, normalizeRule(r)))
  storedRules.forEach((r: DecryptionRule) => mergedMap.set(r.id, normalizeRule(r)))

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
