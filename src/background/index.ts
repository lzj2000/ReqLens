import { addMessageListener, DEVTOOLS_MESSAGE_TYPES, sendMessage } from '../shared/messaging'
import {
  type DecryptionRule,
  getDecryptionRules,
  getMockGlobalEnabled,
  getMockRules,
  increaseMockHitCount,
  type MockRule,
} from '../shared/storage'
import { normalizeUrlToPath } from '../shared/utils'

/** Fetch 拦截 pattern 结构（CDP） */
interface FetchRequestPattern {
  requestStage: 'Request'
}

/** Fetch fulfill header 结构（CDP） */
interface FetchHeaderEntry {
  name: string
  value: string
}

/** Fetch.requestPaused 事件最小结构 */
interface FetchRequestPausedEvent {
  requestId: string
  request: {
    method: string
    url: string
  }
}

/** Fetch 拦截模式，涵盖请求阶段 */
const FETCH_PATTERNS: FetchRequestPattern[] = [{ requestStage: 'Request' }]
/** 默认文本响应头 */
const DEFAULT_TEXT_CONTENT_TYPE = 'text/plain; charset=utf-8'

/**
 * 根据响应体内容推断 content-type
 */
function inferResponseContentType(responseBody: string): string {
  const trimmedBody = responseBody.trim()
  if (!trimmedBody) {
    return DEFAULT_TEXT_CONTENT_TYPE
  }

  if (trimmedBody.startsWith('<!doctype html') || trimmedBody.startsWith('<html')) {
    return 'text/html; charset=utf-8'
  }

  if (trimmedBody.startsWith('<?xml')) {
    return 'application/xml; charset=utf-8'
  }

  if (trimmedBody.startsWith('{') || trimmedBody.startsWith('[')) {
    try {
      JSON.parse(trimmedBody)
      return 'application/json; charset=utf-8'
    }
    catch {
      return DEFAULT_TEXT_CONTENT_TYPE
    }
  }

  return DEFAULT_TEXT_CONTENT_TYPE
}

/**
 * 构造 fulfillRequest 所需的响应头
 */
function buildMockResponseHeaders(responseBody: string): FetchHeaderEntry[] {
  return [{ name: 'content-type', value: inferResponseContentType(responseBody) }]
}

/**
 * 依据请求 URL 查找最匹配的启用解密规则
 */
async function findMatchedDecryptionRule(requestUrl: string): Promise<DecryptionRule | null> {
  // 读取解密规则列表
  const rules = await getDecryptionRules()
  // 过滤出启用且正则可匹配当前请求 URL 的规则
  const matchedRules = rules.filter((rule) => {
    if (!rule.enabled) {
      return false
    }

    try {
      return new RegExp(rule.domainRegex).test(requestUrl)
    }
    catch {
      return false
    }
  })

  // 优先选择 domainRegex 更长的规则，尽量匹配更具体的域名
  matchedRules.sort((leftRule, rightRule) => rightRule.domainRegex.length - leftRule.domainRegex.length)
  return matchedRules[0] || null
}

interface RuntimeEvaluateResult {
  result?: {
    value?: unknown
  }
}

/**
 * 在目标页面上下文执行响应加密脚本
 */
async function executeResponseEncryptScript(tabId: number, script: string, responseBody: string): Promise<string> {
  // 将用户脚本包装成表达式，通过 CDP 在页面上下文执行
  const expression = `
    (() => {
      try {
        const input = ${JSON.stringify(responseBody)};
        const libraries = {};
        const userFunc = new Function('input', 'libraries', ${JSON.stringify(script)});
        const result = userFunc(input, libraries);
        return typeof result === 'string' ? result : JSON.stringify(result);
      } catch (e) {
        return ${JSON.stringify(responseBody)};
      }
    })()
  `

  try {
    // 执行表达式并按值返回结果
    const runtimeResult = await sendDebuggerCommand<RuntimeEvaluateResult>(tabId, 'Runtime.evaluate', {
      expression,
      returnByValue: true,
    })
    // 读取执行结果
    const encryptedValue = runtimeResult.result?.value
    if (typeof encryptedValue === 'string') {
      return encryptedValue
    }
  }
  catch {
    // ignore and fallback
  }

  return responseBody
}

