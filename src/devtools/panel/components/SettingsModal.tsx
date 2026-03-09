import { type ChangeEvent, useEffect, useMemo, useRef, useState } from 'react'
import { defaultRules } from '../../../../rules.config'
import { DEVTOOLS_MESSAGE_TYPES, sendMessage } from '../../../shared/messaging'
import {
  type DecryptionRule,
  DEFAULT_MOCK_RULE,
  getDecryptionRules,
  getMockGlobalEnabled,
  getMockRules,
  type MockMethod,
  type MockRule,
  saveDecryptionRules,
  saveMockGlobalEnabled,
  saveMockRules,
} from '../../../shared/storage'
import { cn, normalizeUrlToPath } from '../../../shared/utils'

interface SettingsModalProps {
  isOpen: boolean
  onClose: () => void
}

/** 设置页主标签 */
type SettingsTab = 'decryption' | 'mock'
/** 解密脚本编辑标签 */
type DecryptionScriptTab = 'request' | 'response' | 'query'

/**
 * 转义正则字面量中的特殊字符
 */
function escapeRegexLiteral(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * 根据页面 URL 生成默认的域名匹配正则
 */
function buildDefaultPageUrlRegex(pageUrl: string): string {
  try {
    const parsedUrl = new URL(pageUrl)
    const escapedHost = escapeRegexLiteral(parsedUrl.host)
    return `^https?://${escapedHost}(?:/|$)`
  }
  catch {
    return ''
  }
}

/** 解密脚本模板 */
const DEFAULT_SCRIPT_TEMPLATE = `// input: string (encrypted content)
// libraries: { CryptoJS }
// return: string (decrypted content)

try {
  return input;
} catch (e) {
  return 'Error: ' + e.message;
}`

/** Query 脚本模板 */
const DEFAULT_QUERY_SCRIPT_TEMPLATE = `// input: Array<{name: string, value: string}>
// libraries: { CryptoJS?: any }
// return: Array<{name: string, value: string}>

try {
  return input
} catch (e) {
  return [{ name: '__error', value: String(e && e.message ? e.message : e) }]
}`

/** Mock 方法选项 */
const MOCK_METHOD_OPTIONS: MockMethod[] = ['ALL', 'GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD']

/**
 * 校验字符串是否为 MockMethod
 */
function isMockMethod(value: string): value is MockMethod {
  return MOCK_METHOD_OPTIONS.includes(value as MockMethod)
}

/**
 * 校验导入对象是否符合 MockRule 结构
 */
function isMockRuleRecord(value: unknown): value is MockRule {
  if (!value || typeof value !== 'object') {
    return false
  }

  const record = value as Record<string, unknown>
  if (typeof record.id !== 'string') {
    return false
  }

  if (typeof record.enabled !== 'boolean') {
    return false
  }

  if (typeof record.pageUrlRegex !== 'string' || typeof record.requestPath !== 'string') {
    return false
  }

  if (typeof record.status !== 'number' || typeof record.responseBody !== 'string') {
    return false
  }

  if (typeof record.latencyMs !== 'number' || typeof record.hitCount !== 'number') {
    return false
  }

  if (typeof record.method !== 'string' || !isMockMethod(record.method)) {
    return false
  }

  return true
}

/**
 * 设置弹窗组件
 */
export function SettingsModal({ isOpen, onClose }: SettingsModalProps) {
  /** 解密规则列表状态 */
  const [decryptionRules, setDecryptionRules] = useState<DecryptionRule[]>([])
  /** Mock 规则列表状态 */
  const [mockRules, setMockRules] = useState<MockRule[]>([])
  /** Mock 全局开关状态 */
  const [isMockGlobalEnabled, setIsMockGlobalEnabled] = useState(false)

  /** 当前编辑中的解密规则 ID */
  const [editingDecryptionId, setEditingDecryptionId] = useState<string | null>(null)
  /** 当前编辑中的解密规则草稿 */
  const [decryptionEditForm, setDecryptionEditForm] = useState<DecryptionRule | null>(null)

  /** 当前编辑中的 Mock 规则 ID */
  const [editingMockId, setEditingMockId] = useState<string | null>(null)
  /** 当前编辑中的 Mock 规则草稿 */
  const [mockEditForm, setMockEditForm] = useState<MockRule | null>(null)

  /** Mock 规则输入校验错误 */
  const [mockValidationError, setMockValidationError] = useState('')
  /** 当前激活的设置标签 */
  const [activeTab, setActiveTab] = useState<SettingsTab>('decryption')
  /** 当前激活的解密脚本标签 */
  const [activeDecryptionScriptTab, setActiveDecryptionScriptTab] = useState<DecryptionScriptTab>('request')
  /** 新建 Mock 规则时的默认页面正则 */
  const [defaultMockPageUrlRegex, setDefaultMockPageUrlRegex] = useState('')
  /** Mock 匹配测试输入：页面 URL */
  const [mockTestPageUrl, setMockTestPageUrl] = useState('')
  /** Mock 匹配测试输入：请求 URL */
  const [mockTestRequestUrl, setMockTestRequestUrl] = useState('')
  /** Mock 匹配测试输入：方法 */
  const [mockTestMethod, setMockTestMethod] = useState<MockMethod>('GET')
  /** Mock 匹配测试结果文案 */
  const [mockTestResult, setMockTestResult] = useState('')
  /** 导入文件 input 引用 */
  const mockImportInputRef = useRef<HTMLInputElement | null>(null)

  /**
   * 判断规则是否为默认解密规则
   */
  const isDefaultRule = (id: string) => {
    return defaultRules.some(rule => rule.id === id)
  }

  /**
   * 加载所有设置数据
   */
  const loadAllSettings = async () => {
    const [storedDecryptionRules, storedMockRules, mockGlobalEnabled] = await Promise.all([
      getDecryptionRules(),
      getMockRules(),
      getMockGlobalEnabled(),
    ])

    setDecryptionRules(storedDecryptionRules)
    setMockRules(storedMockRules)
    setIsMockGlobalEnabled(mockGlobalEnabled)
  }

  useEffect(() => {
    if (isOpen) {
      void loadAllSettings()
      if (typeof chrome !== 'undefined' && chrome.devtools && chrome.devtools.inspectedWindow) {
        chrome.devtools.inspectedWindow.eval('window.location.href', (result, exceptionInfo) => {
          if (exceptionInfo || typeof result !== 'string') {
            setDefaultMockPageUrlRegex('')
            return
          }

          const regexValue = buildDefaultPageUrlRegex(result)
          setDefaultMockPageUrlRegex(regexValue)
        })
      }
    }
  }, [isOpen])

  /**
   * 生成新的解密规则
   */
  const buildNewDecryptionRule = (): DecryptionRule => {
    return {
      id: crypto.randomUUID(),
      domainRegex: '',
      requestScript: DEFAULT_SCRIPT_TEMPLATE,
      responseScript: DEFAULT_SCRIPT_TEMPLATE,
      responseEncryptScript: '',
      queryScript: DEFAULT_QUERY_SCRIPT_TEMPLATE,
      enabled: true,
    }
  }

  /**
   * 生成新的 Mock 规则
   */
  const buildNewMockRule = (): MockRule => {
    return {
      id: crypto.randomUUID(),
      ...DEFAULT_MOCK_RULE,
      pageUrlRegex: defaultMockPageUrlRegex,
    }
  }

  /**
   * 校验当前 Mock 规则草稿
   */
  const validateMockRule = (rule: MockRule): string => {
    if (!rule.requestPath.trim()) {
      return 'Request Path 不能为空'
    }

    if (rule.status < 100 || rule.status > 599) {
      return 'Status 必须在 100 ~ 599 之间'
    }

    if (rule.latencyMs < 0 || rule.latencyMs > 30000) {
      return 'Latency 必须在 0 ~ 30000 ms 之间'
    }

    if (rule.pageUrlRegex.trim()) {
      try {
        // 仅做语法校验，后续匹配时仍会安全 try/catch
        const regexForValidation = new RegExp(rule.pageUrlRegex)
        if (!regexForValidation) {
          return 'Page URL Regex 格式不合法'
        }
      }
      catch {
        return 'Page URL Regex 格式不合法'
      }
    }

    return ''
  }

  /**
   * 是否可以提交当前 Mock 草稿
   */
  const canSaveMockEdit = useMemo(() => {
    if (!mockEditForm) {
      return false
    }

    return !mockValidationError
  }, [mockEditForm, mockValidationError])

  /**
   * 保存所有设置并通知 background 刷新
   */
  const handleSaveAllSettings = async () => {
    await Promise.all([
      saveDecryptionRules(decryptionRules),
      saveMockRules(mockRules),
      saveMockGlobalEnabled(isMockGlobalEnabled),
    ])

    sendMessage(DEVTOOLS_MESSAGE_TYPES.MOCK_CONFIG_CHANGED, null)
    onClose()
  }

  /**
   * 添加新的解密规则
   */
  const handleAddDecryptionRule = () => {
    const newRule = buildNewDecryptionRule()
    setDecryptionRules(prev => [...prev, newRule])
    setEditingDecryptionId(newRule.id)
    setDecryptionEditForm(newRule)
  }

  /**
   * 添加新的 Mock 规则
   */
  const handleAddMockRule = () => {
    const newRule = buildNewMockRule()
    setMockRules(prev => [...prev, newRule])
    setEditingMockId(newRule.id)
    setMockEditForm(newRule)
    setMockValidationError('')
    setMockTestResult('')
  }

  /**
   * 复制当前正在编辑的 Mock 规则
   */
  const handleCopyCurrentMockRule = () => {
    if (!mockEditForm) {
      return
    }

    const copiedRule: MockRule = {
      ...mockEditForm,
      id: crypto.randomUUID(),
      hitCount: 0,
    }
    setMockRules(prev => [...prev, copiedRule])
    setEditingMockId(copiedRule.id)
    setMockEditForm(copiedRule)
    setMockValidationError(validateMockRule(copiedRule))
  }

  /**
   * 导出 Mock 规则为 JSON 文件
   */
  const handleExportMockRules = () => {
    const jsonText = JSON.stringify(mockRules, null, 2)
    const blob = new Blob([jsonText], { type: 'application/json' })
    const downloadUrl = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = downloadUrl
    anchor.download = 'reqlens-mock-rules.json'
    anchor.click()
    URL.revokeObjectURL(downloadUrl)
  }

  /**
   * 触发导入文件选择
   */
  const handleOpenImportMockRules = () => {
    mockImportInputRef.current?.click()
  }

  /**
   * 处理导入 Mock 规则文件
   */
  const handleImportMockRules = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) {
      return
    }

    try {
      const fileText = await file.text()
      const parsedValue: unknown = JSON.parse(fileText)
      if (!Array.isArray(parsedValue)) {
        setMockValidationError('导入失败：JSON 顶层必须是数组')
        return
      }

      const importedRules = parsedValue.filter(isMockRuleRecord)
      if (importedRules.length === 0) {
        setMockValidationError('导入失败：未找到合法的 Mock 规则')
        return
      }

      setMockRules(importedRules)
      setMockValidationError('')
      setMockTestResult(`已成功导入 ${importedRules.length} 条规则`)
    }
    catch {
      setMockValidationError('导入失败：文件内容不是合法 JSON')
    }
    finally {
      event.target.value = ''
    }
  }

  /**
   * 测试当前规则是否命中给定请求
   */
  const handleTestCurrentMockRule = () => {
    if (!mockEditForm) {
      setMockTestResult('请先选择一条规则再测试')
      return
    }

    const normalizedPath = normalizeUrlToPath(mockTestRequestUrl)
    if (!normalizedPath) {
      setMockTestResult('测试失败：Request URL 不是合法 URL')
      return
    }

    let isPageMatched = true
    if (mockEditForm.pageUrlRegex.trim()) {
      try {
        const pageRegex = new RegExp(mockEditForm.pageUrlRegex)
        isPageMatched = pageRegex.test(mockTestPageUrl)
      }
      catch {
        setMockTestResult('测试失败：Page URL Regex 不合法')
        return
      }
    }

    const isMethodMatched = mockEditForm.method === 'ALL' || mockEditForm.method === mockTestMethod
    const isPathMatched = mockEditForm.requestPath === normalizedPath

    if (isPageMatched && isMethodMatched && isPathMatched) {
      setMockTestResult('✅ 当前规则可命中该请求')
      return
    }

    const failedReasons: string[] = []
    if (!isPageMatched) {
      failedReasons.push('页面 URL 不匹配')
    }
    if (!isMethodMatched) {
      failedReasons.push('请求方法不匹配')
    }
    if (!isPathMatched) {
      failedReasons.push('请求路径不匹配')
    }

    setMockTestResult(`❌ 未命中：${failedReasons.join(' / ')}`)
  }

  /**
   * 更新解密规则草稿到列表
   */
  const handleConfirmDecryptionRule = () => {
    if (!decryptionEditForm) {
      return
    }

    setDecryptionRules(prev => prev.map(rule => rule.id === decryptionEditForm.id ? decryptionEditForm : rule))
    setEditingDecryptionId(null)
    setDecryptionEditForm(null)
  }

  /**
   * 更新 Mock 规则草稿到列表
   */
  const handleConfirmMockRule = () => {
    if (!mockEditForm) {
      return
    }

    const validationError = validateMockRule(mockEditForm)
    setMockValidationError(validationError)
    if (validationError) {
      return
    }

    setMockRules(prev => prev.map(rule => rule.id === mockEditForm.id ? mockEditForm : rule))
    setEditingMockId(null)
    setMockEditForm(null)
  }

  /**
   * 删除解密规则
   */
  const handleDeleteDecryptionRule = (id: string) => {
    setDecryptionRules(prev => prev.filter(rule => rule.id !== id))
    if (editingDecryptionId === id) {
      setEditingDecryptionId(null)
      setDecryptionEditForm(null)
    }
  }

  /**
   * 删除 Mock 规则
   */
  const handleDeleteMockRule = (id: string) => {
    setMockRules(prev => prev.filter(rule => rule.id !== id))
    if (editingMockId === id) {
      setEditingMockId(null)
      setMockEditForm(null)
      setMockValidationError('')
    }
  }

  if (!isOpen)
    return null

  /** 当前是否展示解密规则面板 */
  const isDecryptionTabActive = activeTab === 'decryption'

  /**
   * 获取当前激活的解密脚本标签文案
   */
  const getActiveDecryptionScriptLabel = (): string => {
    if (activeDecryptionScriptTab === 'request') {
      return 'Request Decryption Script'
    }

    if (activeDecryptionScriptTab === 'response') {
      return 'Response Decryption Script'
    }

    return 'Query Params Decryption Script'
  }

  /**
   * 获取当前激活的解密脚本内容
   */
  const getActiveDecryptionScriptValue = (rule: DecryptionRule): string => {
    if (activeDecryptionScriptTab === 'request') {
      return rule.requestScript
    }

    if (activeDecryptionScriptTab === 'response') {
      return rule.responseScript
    }

    return rule.queryScript || ''
  }

  /**
   * 根据当前激活标签更新解密脚本内容
   */
  const updateActiveDecryptionScriptValue = (rule: DecryptionRule, value: string): DecryptionRule => {
    if (activeDecryptionScriptTab === 'request') {
      return { ...rule, requestScript: value }
    }

    if (activeDecryptionScriptTab === 'response') {
      return { ...rule, responseScript: value }
    }

    return { ...rule, queryScript: value }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-6xl h-[92vh] sm:h-[86vh] max-h-[92vh] bg-white dark:bg-gray-900 rounded-lg shadow-xl flex flex-col overflow-hidden border border-gray-200 dark:border-gray-700">
        <div className="h-10 sm:h-12 flex-none flex items-center justify-between px-3 sm:px-4 border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800">
          <h2 className="font-bold text-gray-900 dark:text-gray-100">ReqLens Settings</h2>
          <button type="button" onClick={onClose} className="text-gray-500 hover:text-gray-700 dark:hover:text-gray-300">
            ✕
          </button>
        </div>

        <div className="h-10 sm:h-12 flex-none flex items-center px-3 sm:px-4 border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 gap-2">
          <TabButton
            label={`Decryption Rules (${decryptionRules.length})`}
            isActive={isDecryptionTabActive}
            onClick={() => setActiveTab('decryption')}
          />
          <TabButton
            label={`Mock Rules (${mockRules.length})`}
            isActive={!isDecryptionTabActive}
            onClick={() => setActiveTab('mock')}
          />
        </div>

        <div className="flex-1 overflow-hidden">
          {isDecryptionTabActive
            ? (
                <RuleEditorPanel<DecryptionRule>
                  key="decryption-panel"
                  title="Decryption Rules"
                  addLabel="+ Add Decryption Rule"
                  items={decryptionRules}
                  editingId={editingDecryptionId}
                  onAdd={handleAddDecryptionRule}
                  onEdit={(rule) => {
                    setEditingDecryptionId(rule.id)
                    setDecryptionEditForm({ ...rule })
                  }}
                  onDelete={handleDeleteDecryptionRule}
                  itemLabel={rule => rule.domainRegex || 'New Rule'}
                  itemReadonly={rule => isDefaultRule(rule.id)}
                  renderForm={() => decryptionEditForm && (
                    <div className="flex flex-col gap-3 pb-3 sm:pb-4">
                      <InputField
                        label="Domain Regex"
                        value={decryptionEditForm.domainRegex}
                        readOnly={isDefaultRule(decryptionEditForm.id)}
                        onChange={value => setDecryptionEditForm({ ...decryptionEditForm, domainRegex: value })}
                      />

                      <CheckboxField
                        label="Enable this rule"
                        checked={decryptionEditForm.enabled}
                        disabled={isDefaultRule(decryptionEditForm.id)}
                        onChange={checked => setDecryptionEditForm({ ...decryptionEditForm, enabled: checked })}
                      />

                      <div className="space-y-2">
                        <div className="text-xs font-bold text-gray-700 dark:text-gray-300">Decryption Script</div>
                        <div className="flex items-center gap-2">
                          <TabButton
                            label="Request"
                            isActive={activeDecryptionScriptTab === 'request'}
                            onClick={() => setActiveDecryptionScriptTab('request')}
                          />
                          <TabButton
                            label="Response"
                            isActive={activeDecryptionScriptTab === 'response'}
                            onClick={() => setActiveDecryptionScriptTab('response')}
                          />
                          <TabButton
                            label="Query"
                            isActive={activeDecryptionScriptTab === 'query'}
                            onClick={() => setActiveDecryptionScriptTab('query')}
                          />
                        </div>
                      </div>

                      <TextareaField
                        label={getActiveDecryptionScriptLabel()}
                        value={getActiveDecryptionScriptValue(decryptionEditForm)}
                        readOnly={isDefaultRule(decryptionEditForm.id)}
                        onChange={(value) => {
                          const updatedRule = updateActiveDecryptionScriptValue(decryptionEditForm, value)
                          setDecryptionEditForm(updatedRule)
                        }}
                      />

                      <TextareaField
                        label="Response Encrypt Script (for Mock, optional)"
                        value={decryptionEditForm.responseEncryptScript || ''}
                        readOnly={isDefaultRule(decryptionEditForm.id)}
                        onChange={value => setDecryptionEditForm({ ...decryptionEditForm, responseEncryptScript: value })}
                      />

                      {!isDefaultRule(decryptionEditForm.id) && (
                        <div className="mt-auto pt-2 flex justify-end">
                          <button
                            type="button"
                            onClick={handleConfirmDecryptionRule}
                            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded transition-colors"
                          >
                            Confirm Changes
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                />
              )
            : (
                <RuleEditorPanel<MockRule>
                  key="mock-panel"
                  title="Mock Rules"
                  addLabel="+ Add Mock Rule"
                  items={mockRules}
                  editingId={editingMockId}
                  onAdd={handleAddMockRule}
                  onEdit={(rule) => {
                    setEditingMockId(rule.id)
                    setMockEditForm({ ...rule })
                    setMockValidationError('')
                    setMockTestPageUrl('')
                    setMockTestRequestUrl(rule.requestPath)
                    setMockTestMethod(rule.method === 'ALL' ? 'GET' : rule.method)
                    setMockTestResult('')
                  }}
                  onDelete={handleDeleteMockRule}
                  itemLabel={rule => rule.requestPath || 'New Mock Rule'}
                  itemReadonly={() => false}
                  panelTop={(
                    <div className="space-y-2">
                      <CheckboxField
                        label="Enable Mock Globally"
                        checked={isMockGlobalEnabled}
                        onChange={setIsMockGlobalEnabled}
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleCopyCurrentMockRule}
                          disabled={!mockEditForm}
                          className={cn(
                            'px-2 py-1 text-[11px] rounded border transition-colors',
                            mockEditForm
                              ? 'border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800'
                              : 'border-gray-200 text-gray-400 cursor-not-allowed',
                          )}
                        >
                          Copy Current Rule
                        </button>
                        <button
                          type="button"
                          onClick={handleExportMockRules}
                          className="px-2 py-1 text-[11px] rounded border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                        >
                          Export JSON
                        </button>
                        <button
                          type="button"
                          onClick={handleOpenImportMockRules}
                          className="px-2 py-1 text-[11px] rounded border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                        >
                          Import JSON
                        </button>
                        <input
                          ref={mockImportInputRef}
                          type="file"
                          accept="application/json"
                          className="hidden"
                          onChange={handleImportMockRules}
                        />
                      </div>
                    </div>
                  )}
                  renderForm={() => mockEditForm && (
                    <div className="flex flex-col gap-3 pb-3 sm:pb-4">
                      <InputField
                        label="Page URL Regex (optional)"
                        value={mockEditForm.pageUrlRegex}
                        onChange={(value) => {
                          const nextRule = { ...mockEditForm, pageUrlRegex: value }
                          setMockEditForm(nextRule)
                          setMockValidationError(validateMockRule(nextRule))
                        }}
                      />

                      <InputField
                        label="Request Path (origin + pathname)"
                        value={mockEditForm.requestPath}
                        onChange={(value) => {
                          const nextRule = { ...mockEditForm, requestPath: value }
                          setMockEditForm(nextRule)
                          setMockValidationError(validateMockRule(nextRule))
                        }}
                      />

                      <SelectField
                        label="Method"
                        value={mockEditForm.method}
                        options={MOCK_METHOD_OPTIONS}
                        onChange={(value) => {
                          setMockEditForm({ ...mockEditForm, method: value as MockMethod })
                        }}
                      />

                      <div className="grid grid-cols-2 gap-2">
                        <NumberField
                          label="Status"
                          value={mockEditForm.status}
                          min={100}
                          max={599}
                          onChange={(value) => {
                            const nextRule = { ...mockEditForm, status: value }
                            setMockEditForm(nextRule)
                            setMockValidationError(validateMockRule(nextRule))
                          }}
                        />
                        <NumberField
                          label="Latency (ms)"
                          value={mockEditForm.latencyMs}
                          min={0}
                          max={30000}
                          onChange={(value) => {
                            const nextRule = { ...mockEditForm, latencyMs: value }
                            setMockEditForm(nextRule)
                            setMockValidationError(validateMockRule(nextRule))
                          }}
                        />
                      </div>

                      <TextareaField
                        label="Response Body"
                        value={mockEditForm.responseBody}
                        onChange={(value) => {
                          setMockEditForm({ ...mockEditForm, responseBody: value })
                        }}
                      />

                      <div className="rounded border border-gray-200 dark:border-gray-700 p-2 space-y-2 bg-gray-50/70 dark:bg-gray-800/40">
                        <div className="text-xs font-bold text-gray-700 dark:text-gray-300">Test Match</div>
                        <InputField
                          label="Test Page URL"
                          value={mockTestPageUrl}
                          onChange={setMockTestPageUrl}
                        />
                        <InputField
                          label="Test Request URL"
                          value={mockTestRequestUrl}
                          onChange={setMockTestRequestUrl}
                        />
                        <SelectField
                          label="Test Method"
                          value={mockTestMethod}
                          options={MOCK_METHOD_OPTIONS.filter(option => option !== 'ALL')}
                          onChange={(value) => {
                            if (isMockMethod(value) && value !== 'ALL') {
                              setMockTestMethod(value)
                            }
                          }}
                        />
                        <button
                          type="button"
                          onClick={handleTestCurrentMockRule}
                          className="px-3 py-1.5 text-xs rounded bg-indigo-600 hover:bg-indigo-700 text-white transition-colors"
                        >
                          Test Match
                        </button>
                        {mockTestResult && <div className="text-xs text-gray-600 dark:text-gray-300">{mockTestResult}</div>}
                      </div>

                      {mockEditForm.hitCount > 0 && (
                        <div className="text-xs text-gray-500 dark:text-gray-400">
                          Hit Count:
                          {' '}
                          <span className="font-semibold">{mockEditForm.hitCount}</span>
                        </div>
                      )}

                      <CheckboxField
                        label="Enable this rule"
                        checked={mockEditForm.enabled}
                        onChange={(checked) => {
                          setMockEditForm({ ...mockEditForm, enabled: checked })
                        }}
                      />

                      {mockValidationError && (
                        <div className="text-xs text-red-500 mt-1">{mockValidationError}</div>
                      )}

                      <div className="mt-auto pt-2 flex justify-end">
                        <button
                          type="button"
                          disabled={!canSaveMockEdit}
                          onClick={handleConfirmMockRule}
                          className={cn(
                            'px-4 py-2 text-white text-sm font-medium rounded transition-colors',
                            canSaveMockEdit ? 'bg-blue-600 hover:bg-blue-700' : 'bg-gray-400 cursor-not-allowed',
                          )}
                        >
                          Confirm Changes
                        </button>
                      </div>
                    </div>
                  )}
                />
              )}
        </div>

        <div className="min-h-12 sm:min-h-14 py-2 flex-none flex items-center justify-end px-3 sm:px-4 border-t border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 space-x-2 sm:space-x-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-gray-600 dark:text-gray-400 text-sm hover:underline"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSaveAllSettings}
            className="px-4 py-2 bg-green-600 hover:bg-green-700 text-white text-sm font-medium rounded transition-colors"
          >
            Save All Settings
          </button>
        </div>
      </div>
    </div>
  )
}

interface RuleEditorPanelProps<T extends { id: string }> {
  title: string
  addLabel: string
  items: T[]
  editingId: string | null
  onAdd: () => void
  onEdit: (item: T) => void
  onDelete: (id: string) => void
  itemLabel: (item: T) => string
  itemReadonly: (item: T) => boolean
  renderForm: () => React.ReactNode
  panelTop?: React.ReactNode
}

interface TabButtonProps {
  label: string
  isActive: boolean
  onClick: () => void
}

/** 设置页顶部标签按钮 */
function TabButton({ label, isActive, onClick }: TabButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'px-3 py-1.5 text-xs font-medium rounded-md transition-colors border',
        isActive
          ? 'bg-blue-600 text-white border-blue-600'
          : 'bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-300 border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800',
      )}
    >
      {label}
    </button>
  )
}

