import type { NetworkRequestPayload } from '../../../shared/messaging'
import { cn } from '../../../shared/utils'

interface RequestListProps {
  requests: NetworkRequestPayload[]
  selectedId: string | null
  onSelect: (id: string) => void
}

function formatSize(bytes: number): string {
  if (bytes < 1024)
    return `${bytes} B`
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return `${Number.parseFloat((bytes / k ** i).toFixed(1))} ${sizes[i]}`
}

export function RequestList({ requests, selectedId, onSelect }: RequestListProps) {
  return (
    <div className="flex flex-col h-full bg-white dark:bg-gray-900">
      {/* 表头 */}
      <div className="flex items-center h-8 px-2 border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-xs font-medium text-gray-500 dark:text-gray-400">
        <div className="w-16 flex-shrink-0">Method</div>
        <div className="w-12 flex-shrink-0">Status</div>
        <div className="flex-1 px-2 truncate">Name</div>
        <div className="w-16 flex-shrink-0 text-right">Size</div>
        <div className="w-16 flex-shrink-0 text-right">Time</div>
      </div>

      {/* 列表内容 */}
      <div className="flex-1 overflow-y-auto">
        {requests.map((req) => {
          const id = req.id
          const isSelected = selectedId === id
          // 获取文件名和 Query 字符串
          const urlParts = req.url.split('/')
          const fileName = urlParts.pop() || req.url
          // 如果文件名包含 ?，说明已经有了 query，分割一下
          const [pathName, queryString] = fileName.split('?')
          // 如果没有从文件名里分出来，就尝试从原始 URL 里拿（针对 / 结尾的情况）
          const displayQuery = queryString ? `?${queryString}` : (req.url.includes('?') ? `?${req.url.split('?')[1]}` : '')

          return (
            <div
              key={id}
              onClick={() => onSelect(id)}
              className={cn(
                'flex items-center h-7 px-2 border-b border-gray-100 dark:border-gray-800 cursor-pointer text-xs hover:bg-gray-50 dark:hover:bg-gray-800 group',
                isSelected && 'bg-blue-50 dark:bg-blue-900/20 hover:bg-blue-50 dark:hover:bg-blue-900/20',
              )}
            >
              <div className={cn(
                'w-16 flex-shrink-0 font-medium',
                req.method === 'GET' && 'text-blue-600',
                req.method === 'POST' && 'text-purple-600',
                req.method === 'DELETE' && 'text-red-600',
                req.method === 'PUT' && 'text-orange-600',
              )}
              >
                {req.method}
              </div>

              <div className={cn(
                'w-12 flex-shrink-0',
                req.status >= 200 && req.status < 300 && 'text-green-600',
                req.status >= 300 && req.status < 400 && 'text-yellow-600',
                req.status >= 400 && 'text-red-600',
              )}
              >
                {req.status}
              </div>

              <div className="flex-1 px-2 min-w-0 truncate" title={req.url}>
                <span className="font-medium text-gray-700 dark:text-gray-300">
                  {pathName || '/'}
                </span>
                {displayQuery && (
                  <span className="ml-1 text-gray-400 dark:text-gray-500">
                    {displayQuery}
                  </span>
                )}
              </div>

              <div className="w-16 flex-shrink-0 text-right text-gray-500">
                {formatSize(req.size)}
              </div>

              <div className="w-16 flex-shrink-0 text-right text-gray-500">
                {(req.duration / 1000).toFixed(2)}
                s
              </div>
            </div>
          )
        })}

        {requests.length === 0 && (
          <div className="p-4 text-center text-gray-400 text-xs">
            Waiting for requests...
          </div>
        )}
      </div>
    </div>
  )
}