/**
 * 根据命中的解密规则对 Mock 响应执行可选加密
 */
async function applyOptionalResponseEncryption(tabId: number, requestUrl: string, responseBody: string): Promise<string> {
  // 查找当前请求对应的解密规则
  const matchedDecryptionRule = await findMatchedDecryptionRule(requestUrl)
  if (!matchedDecryptionRule || !matchedDecryptionRule.responseEncryptScript?.trim()) {
    return responseBody
  }

  return executeResponseEncryptScript(tabId, matchedDecryptionRule.responseEncryptScript, responseBody)
}

/** 当前活跃的 DevTools tab 集合 */
const activeDevtoolsTabs = new Set<number>()
/** 当前已 attach debugger 的 tab 集合 */
const attachedTabs = new Set<number>()
/** 每个 tab 对应的最近页面 URL 缓存 */
const tabPageUrlCache = new Map<number, string>()

/**
 * 将文本编码为 base64
 */
function encodeBodyToBase64(content: string): string {
  return btoa(unescape(encodeURIComponent(content)))
}

/**
 * 统一生成 debugger target
 */
function buildDebuggerTarget(tabId: number): chrome.debugger.Debuggee {
  return { tabId }
}

/**
 * 将 callback 风格 API 包装成 Promise，便于串行控制
 */
function sendDebuggerCommand<T>(tabId: number, method: string, params?: object): Promise<T> {
  const target = buildDebuggerTarget(tabId)
  return new Promise((resolve, reject) => {
    chrome.debugger.sendCommand(target, method, params, (result) => {
      const runtimeError = chrome.runtime.lastError
      if (runtimeError) {
        reject(new Error(runtimeError.message))
        return
      }
      resolve(result as T)
    })
  })
}

/**
 * attach 到指定 tab 并开启 Fetch 拦截
 */
async function attachAndEnableFetch(tabId: number): Promise<void> {
  if (attachedTabs.has(tabId)) {
    return
  }

  const target = buildDebuggerTarget(tabId)
  await new Promise<void>((resolve, reject) => {
    chrome.debugger.attach(target, '1.3', () => {
      const runtimeError = chrome.runtime.lastError
      if (runtimeError) {
        reject(new Error(runtimeError.message))
        return
      }
      resolve()
    })
  })

  await sendDebuggerCommand(tabId, 'Fetch.enable', { patterns: FETCH_PATTERNS })
  attachedTabs.add(tabId)
}

/**
 * 从指定 tab 解绑 debugger
 */
async function detachDebugger(tabId: number): Promise<void> {
  if (!attachedTabs.has(tabId)) {
    return
  }

  const target = buildDebuggerTarget(tabId)
  await new Promise<void>((resolve) => {
    chrome.debugger.detach(target, () => {
      resolve()
    })
  })

  attachedTabs.delete(tabId)
  tabPageUrlCache.delete(tabId)
}

/**
 * 刷新所有活跃 tab 的 attach 状态
 */
async function refreshAllTabAttachStates(): Promise<void> {
  const isGlobalEnabled = await getMockGlobalEnabled()
  const tabIds = Array.from(activeDevtoolsTabs)

  for (const tabId of tabIds) {
    if (!isGlobalEnabled) {
      await detachDebugger(tabId)
      continue
    }

    await attachAndEnableFetch(tabId)
  }
}

/**
 * 读取 tab 当前页面 URL；读取失败时返回 null
 */
async function getTabPageUrl(tabId: number): Promise<string | null> {
  try {
    const tab = await chrome.tabs.get(tabId)
    if (!tab.url) {
      return null
    }

    tabPageUrlCache.set(tabId, tab.url)
    return tab.url
  }
  catch {
    return tabPageUrlCache.get(tabId) || null
  }
}

/**
 * 校验规则是否命中当前请求
 */
function isMockRuleMatched(rule: MockRule, pageUrl: string, requestPath: string, method: string): boolean {
  if (!rule.enabled) {
    return false
  }

  if (!rule.requestPath || rule.requestPath !== requestPath) {
    return false
  }

  if (rule.method !== 'ALL' && rule.method !== method) {
    return false
  }

  if (!rule.pageUrlRegex) {
    return true
  }

  try {
    return new RegExp(rule.pageUrlRegex).test(pageUrl)
  }
  catch {
    return false
  }
}