/**
 * 通用规则编辑面板
 */
function RuleEditorPanel<T extends { id: string }>({
  title,
  addLabel,
  items,
  editingId,
  onAdd,
  onEdit,
  onDelete,
  itemLabel,
  itemReadonly,
  renderForm,
  panelTop,
}: RuleEditorPanelProps<T>) {
  return (
    <div className="h-full flex flex-col overflow-hidden bg-white dark:bg-gray-900">
      <div className="p-2 sm:p-3 border-b border-gray-200 dark:border-gray-700">
        <div className="font-semibold text-sm text-gray-800 dark:text-gray-200 mb-2">{title}</div>
        {panelTop}
        <button
          type="button"
          onClick={onAdd}
          className="w-full mt-2 py-1.5 px-3 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium rounded transition-colors"
        >
          {addLabel}
        </button>
      </div>

      <div className="flex-1 min-h-0 grid grid-cols-[180px_1fr] sm:grid-cols-[220px_1fr]">
        <div className="border-r border-gray-200 dark:border-gray-700 overflow-y-auto p-1.5 sm:p-2 space-y-1">
          {items.map((item) => {
            const readonly = itemReadonly(item)
            return (
              <div
                key={item.id}
                onClick={() => onEdit(item)}
                className={cn(
                  'flex items-center justify-between px-3 py-2 rounded cursor-pointer text-xs group',
                  editingId === item.id
                    ? 'bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300'
                    : 'hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300',
                )}
              >
                <span className="truncate flex-1 font-medium">
                  {itemLabel(item)}
                  {readonly && <span className="ml-2 text-[10px] text-gray-400 bg-gray-200 dark:bg-gray-700 px-1 rounded">Readonly</span>}
                </span>
                {!readonly && (
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation()
                      onDelete(item.id)
                    }}
                    className="opacity-0 group-hover:opacity-100 text-red-500 hover:text-red-600 transition-opacity"
                  >
                    ✕
                  </button>
                )}
              </div>
            )
          })}
        </div>

        <div className="p-2 sm:p-3 overflow-y-auto">{renderForm()}</div>
      </div>
    </div>
  )
}

