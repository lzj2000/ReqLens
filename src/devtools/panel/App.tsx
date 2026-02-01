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
      <div className="flex-none h-10 border-b border-gray-200 dark:border-gray-700 flex items-center px-4 space-x-4 bg-white dark:bg-gray-900 shadow-sm z-10">
        <h1 className="font-bold text-sm text-gray-900 dark:text-gray-100 flex items-center">
          <span className="text-blue-600 mr-1.5 text-lg">🔍</span>
          ReqLens
        </h1>

        {/* 过滤器输入框 */}
        <input
          type="text"
          placeholder="Filter"
          value={filterText}
          onChange={e => setFilterText(e.target.value)}
          className="h-7 px-3 text-xs bg-gray-100 dark:bg-gray-800 border border-transparent focus:border-blue-500 rounded-md outline-none text-gray-900 dark:text-gray-100 w-64 transition-all placeholder:text-gray-400"
        />

        <div className="text-xs text-gray-500 font-medium">
          {filteredRequests.length}
          <span className="mx-1 text-gray-300">/</span>
          {requests.length}
          {' '}
          requests
        </div>
        <div className="flex-1" />
        <button
          type="button"
          onClick={() => setIsSettingsOpen(true)}
          className="text-xs px-3 py-1.5 mr-2 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-md text-gray-600 dark:text-gray-400 font-medium transition-colors flex items-center"
        >
          <span className="mr-1.5">⚙️</span>
          Settings
        </button>
        <button
          type="button"
          onClick={() => {
            setRequests([])
            setSelectedId(null)
          }}
          className="text-xs px-3 py-1.5 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-md text-gray-600 dark:text-gray-400 hover:text-red-600 dark:hover:text-red-400 font-medium transition-colors flex items-center"
        >
          <span className="mr-1.5">🗑️</span>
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
