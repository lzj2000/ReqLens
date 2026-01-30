/**
 * 扩展内部跨入口通信
 */
/** DevTools 消息类型常量表 */
export const DEVTOOLS_MESSAGE_TYPES = {
  NETWORK_REQUEST: 'devtools:network-request',
}

/** DevTools 消息类型联合 */
export type DevtoolsMessageType = (typeof DEVTOOLS_MESSAGE_TYPES)[keyof typeof DEVTOOLS_MESSAGE_TYPES]

/**
 * DevTools 采集到的网络请求完成事件
 * - 基于 HAR Entry（不包含 getContent 函数），字段更完整
 * - 注意：默认不建议在控制台/持久化中打印或存储敏感字段（如 query、cookie、token）
 */
export type DevtoolsNetworkRequestFinishedPayload = chrome.devtools.network.HAREntry

/** 消息路由表：每个 type 对应一个 payload 结构 */
interface MessageMap {
  [DEVTOOLS_MESSAGE_TYPES.NETWORK_REQUEST]: DevtoolsNetworkRequestFinishedPayload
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
