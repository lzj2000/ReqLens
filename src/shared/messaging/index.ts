/**
 * 扩展内部跨入口通信
 */
/** DevTools 消息类型常量表 */
export const DEVTOOLS_MESSAGE_TYPES = {
  NETWORK_REQUEST: 'devtools:network-request',
  MOCK_SESSION_START: 'devtools:mock-session-start',
  MOCK_SESSION_STOP: 'devtools:mock-session-stop',
  MOCK_CONFIG_CHANGED: 'devtools:mock-config-changed',
  MOCK_HIT: 'background:mock-hit',
} as const

/** DevTools 消息类型联合 */
export type DevtoolsMessageType = (typeof DEVTOOLS_MESSAGE_TYPES)[keyof typeof DEVTOOLS_MESSAGE_TYPES]

/** Mock 规则命中的广播载荷 */
export interface MockHitPayload {
  /** 命中的规则 ID */
  ruleId: string
  /** 命中的请求方法 */
  method: string
  /** 命中的请求路径（origin + pathname） */
  requestPath: string
  /** 命中时间戳（ms） */
  timestamp: number
}

/** DevTools 会话控制载荷 */
export interface MockSessionPayload {
  /** 当前 DevTools 对应的 tabId */
  tabId: number
}

/**
 * DevTools 采集到的网络请求完成事件
 * - 经过处理的精简数据，仅包含用户关注的核心字段
 */
export interface NetworkRequestPayload {
  /** 唯一标识符 */
  id: string
  /** 请求方法 (如 GET, POST, PUT, DELETE, PATCH, OPTIONS, HEAD 等，甚至可能是自定义方法) */
  method: string
  /** 完整 URL */
  url: string
  /** 查询参数 (通常为数组，但也可能因宿主环境差异表现为其他类型，UI 层需做兜底处理) */
  query: Array<{ name: string, value: string }> | string | null
  /** 请求体 (如果有) */
  body?: string
  /** 请求开始时间 (ISO 8601) */
  startTime: string
  /** 总耗时 (ms) */
  duration: number
  /** 响应内容 (文本形式) */
  responseBody?: string
  /** 响应体大小 (字节) */
  size: number
  /** HTTP 状态码 (如 200, 404, 500; 网络错误可能为 0) */
  status: number
  /** 是否命中 Mock 规则 */
  isMocked?: boolean
  /** 命中的 Mock 规则 ID */
  matchedMockRuleId?: string
  /** 命中 Mock 时的请求路径（origin + pathname） */
  matchedMockRequestPath?: string
  /** 命中 Mock 时的方法 */
  matchedMockMethod?: string
}

/** 消息路由表：每个 type 对应一个 payload 结构 */
interface MessageMap {
  [DEVTOOLS_MESSAGE_TYPES.NETWORK_REQUEST]: NetworkRequestPayload
  [DEVTOOLS_MESSAGE_TYPES.MOCK_SESSION_START]: MockSessionPayload
  [DEVTOOLS_MESSAGE_TYPES.MOCK_SESSION_STOP]: MockSessionPayload
  [DEVTOOLS_MESSAGE_TYPES.MOCK_CONFIG_CHANGED]: null
  [DEVTOOLS_MESSAGE_TYPES.MOCK_HIT]: MockHitPayload
}

/** 标准消息包裹结构 */
export interface MessageEnvelope<T extends keyof MessageMap> {
  type: T
  payload: MessageMap[T]
}

/**
 * 发送一条强类型消息
 * - type 与 payload 类型强绑定，避免业务层传播 unknown
 */
export function sendMessage<T extends keyof MessageMap>(type: T, payload: MessageMap[T]) {
  // 统一的消息结构，便于后续做转发/过滤
  const envelope: MessageEnvelope<T> = {
    type,
    payload,
  }

  chrome.runtime.sendMessage(envelope)
}

/** 指定 type 的 payload 回调 */
type MessageListener<T extends keyof MessageMap> = (payload: MessageMap[T]) => void

/**
 * 订阅指定 type 的消息，并返回取消订阅函数
 * - unknown 只存在于消息接收边界，并在此处收窄
 */
export function addMessageListener<T extends keyof MessageMap>(type: T, listener: MessageListener<T>) {
  // 适配 chrome.runtime.onMessage 的签名，避免在业务层暴露 unknown
  const wrapped = (message: unknown) => {
    if (!message || typeof message !== 'object') {
      return
    }

    // 最小化断言范围，仅用于提取 type/payload
    const value = message as { type?: unknown, payload?: unknown }
    if (value.type !== type) {
      return
    }

    // 命中 type 后再按映射表恢复 payload 类型
    listener(value.payload as MessageMap[T])
  }

  chrome.runtime.onMessage.addListener(wrapped)
  return () => chrome.runtime.onMessage.removeListener(wrapped)
}
