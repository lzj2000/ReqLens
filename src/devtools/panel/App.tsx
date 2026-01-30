// DevTools Network 面板根组件：负责订阅网络事件并做最简单的输出
import { useEffect } from 'react'
import { addMessageListener, DEVTOOLS_MESSAGE_TYPES } from '../../shared/messaging'

/** Network 面板入口组件 */
export default function App() {
  useEffect(() => {
    console.warn('[devtools:network-request] App mounted')
  }, [])
  // 挂载时订阅网络请求消息，卸载时自动取消
  useEffect(() => {
    const unsubscribe = addMessageListener(DEVTOOLS_MESSAGE_TYPES.NETWORK_REQUEST, (payload) => {
      console.warn('[devtools:network-request]', payload)
    })

    return unsubscribe
  }, [])

  // UI 先保留占位，后续再扩展为列表展示网络请求
  return (
    <div>DevTools Network 面板占位</div>
  )
}
