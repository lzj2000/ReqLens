/**
 * DevTools 入口脚本
 * - 创建自定义 Network 面板
 * - 通过 chrome.devtools.network 采集网络请求并上报给扩展内部
 */
import { DEVTOOLS_MESSAGE_TYPES, type DevtoolsNetworkRequestFinishedPayload, sendMessage } from '../shared/messaging'

/** 注册 Network 面板入口，panel.html 中挂载 React UI */
chrome.devtools.panels.create('Network', '', 'panel.html')


/**
 * 监听被调试页面的网络请求（包含 XHR / fetch）
 * 将请求完成后的 HAR entry 通过 messaging 发送给 DevTools 面板
 */
chrome.devtools.network.onRequestFinished.addListener((request) => {
  // 去掉 getContent（函数不可序列化），并把 entry 转成纯数据对象再转发
  const payload = JSON.parse(JSON.stringify(request)) as DevtoolsNetworkRequestFinishedPayload

  sendMessage(DEVTOOLS_MESSAGE_TYPES.NETWORK_REQUEST, payload)
})
