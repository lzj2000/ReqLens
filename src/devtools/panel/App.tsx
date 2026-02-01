// DevTools Network 面板根组件：负责订阅网络事件并做最简单的输出
import { useEffect, useState } from 'react'
import { addMessageListener, DEVTOOLS_MESSAGE_TYPES, type NetworkRequestPayload } from '../../shared/messaging'
import { RequestDetail } from './components/RequestDetail'
import { RequestList } from './components/RequestList'
import { SettingsModal } from './components/SettingsModal'
import { SplitPane } from './components/SplitPane'

/** Network 面板入口组件 */
export default function App() {
  const [requests, setRequests] = useState<NetworkRequestPayload[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [filterText, setFilterText] = useState('')
  const [isSettingsOpen, setIsSettingsOpen] = useState(false)

  // 挂载时订阅网络请求消息，卸载时自动取消
  useEffect(() => {
    const unsubscribe = addMessageListener(DEVTOOLS_MESSAGE_TYPES.NETWORK_REQUEST, (payload) => {
      setRequests(prev => [...prev, payload])
    })

    return unsubscribe
  }, [])

  const selectedRequest = requests.find(r => r.id === selectedId) || null

  // 过滤请求
  const filteredRequests = requests.filter((req) => {
    if (!filterText)
      return true
    return req.url.toLowerCase().includes(filterText.toLowerCase())
  })

  return (
    <div className="h-screen w-full flex flex-col bg-white dark:bg-gray-900 text-slate-900 dark:text-slate-100">
      <div className="flex-none h-8 border-b border-gray-200 dark:border-gray-700 flex items-center px-4 space-x-4">
        <h1 className="font-bold text-sm">ReqLens</h1>

        {/* 过滤器输入框 */}
        <input
          type="text"
          placeholder="Filter"
          value={filterText}
          onChange={e => setFilterText(e.target.value)}
          className="h-6 px-2 text-xs bg-gray-100 dark:bg-gray-800 border border-transparent focus:border-blue-500 rounded outline-none text-gray-900 dark:text-gray-100 w-48 transition-all"
        />

        <div className="text-xs text-gray-500">
          {filteredRequests.length}
          {' '}
          /
          {' '}
          {requests.length}
          {' '}
          requests
        </div>
        <div className="flex-1" />
        <button
          type="button"
          onClick={() => setIsSettingsOpen(true)}
          className="text-xs px-2 py-1 mr-2 hover:bg-gray-100 dark:hover:bg-gray-800 rounded text-gray-600 dark:text-gray-400"
        >
          ⚙️ Settings
        </button>
        <button
          type="button"
          onClick={() => {
            setRequests([])
            setSelectedId(null)
          }}
          className="text-xs px-2 py-1 hover:bg-gray-100 dark:hover:bg-gray-800 rounded text-gray-600 dark:text-gray-400"
        >
          Clear
        </button>
      </div>

      <div className="flex-1 overflow-hidden">
        <SplitPane initialSize={400}>
          <RequestList
            requests={filteredRequests}
            selectedId={selectedId}
            onSelect={setSelectedId}
          />
          <RequestDetail request={selectedRequest} />
        </SplitPane>
      </div>

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
      />
    </div>
  )
}
