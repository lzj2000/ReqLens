import type { NetworkRequestPayload } from '../../../shared/messaging'
import React, { type JSX, type ReactNode, useState } from 'react'

interface RequestDetailProps {
  request: NetworkRequestPayload | null
}

function formatSize(bytes: number): string {
  if (bytes < 1024)
    return `${bytes} B`
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return `${Number.parseFloat((bytes / k ** i).toFixed(1))} ${sizes[i]}`
}

export function RequestDetail({ request }: RequestDetailProps) {
  const [responseSearch, setResponseSearch] = useState('')

  if (!request) {
    return (
      <div className="flex items-center justify-center h-full text-gray-400 text-xs">
        Select a request to view details
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full bg-white dark:bg-gray-900 border-l border-gray-200 dark:border-gray-700">
      <div className="flex-1 overflow-y-auto p-4 space-y-6">

        {/* General Info */}
        <Section title="General">
          <div>
            <Row label="Request URL" value={request.url} />
            <Row label="Request Method" value={request.method} />
            <Row label="Status Code" value={request.status} />
            <Row label="Size" value={formatSize(request.size)} />
            <Row label="Duration" value={`${(request.duration / 1000).toFixed(2)}s`} />
          </div>
        </Section>

        {/* Query Parameters */}
        {request.query && (
          <Section title="Query Parameters">
            {Array.isArray(request.query) ? (
              request.query.length > 0
                ? (
                    request.query.map((q, i) => (
                      <Row key={i} label={q.name} value={q.value} />
                    ))
                  )
                : (
                    <div className="text-xs text-gray-400 italic">No query parameters</div>
                  )
            ) : (
              // 如果不是数组，直接以 JSON 格式展示原始值
              <CodeBlock content={typeof request.query === 'string' ? request.query : JSON.stringify(request.query, null, 2)} />
            )}
          </Section>
        )}

        {/* Request Body */}
        {request.body && (
          <Section title="Request Payload">
            <CodeBlock content={request.body} />
          </Section>
        )}

        {/* Response Body */}
        {request.responseBody && (
          <Section
            title="Response"
            actions={(
              <div className="flex items-center space-x-2">
                <input
                  type="text"
                  placeholder="Find in response..."
                  value={responseSearch}
                  onChange={e => setResponseSearch(e.target.value)}
                  className="h-5 px-1.5 text-[10px] bg-gray-100 dark:bg-gray-800 border border-transparent focus:border-blue-500 rounded outline-none text-gray-900 dark:text-gray-100 w-32 transition-all placeholder:text-gray-400"
                />
              </div>
            )}
          >
            <CodeBlock content={request.responseBody} highlight={responseSearch} />
          </Section>
        )}
      </div>
    </div>
  )
}

export interface SectionProps {
  title: string
  actions?: ReactNode
  children: React.ReactNode
}

export function Section({ title, actions, children }: SectionProps) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-bold text-gray-900 dark:text-gray-100 uppercase tracking-wider select-none">
          {title}
        </h3>
        {actions}
      </div>
      <div className="space-y-1">
        {children}
      </div>
    </div>
  )
}

function Row({ label, value }: { label: string, value: string | number }) {
  return (
    <div className="flex text-xs group">
      <div className="w-32 flex-shrink-0 font-medium text-gray-500 dark:text-gray-400 select-none">
        {label}
        :
      </div>
      <div className="flex-1 text-gray-700 dark:text-gray-300 break-all select-text font-mono">
        {value}
      </div>
    </div>
  )
}

function CodeBlock({ content, highlight }: { content: string, highlight?: string }) {
  let formatted = content
  try {
    // 尝试格式化 JSON
    formatted = JSON.stringify(JSON.parse(content), null, 2)
  }
  catch {
    // 不是 JSON 就保持原样
  }

  // 如果有搜索词，进行高亮处理
  let displayContent: ReactNode = formatted
  if (highlight && highlight.trim()) {
    try {
      const regex = new RegExp(`(${highlight.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi')
      const parts = formatted.split(regex)
      displayContent = parts.map((part, i) =>
        regex.test(part)
          ? (
              <mark key={i} className="bg-yellow-200 text-black rounded-sm px-0.5 mx-[-2px]">
                {part}
              </mark>
            )
          : (
              part
            ),
      )
    }
    catch {
      // 正则错误时忽略高亮
    }
  }

  return (
    <pre className="p-2 bg-gray-50 dark:bg-gray-800 rounded border border-gray-200 dark:border-gray-700 text-xs font-mono whitespace-pre-wrap break-all text-gray-700 dark:text-gray-300">
      {displayContent}
    </pre>
  )
}
