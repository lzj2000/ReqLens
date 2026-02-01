/**
 * DevTools 入口脚本
 * - 创建自定义 Network 面板
 * - 通过 chrome.devtools.network 采集网络请求并上报给扩展内部
 */
import { DEVTOOLS_MESSAGE_TYPES, type NetworkRequestPayload, sendMessage } from '../shared/messaging'
import { getBoundaryFromContentType, parseMultipartBody } from '../shared/utils'

/** 注册 Network 面板入口，panel.html 中挂载 React UI */
chrome.devtools.panels.create(
  'ReqLens',
  '',
  'panel.html',
)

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
      catch (e) {
        console.error('Failed to parse multipart body', e)
        // 解析失败则回退到原始文本或提示
        body = `[Failed to parse multipart data: ${mimeType}]`
      }
    }
    else if (mimeType && binaryMimeTypes.some(type => mimeType.startsWith(type))) {
      body = `[Binary data or complex payload: ${mimeType}]`
    }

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
      responseBody: content ?? undefined, // content 可能是 null
    }

    sendMessage(DEVTOOLS_MESSAGE_TYPES.NETWORK_REQUEST, payload)
  })
})
