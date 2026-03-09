import { defaultRules } from '../../../rules.config'

/** 存储 key 常量 */
export const STORAGE_KEYS = {
  DECRYPTION_RULES: 'decryption_rules',
  MOCK_RULES: 'mock_rules',
  MOCK_GLOBAL_ENABLED: 'mock_global_enabled',
}

/** 解密规则结构 */
export interface DecryptionRule {
  id: string
  domainRegex: string
  requestScript: string
  responseScript: string
  /** 仅用于 Mock 返回前的可选加密脚本 */
  responseEncryptScript?: string
  queryScript?: string
  enabled: boolean
}

/** Mock 支持的方法类型 */
export type MockMethod = 'ALL' | 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'OPTIONS' | 'HEAD'

/** Mock 规则结构 */
export interface MockRule {
  id: string
  enabled: boolean
  pageUrlRegex: string
  requestPath: string
  method: MockMethod
  status: number
  responseBody: string
  latencyMs: number
  hitCount: number
}

/** 默认的 Mock 规则模板 */
export const DEFAULT_MOCK_RULE: Omit<MockRule, 'id'> = {
  enabled: true,
  pageUrlRegex: '',
  requestPath: '',
  method: 'ALL',
  status: 200,
  responseBody: '',
  latencyMs: 0,
  hitCount: 0,
}

/**
 * 获取所有解密规则
 */
export async function getDecryptionRules(): Promise<DecryptionRule[]> {
  // 环境兜底：如果在非扩展环境（如 localhost），返回本地存储数据
  if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) {
    console.warn('chrome.storage.local is not available, falling back to localStorage or empty.')
    const raw = localStorage.getItem(STORAGE_KEYS.DECRYPTION_RULES)
    const localRules: DecryptionRule[] = raw ? JSON.parse(raw) : []

    // 合并默认规则和本地规则，用户规则优先
    const mergedMap = new Map<string, DecryptionRule>()
    defaultRules.forEach(rule => mergedMap.set(rule.id, rule))
    localRules.forEach(rule => mergedMap.set(rule.id, rule))
    return Array.from(mergedMap.values())
  }

  const result = await chrome.storage.local.get(STORAGE_KEYS.DECRYPTION_RULES)
  const storedRules: DecryptionRule[] = result[STORAGE_KEYS.DECRYPTION_RULES] || []

  // 合并默认规则和用户规则，用户规则优先
  const mergedMap = new Map<string, DecryptionRule>()
  defaultRules.forEach(rule => mergedMap.set(rule.id, rule))
  storedRules.forEach(rule => mergedMap.set(rule.id, rule))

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

/**
 * 获取 Mock 全局开关
 */
export async function getMockGlobalEnabled(): Promise<boolean> {
  // 非扩展环境兜底
  if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) {
    const raw = localStorage.getItem(STORAGE_KEYS.MOCK_GLOBAL_ENABLED)
    return raw ? raw === 'true' : false
  }

  const result = await chrome.storage.local.get(STORAGE_KEYS.MOCK_GLOBAL_ENABLED)
  return Boolean(result[STORAGE_KEYS.MOCK_GLOBAL_ENABLED])
}

/**
 * 保存 Mock 全局开关
 */
export async function saveMockGlobalEnabled(enabled: boolean): Promise<void> {
  // 非扩展环境兜底
  if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) {
    localStorage.setItem(STORAGE_KEYS.MOCK_GLOBAL_ENABLED, String(enabled))
    return
  }

  await chrome.storage.local.set({ [STORAGE_KEYS.MOCK_GLOBAL_ENABLED]: enabled })
}

/**
 * 获取 Mock 规则列表
 */
export async function getMockRules(): Promise<MockRule[]> {
  // 非扩展环境兜底
  if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) {
    const raw = localStorage.getItem(STORAGE_KEYS.MOCK_RULES)
    const parsed: MockRule[] = raw ? JSON.parse(raw) : []
    return parsed
  }

  const result = await chrome.storage.local.get(STORAGE_KEYS.MOCK_RULES)
  const storedRules: MockRule[] = result[STORAGE_KEYS.MOCK_RULES] || []
  return storedRules
}

/**
 * 保存 Mock 规则列表
 */
export async function saveMockRules(rules: MockRule[]): Promise<void> {
  // 非扩展环境兜底
  if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) {
    localStorage.setItem(STORAGE_KEYS.MOCK_RULES, JSON.stringify(rules))
    return
  }

  await chrome.storage.local.set({ [STORAGE_KEYS.MOCK_RULES]: rules })
}

/**
 * 累加指定 Mock 规则的命中计数
 */
export async function increaseMockHitCount(ruleId: string): Promise<void> {
  // 先读取当前规则列表
  const rules = await getMockRules()
  // 定位匹配规则
  const updatedRules = rules.map((rule) => {
    if (rule.id !== ruleId) {
      return rule
    }

    return {
      ...rule,
      hitCount: rule.hitCount + 1,
    }
  })
  // 持久化更新
  await saveMockRules(updatedRules)
}
