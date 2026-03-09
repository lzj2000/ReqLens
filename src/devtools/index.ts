/**
 * DevTools 入口脚本
 * - 创建自定义 Network 面板
 * - 通过 chrome.devtools.network 采集网络请求并上报给扩展内部
 */
import {
  addMessageListener,
  DEVTOOLS_MESSAGE_TYPES,
  type MockHitPayload,
  type NetworkRequestPayload,
  sendMessage,
} from '../shared/messaging'
import { getBoundaryFromContentType, normalizeUrlToPath, parseMultipartBody } from '../shared/utils'

/** 注册 Network 面板入口，panel.html 中挂载 React UI */
chrome.devtools.panels.create(
  'ReqLens',
  '',
  'panel.html',
)

/** 当前 DevTools 对应的 tabId */
const currentTabId = chrome.devtools.inspectedWindow.tabId
/** 最近命中事件缓存窗口（毫秒） */
const MOCK_HIT_WINDOW_MS = 5000
/** 最近命中的 Mock 记录 */
const recentMockHits: MockHitPayload[] = []

/**
 * 发送当前 DevTools 会话启动消息
 */
function notifyMockSessionStart() {
  sendMessage(DEVTOOLS_MESSAGE_TYPES.MOCK_SESSION_START, { tabId: currentTabId })
}

/**
 * 发送当前 DevTools 会话关闭消息
 */
function notifyMockSessionStop() {
  sendMessage(DEVTOOLS_MESSAGE_TYPES.MOCK_SESSION_STOP, { tabId: currentTabId })
}

/**
 * 清理超时的 Mock 命中缓存，避免无限增长
 */
function cleanupExpiredMockHits(now: number) {
  while (recentMockHits.length > 0) {
    const firstItem = recentMockHits[0]
    if (now - firstItem.timestamp <= MOCK_HIT_WINDOW_MS) {
      break
    }
    recentMockHits.shift()
  }
}

/**
 * 根据请求信息推断是否来自 Mock 命中
 */
function getMatchedMockInfo(method: string, url: string): {
  isMocked: boolean
  ruleId?: string
  requestPath?: string
  matchedMethod?: string
} {
  // 先清理过期缓存，避免误判
  const now = Date.now()
  cleanupExpiredMockHits(now)

  // 请求路径按 origin + pathname 规范化
  const normalizedPath = normalizeUrlToPath(url)
  if (!normalizedPath) {
    return { isMocked: false }
  }

  // 使用倒序扫描，优先匹配最近命中
  for (let index = recentMockHits.length - 1; index >= 0; index -= 1) {
    const hit = recentMockHits[index]
    if (hit.requestPath === normalizedPath && hit.method === method.toUpperCase()) {
      return {
        isMocked: true,
        ruleId: hit.ruleId,
        requestPath: hit.requestPath,
        matchedMethod: hit.method,
      }
    }
  }

  return { isMocked: false }
}

// 在 DevTools 打开时立即通知 background 建立会话
notifyMockSessionStart()

// 在 DevTools 页面即将卸载时通知 background 清理 attach
window.addEventListener('beforeunload', () => {
  notifyMockSessionStop()
})

// 监听 background 上报的 Mock 命中事件
addMessageListener(DEVTOOLS_MESSAGE_TYPES.MOCK_HIT, (payload) => {
  const now = Date.now()
  // 存入最近命中列表，供网络采集时标记 mocked
  recentMockHits.push(payload)
  cleanupExpiredMockHits(now)
})

/**
 * 监听被调试页面的网络请求
 */
chrome.devtools.network.onRequestFinished.addListener((request) => {
  // 仅采集 fetch 和 xhr 请求，忽略图片/CSS/JS 等静态资源
  const resourceType = request._resourceType?.toLowerCase()
  if (resourceType !== 'fetch' && resourceType !== 'xhr') {
    return
  }

  // 获取响应内容（异步）
  request.getContent((content) => {
    // 处理请求体：如果是二进制或过大，则不回传完整内容
    const postData = request.request.postData
    let body = postData?.text
    const mimeType = postData?.mimeType?.toLowerCase() || ''

    // 常见二进制类型列表
    const binaryMimeTypes = [
      'application/octet-stream',
      'image/',
      'audio/',
      'video/',
      'application/pdf',
      'application/zip',
    ]

    // 特殊处理 multipart/form-data
    if (mimeType && mimeType.startsWith('multipart/form-data')) {
      try {
        // 尝试提取 header 中的 boundary
        const contentTypeHeader = request.request.headers.find(h => h.name.toLowerCase() === 'content-type')?.value || ''
        const boundary = getBoundaryFromContentType(contentTypeHeader)
        // 解析并替换 body 为格式化后的 JSON 字符串
        if (body) {
          body = parseMultipartBody(body, boundary)
        }
      }
      catch {
        // 解析失败则回退到提示信息，避免抛错中断采集
        body = `[Failed to parse multipart data: ${mimeType}]`
      }
    }
    else if (mimeType && binaryMimeTypes.some(type => mimeType.startsWith(type))) {
      body = `[Binary data or complex payload: ${mimeType}]`
    }

    // 根据最近命中缓存推断 mocked 状态
    const matchedMock = getMatchedMockInfo(request.request.method, request.request.url)

    // 构造统一的消息载荷
    const payload: NetworkRequestPayload = {
      id: crypto.randomUUID(),
      method: request.request.method,
      url: request.request.url,
      query: request.request.queryString,
      body,
      startTime: request.startedDateTime,
      duration: request.time,
      status: request.response.status,
      size: request.response.bodySize > 0 ? request.response.bodySize : (request.response.content.size || 0),
      responseBody: content ?? undefined,
      isMocked: matchedMock.isMocked,
      matchedMockRuleId: matchedMock.ruleId,
      matchedMockRequestPath: matchedMock.requestPath,
      matchedMockMethod: matchedMock.matchedMethod,
    }

    sendMessage(DEVTOOLS_MESSAGE_TYPES.NETWORK_REQUEST, payload)
  })
})