/**
 * 查找首个命中的 Mock 规则
 */
async function findMatchedMockRule(pageUrl: string, requestPath: string, method: string): Promise<MockRule | null> {
  const allRules = await getMockRules()

  for (const rule of allRules) {
    if (isMockRuleMatched(rule, pageUrl, requestPath, method)) {
      return rule
    }
  }

  return null
}

/**
 * 处理 Fetch.requestPaused 事件
 */
async function handleRequestPaused(debuggee: chrome.debugger.Debuggee, params: FetchRequestPausedEvent) {
  const tabId = debuggee.tabId
  if (typeof tabId !== 'number') {
    return
  }

  const requestId = params.requestId
  const method = params.request.method.toUpperCase()
  const requestPath = normalizeUrlToPath(params.request.url)
  if (!requestPath) {
    await sendDebuggerCommand(tabId, 'Fetch.continueRequest', { requestId })
    return
  }

  const pageUrl = await getTabPageUrl(tabId)
  if (!pageUrl) {
    await sendDebuggerCommand(tabId, 'Fetch.continueRequest', { requestId })
    return
  }

  const matchedRule = await findMatchedMockRule(pageUrl, requestPath, method)
  if (!matchedRule) {
    await sendDebuggerCommand(tabId, 'Fetch.continueRequest', { requestId })
    return
  }

  if (matchedRule.latencyMs > 0) {
    await new Promise(resolve => setTimeout(resolve, matchedRule.latencyMs))
  }

  // 在 fulfill 前按解密规则中的可选脚本处理响应体
  const encryptedResponseBody = await applyOptionalResponseEncryption(tabId, params.request.url, matchedRule.responseBody)

  await sendDebuggerCommand(tabId, 'Fetch.fulfillRequest', {
    requestId,
    responseCode: matchedRule.status,
    responseHeaders: buildMockResponseHeaders(encryptedResponseBody),
    body: encodeBodyToBase64(encryptedResponseBody),
  })

  await increaseMockHitCount(matchedRule.id)
  sendMessage(DEVTOOLS_MESSAGE_TYPES.MOCK_HIT, {
    ruleId: matchedRule.id,
    method,
    requestPath,
    timestamp: Date.now(),
  })
}

// DevTools 会话启动：登记 tab 并根据全局开关决定是否 attach
addMessageListener(DEVTOOLS_MESSAGE_TYPES.MOCK_SESSION_START, async (payload) => {
  activeDevtoolsTabs.add(payload.tabId)
  await refreshAllTabAttachStates()
})

// DevTools 会话停止：立即清理该 tab 的 attach
addMessageListener(DEVTOOLS_MESSAGE_TYPES.MOCK_SESSION_STOP, async (payload) => {
  activeDevtoolsTabs.delete(payload.tabId)
  await detachDebugger(payload.tabId)
})

// 设置变化：刷新所有活跃 tab 的状态
addMessageListener(DEVTOOLS_MESSAGE_TYPES.MOCK_CONFIG_CHANGED, async () => {
  await refreshAllTabAttachStates()
})

// tab 被关闭时兜底清理
chrome.tabs.onRemoved.addListener(async (tabId) => {
  activeDevtoolsTabs.delete(tabId)
  await detachDebugger(tabId)
})

// debugger 被外部断开时同步清理本地状态
chrome.debugger.onDetach.addListener((debuggee) => {
  if (typeof debuggee.tabId === 'number') {
    attachedTabs.delete(debuggee.tabId)
    tabPageUrlCache.delete(debuggee.tabId)
  }
})

// 接收 CDP 事件并处理请求拦截
chrome.debugger.onEvent.addListener((debuggee, method, params) => {
  if (method !== 'Fetch.requestPaused') {
    return
  }

  // 仅处理活跃 DevTools tab 的请求，避免误影响其它页面
  if (typeof debuggee.tabId !== 'number' || !activeDevtoolsTabs.has(debuggee.tabId)) {
    return
  }

  // 使用 void 明确忽略 Promise，避免阻塞事件循环
  void handleRequestPaused(debuggee, params as FetchRequestPausedEvent)
})