interface InputFieldProps {
  label: string
  value: string
  onChange: (value: string) => void
  readOnly?: boolean
}

/** 文本输入字段 */
function InputField({ label, value, onChange, readOnly = false }: InputFieldProps) {
  return (
    <div>
      <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">{label}</label>
      <input
        value={value}
        onChange={event => onChange(event.target.value)}
        readOnly={readOnly}
        className={cn(
          'w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:border-blue-500 outline-none',
          readOnly && 'opacity-60 cursor-not-allowed bg-gray-100 dark:bg-gray-900',
        )}
      />
    </div>
  )
}

interface NumberFieldProps {
  label: string
  value: number
  min: number
  max: number
  onChange: (value: number) => void
}

/** 数字输入字段 */
function NumberField({ label, value, min, max, onChange }: NumberFieldProps) {
  return (
    <div>
      <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">{label}</label>
      <input
        type="number"
        value={value}
        min={min}
        max={max}
        onChange={event => onChange(Number(event.target.value))}
        className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:border-blue-500 outline-none"
      />
    </div>
  )
}

interface SelectFieldProps {
  label: string
  value: string
  options: string[]
  onChange: (value: string) => void
}

/** 下拉选择字段 */
function SelectField({ label, value, options, onChange }: SelectFieldProps) {
  return (
    <div>
      <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">{label}</label>
      <select
        value={value}
        onChange={event => onChange(event.target.value)}
        className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:border-blue-500 outline-none"
      >
        {options.map(option => (
          <option key={option} value={option}>{option}</option>
        ))}
      </select>
    </div>
  )
}

interface TextareaFieldProps {
  label: string
  value: string
  onChange: (value: string) => void
  readOnly?: boolean
}

/** 多行文本字段 */
function TextareaField({ label, value, onChange, readOnly = false }: TextareaFieldProps) {
  return (
    <div className="flex flex-col gap-1">
      <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">{label}</label>
      <textarea
        value={value}
        onChange={event => onChange(event.target.value)}
        readOnly={readOnly}
        className={cn(
          'min-h-20 sm:min-h-28 p-2 font-mono text-xs border border-gray-300 dark:border-gray-600 rounded bg-gray-50 dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:border-blue-500 outline-none resize-y',
          readOnly && 'opacity-60 cursor-not-allowed bg-gray-100 dark:bg-gray-900',
        )}
        spellCheck={false}
      />
    </div>
  )
}

interface CheckboxFieldProps {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
}

/** 复选框字段 */
function CheckboxField({ label, checked, onChange, disabled = false }: CheckboxFieldProps) {
  return (
    <label className="inline-flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={event => onChange(event.target.checked)}
      />
      {label}
    </label>
  )
}
