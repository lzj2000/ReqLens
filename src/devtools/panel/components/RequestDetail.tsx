import type { NetworkRequestPayload } from '../../../shared/messaging'
import React, { type ReactNode, useEffect, useState } from 'react'
import { decryptByRestrictedAes } from '../../../shared/decryption/restricted'
import { getDecryptionRules } from '../../../shared/storage'
import { cn } from '../../../shared/utils'

export interface RequestDetailProps {
  request: NetworkRequestPayload | null
}

interface DecryptedQuery {
  name: string
  value: string
}

/**
 * 为 query 列表生成稳定 key
 */
function attachQueryStableKeys(queryItems: DecryptedQuery[]): Array<DecryptedQuery & { stableKey: string }> {
  // 使用出现次数解决同名同值参数重复时的 key 冲突
  const keyCountMap = new Map<string, number>()
  return queryItems.map((queryItem) => {
    const baseKey = `${queryItem.name}-${queryItem.value}`
    const currentCount = keyCountMap.get(baseKey) ?? 0
    keyCountMap.set(baseKey, currentCount + 1)
    return {
      ...queryItem,
      stableKey: `${baseKey}-${currentCount}`,
    }
  })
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
  const [decryptedBody, setDecryptedBody] = useState<string | null>(null)
  const [decryptedResponse, setDecryptedResponse] = useState<string | null>(null)
  const [decryptedQuery, setDecryptedQuery] = useState<DecryptedQuery[] | null>(null)

  const cryptoJsCdnUrl = 'https://cdn.jsdelivr.net/npm/crypto-js@4.0.0/crypto-js.min.js'

  // 监听请求变化，尝试解密
  useEffect(() => {
    let mounted = true
    let retryTimerId: ReturnType<typeof setTimeout> | null = null

    if (!request) {
      setDecryptedBody(null)
      setDecryptedResponse(null)
      setDecryptedQuery(null)
      return
    }

    const tryDecrypt = async () => {
      try {
        const rules = await getDecryptionRules()

        // 1. 找出所有匹配且启用的规则
        const matchedRules = rules.filter(r => r.enabled && new RegExp(r.domainRegex).test(request.url))

        // 2. 按正则长度降序排序（越长越优先）
        matchedRules.sort((a, b) => b.domainRegex.length - a.domainRegex.length)

        // 3. 取第一个
        const matchedRule = matchedRules[0]

        if (!matchedRule) {
          setDecryptedBody(null)
          setDecryptedResponse(null)
          setDecryptedQuery(null)
          return
        }

        // 在目标页面上下文中执行解密逻辑

        const executeScript = (script: string, payload: unknown): Promise<unknown> => {
          return new Promise((resolve) => {
            // 构造要执行的代码字符串
            // 我们将 payload 和 script 包装在一个立即执行函数中，避免污染全局变量
            // 如果用户脚本引用 CryptoJS，则尝试向目标页面注入（受页面 CSP/网络影响，可能失败）
            // 为了安全和避免转义问题，我们使用 JSON.stringify 传递数据
            const maxRetries = 30
            const retryDelayMs = 100
            const shouldInjectCryptoJS = /\bCryptoJS\b/.test(script)

            const buildCode = () => {
              const cryptoInjection = shouldInjectCryptoJS
                ? `
                  const ensureCryptoJS = () => {
                    // 目标：让用户脚本在“CryptoJS 已就绪”时再执行；否则返回重试信号交给面板侧轮询
                    if (window.CryptoJS)
                      return window.CryptoJS

                    if (window.__reqlens_cryptojs_state === 'failed') {
                      // 注入失败通常由 CSP/网络/拦截导致，这里直接转成可识别的错误结构，避免无限重试
                      return { __reqlens_internal_error: 'CryptoJS 加载失败（可能被 CSP 阻止或网络不可用）' }
                    }

                    if (window.__reqlens_cryptojs_state !== 'loading') {
                      try {
                        // 用页面全局状态去重，避免多次 eval 触发重复插入 script
                        window.__reqlens_cryptojs_state = 'loading'

                        const existingScript = document.getElementById('__reqlens_cryptojs_script__')
                        if (!existingScript) {
                          const scriptEl = document.createElement('script')
                          scriptEl.id = '__reqlens_cryptojs_script__'
                          scriptEl.src = ${JSON.stringify(cryptoJsCdnUrl)}
                          scriptEl.async = true
                          scriptEl.onload = () => {
                            // 只标记 loaded；真正可用仍以 window.CryptoJS 是否存在为准
                            window.__reqlens_cryptojs_state = 'loaded'
                          }
                          scriptEl.onerror = () => {
                            window.__reqlens_cryptojs_state = 'failed'
                          }
                          const container = document.head || document.documentElement
                          container.appendChild(scriptEl)
                        }
                      }
                      catch {}
                    }

                    // CryptoJS 尚未可用：让面板侧稍后重试（避免在当前 eval 里同步等待/阻塞）
                    return { __reqlens_internal_retry: true }
                  }

                  const ensured = ensureCryptoJS()
                  if (ensured && typeof ensured === 'object' && '__reqlens_internal_error' in ensured)
                    return { __error: ensured.__reqlens_internal_error }

                  if (ensured && typeof ensured === 'object' && '__reqlens_internal_retry' in ensured)
                    return { __reqlens_internal_retry: true }
                `
                : ''

              const librariesSnippet = shouldInjectCryptoJS
                ? 'const libraries = { CryptoJS: window.CryptoJS };'
                : 'const libraries = {};'

              return `
                (function() {
                  try {
                    const input = ${JSON.stringify(payload)};
                    ${cryptoInjection}
                    ${librariesSnippet}

                    // 用户脚本体
                    // 我们将用户脚本包装在一个函数中
                    const userFunc = new Function('input', 'libraries', ${JSON.stringify(script)});
                    const result = userFunc(input, libraries);

                    // 对于对象/数组，直接返回（eval 会自动序列化基本类型，但对于复杂对象可能需要 stringify）
                    // 这里的 result 会被 chrome.devtools API 序列化传回
                    return result;
                  } catch (e) {
                    // 如果是对象/数组解密失败，返回特定错误结构以便前端判断
                    return { __error: e.message };
                  }
                })()
              `
            }

            const runEval = (attempt: number) => {
              // 检查 API 是否可用（在非 DevTools 环境下不可用）
              if (typeof chrome === 'undefined' || !chrome.devtools || !chrome.devtools.inspectedWindow) {
                console.warn('[ReqLens] chrome.devtools.inspectedWindow.eval not available')
                resolve('[Internal Error: DevTools API not available]')
                return
              }

              chrome.devtools.inspectedWindow.eval(buildCode(), (result, exceptionInfo) => {
                if (exceptionInfo) {
                  console.error('[ReqLens] Eval failed:', exceptionInfo)
                  if (exceptionInfo.isError && exceptionInfo.description) {
                    resolve(`[Eval Error]: ${exceptionInfo.description}`)
                  }
                  else if (exceptionInfo.value) {
                    resolve(`[Eval Error]: ${exceptionInfo.value}`)
                  }
                  else {
                    resolve('[Eval Error]: Unknown error')
                  }
                  return
                }

                if (result && typeof result === 'object' && '__reqlens_internal_retry' in result) {
                  if (attempt >= maxRetries) {
                    resolve('[Script Error]: CryptoJS 加载超时')
                    return
                  }
                  retryTimerId = setTimeout(() => runEval(attempt + 1), retryDelayMs)
                  return
                }

                // 检查是否有脚本内部捕获的错误
                if (result && typeof result === 'object' && '__error' in result) {
                  resolve(`[Script Error]: ${(result as { __error: string }).__error}`)
                }
                else {
                  resolve(result)
                }
              })
            }

            runEval(0)
          })
        }

        const isRestrictedMode = matchedRule.mode === 'restricted'

        if (isRestrictedMode) {
          if (request.body) {
            const requestRestrictedConfig = matchedRule.restrictedConfig?.request
            if (requestRestrictedConfig) {
              try {
                const decryptedRequest = await decryptByRestrictedAes(request.body, requestRestrictedConfig)
                if (mounted)
                  setDecryptedBody(decryptedRequest)
              }
              catch (requestError) {
                const message = requestError instanceof Error ? requestError.message : String(requestError)
                if (mounted)
                  setDecryptedBody(`[Restricted Error]: ${message}`)
              }
            }
            else if (mounted) {
              setDecryptedBody('[Restricted Error]: Request AES 配置缺失')
            }
          }
          else if (mounted) {
            setDecryptedBody(null)
          }

          if (request.responseBody) {
            const responseRestrictedConfig = matchedRule.restrictedConfig?.response
            if (responseRestrictedConfig) {
              try {
                const decryptedResponseBody = await decryptByRestrictedAes(request.responseBody, responseRestrictedConfig)
                if (mounted)
                  setDecryptedResponse(decryptedResponseBody)
              }
              catch (responseError) {
                const message = responseError instanceof Error ? responseError.message : String(responseError)
                if (mounted)
                  setDecryptedResponse(`[Restricted Error]: ${message}`)
              }
            }
            else if (mounted) {
              setDecryptedResponse('[Restricted Error]: Response AES 配置缺失')
            }
          }
          else if (mounted) {
            setDecryptedResponse(null)
          }

          if (request.query && request.query.length > 0) {
            const queryRestrictedConfig = matchedRule.restrictedConfig?.query
            if (queryRestrictedConfig) {
              const decryptedQueryResult = await Promise.all(request.query.map(async (queryItem: DecryptedQuery) => {
                // 单个 query 解密失败时仅影响当前项，避免整组回退
                try {
                  const decryptedValue = await decryptByRestrictedAes(queryItem.value, queryRestrictedConfig)
                  return {
                    name: queryItem.name,
                    value: decryptedValue,
                  }
                }
                catch (queryError) {
                  const message = queryError instanceof Error ? queryError.message : String(queryError)
                  return {
                    name: queryItem.name,
                    value: `[Restricted Error]: ${message}`,
                  }
                }
              }))
              if (mounted)
                setDecryptedQuery(decryptedQueryResult)
            }
            else if (mounted) {
              setDecryptedQuery(null)
            }
          }
          else if (mounted) {
            setDecryptedQuery(null)
          }

          return
        }

        if (request.body) {
          const result = await executeScript(matchedRule.requestScript, request.body)
          if (mounted)
            setDecryptedBody(typeof result === 'string' ? result : JSON.stringify(result, null, 2))
        }

        if (request.responseBody) {
          const result = await executeScript(matchedRule.responseScript, request.responseBody)
          if (mounted)
            setDecryptedResponse(typeof result === 'string' ? result : JSON.stringify(result, null, 2))
        }

        if (request.query && request.query.length > 0 && matchedRule.queryScript) {
          const result = await executeScript(matchedRule.queryScript, request.query)
          if (mounted) {
            if (Array.isArray(result)) {
              setDecryptedQuery(result as DecryptedQuery[])
            }
            else if (typeof result === 'string' && result.startsWith('[Eval Error]')) {
              // 简单起见，如果不是数组，就不显示解密结果
              console.warn('[ReqLens] Query decryption failed or returned non-array:', result)
              setDecryptedQuery(null)
            }
            else {
              setDecryptedQuery(null)
            }
          }
        }
        else {
          if (mounted)
            setDecryptedQuery(null)
        }
      }
      catch (err) {
        console.error('[ReqLens] tryDecrypt failed:', err)
      }
    }

    tryDecrypt()

    return () => {
      mounted = false
      if (retryTimerId)
        clearTimeout(retryTimerId)
    }
  }, [request])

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
            <Tabs defaultTab={decryptedQuery ? 'decrypted' : 'raw'}>
              <Tab id="raw" label="Raw">
                {Array.isArray(request.query)
                  ? (
                      request.query.length > 0
                        ? (
                            attachQueryStableKeys(request.query).map(q => (
                              <Row key={q.stableKey} label={q.name} value={q.value} />
                            ))
                          )
                        : (
                            <div className="text-xs text-gray-400 italic">No query parameters</div>
                          )
                    )
                  : (
                    // 如果不是数组，直接以 JSON 格式展示原始值
                      <CodeBlock content={typeof request.query === 'string' ? request.query : JSON.stringify(request.query, null, 2)} />
                    )}
              </Tab>
              {decryptedQuery && (
                <Tab id="decrypted" label="Decrypted ✨">
                  {attachQueryStableKeys(decryptedQuery).map(q => (
                    <Row key={q.stableKey} label={q.name} value={q.value} />
                  ))}
                </Tab>
              )}
            </Tabs>
          </Section>
        )}

        {/* Request Body */}
        {request.body && (
          <Section title="Request Payload">
            <Tabs defaultTab={decryptedBody ? 'decrypted' : 'raw'}>
              <Tab id="raw" label="Raw">
                <CodeBlock content={request.body} />
              </Tab>
              {decryptedBody && (
                <Tab id="decrypted" label="Decrypted ✨">
                  <CodeBlock content={decryptedBody} />
                </Tab>
              )}
            </Tabs>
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
            <Tabs defaultTab={decryptedResponse ? 'decrypted' : 'raw'}>
              <Tab id="raw" label="Raw">
                <CodeBlock content={request.responseBody} highlight={responseSearch} />
              </Tab>
              {decryptedResponse && (
                <Tab id="decrypted" label="Decrypted ✨">
                  <CodeBlock content={decryptedResponse} highlight={responseSearch} />
                </Tab>
              )}
            </Tabs>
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
      let currentOffset = 0
      displayContent = parts.map((part) => {
        const key = `${part}-${currentOffset}`
        currentOffset += part.length
        const isMatch = part.toLowerCase() === highlight.toLowerCase()
        if (isMatch) {
          return (
            <mark key={key} className="bg-yellow-200 text-black rounded-sm px-0.5 mx-[-2px]">
              {part}
            </mark>
          )
        }

        return part
      })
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

// 简单的 Tabs 组件
function Tabs({ defaultTab, children }: { defaultTab: string, children: ReactNode }) {
  const [activeTab, setActiveTab] = useState(defaultTab)

  // 使用 React.Children.map 来避免直接操作 children 数组的风险
  // eslint-disable-next-line react/no-children-to-array
  const tabs = React.Children.toArray(children) as React.ReactElement[]
  const activeContent = tabs.find(tab => tab.props.id === activeTab)?.props.children

  return (
    <div>
      <div className="flex space-x-1 mb-2 border-b border-gray-200 dark:border-gray-700">
        {tabs.map(tab => (
          <button
            type="button"
            key={tab.props.id}
            onClick={() => setActiveTab(tab.props.id)}
            className={cn(
              'px-3 py-1 text-xs font-medium border-b-2 transition-colors',
              activeTab === tab.props.id
                ? 'border-blue-500 text-blue-600 dark:text-blue-400'
                : 'border-transparent text-gray-500 hover:text-gray-700 dark:hover:text-gray-300',
            )}
          >
            {tab.props.label}
          </button>
        ))}
      </div>
      {activeContent}
    </div>
  )
}

function Tab({ children }: { id: string, label: string, children: ReactNode }) {
  return <>{children}</>
}
