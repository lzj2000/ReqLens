import type { RestrictedAesAlgorithm, RestrictedAesConfig, RestrictedEncoding } from '../../../shared/decryption/restricted'
import { useEffect, useState } from 'react'
import { defaultRules } from '../../../../rules.config'
import { type DecryptionMode, type DecryptionRule, getDecryptionRules, saveDecryptionRules } from '../../../shared/storage'
import { cn } from '../../../shared/utils'

interface SettingsModalProps {
  isOpen: boolean
  onClose: () => void
}

/**
 * 脚本模式默认模板
 */
const DEFAULT_SCRIPT_TEMPLATE = `// input: string (encrypted content)
// libraries: { CryptoJS }
// return: string (decrypted content)

try {
  return input;
} catch (e) {
  return 'Error: ' + e.message;
}`

/**
 * 受限模式默认 AES 配置
 */
const DEFAULT_RESTRICTED_AES_CONFIG: RestrictedAesConfig = {
  algorithm: 'aes-cbc-pkcs7',
  cipherEncoding: 'base64',
  key: '',
  keyEncoding: 'utf8',
  iv: '',
  ivEncoding: 'utf8',
  outputEncoding: 'utf8',
}

/**
 * 新建规则的默认 Query 脚本模板
 */
const DEFAULT_QUERY_SCRIPT_TEMPLATE = `// input: Array<{name: string, value: string}>
// return: Array<{name: string, value: string}>
return input`

/**
 * 可选模式枚举
 */
const MODE_OPTIONS: Array<{ label: string, value: DecryptionMode }> = [
  { label: 'Restricted（推荐）', value: 'restricted' },
  { label: 'Script（高级）', value: 'script' },
]

/**
 * AES 算法枚举
 */
const AES_ALGORITHM_OPTIONS: Array<{ label: string, value: RestrictedAesAlgorithm }> = [
  { label: 'AES-CBC-PKCS7', value: 'aes-cbc-pkcs7' },
  { label: 'AES-GCM', value: 'aes-gcm' },
]

/**
 * 编码枚举
 */
const ENCODING_OPTIONS: Array<{ label: string, value: RestrictedEncoding }> = [
  { label: 'UTF-8', value: 'utf8' },
  { label: 'Base64', value: 'base64' },
  { label: 'Hex', value: 'hex' },
]

/**
 * 构建新规则默认值
 */
function createNewRule(): DecryptionRule {
  return {
    id: crypto.randomUUID(),
    domainRegex: '',
    requestScript: DEFAULT_SCRIPT_TEMPLATE,
    responseScript: DEFAULT_SCRIPT_TEMPLATE,
    queryScript: DEFAULT_QUERY_SCRIPT_TEMPLATE,
    enabled: true,
    mode: 'restricted',
    restrictedConfig: {
      request: { ...DEFAULT_RESTRICTED_AES_CONFIG },
      response: { ...DEFAULT_RESTRICTED_AES_CONFIG },
      query: { ...DEFAULT_RESTRICTED_AES_CONFIG },
    },
  }
}

/**
 * 保障编辑态中受限配置可用
 */
function ensureRestrictedConfig(rule: DecryptionRule): DecryptionRule {
  if (rule.mode !== 'restricted')
    return rule

  return {
    ...rule,
    restrictedConfig: {
      request: rule.restrictedConfig?.request ?? { ...DEFAULT_RESTRICTED_AES_CONFIG },
      response: rule.restrictedConfig?.response ?? { ...DEFAULT_RESTRICTED_AES_CONFIG },
      query: rule.restrictedConfig?.query ?? { ...DEFAULT_RESTRICTED_AES_CONFIG },
    },
  }
}

export function SettingsModal({ isOpen, onClose }: SettingsModalProps) {
  /** 规则列表状态 */
  const [rules, setRules] = useState<DecryptionRule[]>([])
  /** 当前编辑规则 id */
  const [editingId, setEditingId] = useState<string | null>(null)
  /** 临时编辑状态 */
  const [editForm, setEditForm] = useState<DecryptionRule | null>(null)

  /** 加载规则 */
  const loadRules = async () => {
    // 打开弹窗时重取，避免多窗口编辑出现脏数据
    const storedRules = await getDecryptionRules()
    setRules(storedRules)
  }

  useEffect(() => {
    // 仅弹窗可见时加载，减少无意义存储读取
    if (isOpen)
      loadRules()
  }, [isOpen])

  /** 保存全部规则 */
  const handleSave = async () => {
    // 统一从列表态提交，避免 editForm 未确认造成不一致
    await saveDecryptionRules(rules)
    onClose()
  }

  /** 新增规则 */
  const handleAddNew = () => {
    // 新规则默认使用受限模式，降低动态脚本执行风险
    const newRule = createNewRule()
    setRules([...rules, newRule])
    setEditingId(newRule.id)
    setEditForm(newRule)
  }

  /** 删除规则 */
  const handleDelete = (id: string) => {
    // 直接从列表中移除，并在删除当前编辑项时清理编辑态
    const newRules = rules.filter(r => r.id !== id)
    setRules(newRules)
    if (editingId === id) {
      setEditingId(null)
      setEditForm(null)
    }
  }

  /** 进入编辑 */
  const handleEdit = (rule: DecryptionRule) => {
    // 进入编辑前做受限配置兜底，避免表单字段访问 undefined
    const safeRule = ensureRestrictedConfig({ ...rule })
    setEditingId(rule.id)
    setEditForm(safeRule)
  }

  /** 检查默认规则 */
  const isDefaultRule = (id: string) => {
    // 默认规则保持只读，避免误改内置行为
    return defaultRules.some(r => r.id === id)
  }

  /** 确认单条更新 */
  const handleUpdateRule = () => {
    // 仅在编辑态存在时更新，避免空引用
    if (!editForm)
      return

    const newRules = rules.map(r => r.id === editForm.id ? editForm : r)
    setRules(newRules)
    setEditingId(null)
    setEditForm(null)
  }

  /** 更新模式 */
  const handleModeChange = (mode: DecryptionMode) => {
    // 模式切换时保留脚本字段，同时为受限模式补齐默认配置
    if (!editForm)
      return

    if (mode === 'restricted') {
      setEditForm(ensureRestrictedConfig({ ...editForm, mode }))
      return
    }

    setEditForm({ ...editForm, mode })
  }

  /** 更新受限 Request 配置 */
  const handleRestrictedRequestChange = (patch: Partial<RestrictedAesConfig>) => {
    // 通过函数式 setState 降低连续输入时状态覆盖风险
    setEditForm((prev) => {
      if (!prev)
        return prev

      const safePrev = ensureRestrictedConfig(prev)
      return {
        ...safePrev,
        restrictedConfig: {
          ...safePrev.restrictedConfig,
          request: {
            ...safePrev.restrictedConfig?.request,
            ...patch,
          } as RestrictedAesConfig,
        },
      }
    })
  }

  /** 更新受限 Response 配置 */
  const handleRestrictedResponseChange = (patch: Partial<RestrictedAesConfig>) => {
    // 与 request 分开更新，避免用户误改另一段配置
    setEditForm((prev) => {
      if (!prev)
        return prev

      const safePrev = ensureRestrictedConfig(prev)
      return {
        ...safePrev,
        restrictedConfig: {
          ...safePrev.restrictedConfig,
          response: {
            ...safePrev.restrictedConfig?.response,
            ...patch,
          } as RestrictedAesConfig,
        },
      }
    })
  }

  /** 更新受限 Query 配置 */
  const handleRestrictedQueryChange = (patch: Partial<RestrictedAesConfig>) => {
    // Query 配置单独维护，避免与 request/response 参数互相覆盖
    setEditForm((prev) => {
      if (!prev)
        return prev

      const safePrev = ensureRestrictedConfig(prev)
      return {
        ...safePrev,
        restrictedConfig: {
          ...safePrev.restrictedConfig,
          query: {
            ...safePrev.restrictedConfig?.query,
            ...patch,
          } as RestrictedAesConfig,
        },
      }
    })
  }

  if (!isOpen)
    return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-4xl h-[80vh] bg-white dark:bg-gray-900 rounded-lg shadow-xl flex flex-col overflow-hidden border border-gray-200 dark:border-gray-700">
        <div className="h-12 flex-none flex items-center justify-between px-4 border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800">
          <h2 className="text-base font-semibold text-gray-900 dark:text-gray-100">Decryption Rules Settings</h2>
          <button type="button" onClick={onClose} className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200">✕</button>
        </div>

        <div className="flex-1 min-h-0 grid grid-cols-3">
          <div className="col-span-1 border-r border-gray-200 dark:border-gray-700 flex flex-col min-h-0">
            <div className="p-3 border-b border-gray-200 dark:border-gray-700">
              <button
                type="button"
                onClick={handleAddNew}
                className="w-full py-2 px-3 rounded bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors"
              >
                + Add Rule
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-2">
              {rules.map(rule => (
                <div
                  key={rule.id}
                  className={cn(
                    'group border rounded-md p-2 cursor-pointer transition-colors',
                    editingId === rule.id
                      ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20'
                      : 'border-gray-200 dark:border-gray-700 hover:border-blue-300 dark:hover:border-blue-700',
                  )}
                  onClick={() => handleEdit(rule)}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium text-gray-900 dark:text-gray-100 truncate">{rule.domainRegex || '(empty regex)'}</p>
                      <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">{rule.mode === 'restricted' ? 'Restricted' : 'Script'}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={cn('text-[10px] px-2 py-0.5 rounded', rule.enabled ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300' : 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400')}>{rule.enabled ? 'Enabled' : 'Disabled'}</span>
                      {!isDefaultRule(rule.id) && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            handleDelete(rule.id)
                          }}
                          className="text-red-500 hover:text-red-700 text-xs"
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="col-span-2 flex flex-col min-h-0 p-3">
            {editForm
              ? (
                  <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-y-auto pr-1">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">Domain Regex</label>
                        <input
                          value={editForm.domainRegex}
                          onChange={e => setEditForm({ ...editForm, domainRegex: e.target.value })}
                          readOnly={isDefaultRule(editForm.id)}
                          className={cn('w-full p-2 text-xs border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:border-blue-500 outline-none', isDefaultRule(editForm.id) && 'opacity-60 cursor-not-allowed bg-gray-100 dark:bg-gray-900')}
                          placeholder="e.g. api\\.example\\.com"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">Mode</label>
                        <select
                          value={editForm.mode ?? 'script'}
                          onChange={e => handleModeChange(e.target.value as DecryptionMode)}
                          disabled={isDefaultRule(editForm.id)}
                          className={cn('w-full p-2 text-xs border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:border-blue-500 outline-none', isDefaultRule(editForm.id) && 'opacity-60 cursor-not-allowed bg-gray-100 dark:bg-gray-900')}
                        >
                          {MODE_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                        </select>
                      </div>
                    </div>

                    <div className="flex items-center">
                      <input
                        id="rule-enabled"
                        type="checkbox"
                        checked={editForm.enabled}
                        onChange={e => setEditForm({ ...editForm, enabled: e.target.checked })}
                        className="mr-2"
                      />
                      <label htmlFor="rule-enabled" className="text-xs text-gray-500">Enable this rule</label>
                    </div>

                    {editForm.mode === 'restricted'
                      ? (
                          <>
                            <p className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-900 rounded p-2">
                              Restricted 模式只支持预定义 AES 配置，默认不执行任意脚本
                            </p>
                            <RestrictedConfigCard
                              title="Request AES Config"
                              config={ensureRestrictedConfig(editForm).restrictedConfig?.request ?? DEFAULT_RESTRICTED_AES_CONFIG}
                              onChange={handleRestrictedRequestChange}
                              readOnly={isDefaultRule(editForm.id)}
                            />
                            <RestrictedConfigCard
                              title="Response AES Config"
                              config={ensureRestrictedConfig(editForm).restrictedConfig?.response ?? DEFAULT_RESTRICTED_AES_CONFIG}
                              onChange={handleRestrictedResponseChange}
                              readOnly={isDefaultRule(editForm.id)}
                            />
                            <RestrictedConfigCard
                              title="Query AES Config"
                              config={ensureRestrictedConfig(editForm).restrictedConfig?.query ?? DEFAULT_RESTRICTED_AES_CONFIG}
                              onChange={handleRestrictedQueryChange}
                              readOnly={isDefaultRule(editForm.id)}
                            />
                          </>
                        )
                      : (
                          <>
                            <p className="text-[11px] text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-900 rounded p-2">
                              Script 模式会在页面上下文执行动态脚本，可能受 CSP/网络影响
                            </p>
                            <div className="flex-1 flex flex-col min-h-0">
                              <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">Request Decryption Script</label>
                              <textarea
                                value={editForm.requestScript}
                                onChange={e => setEditForm({ ...editForm, requestScript: e.target.value })}
                                readOnly={isDefaultRule(editForm.id)}
                                className={cn('flex-1 p-2 font-mono text-xs border border-gray-300 dark:border-gray-600 rounded bg-gray-50 dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:border-blue-500 outline-none resize-none min-h-32', isDefaultRule(editForm.id) && 'opacity-60 cursor-not-allowed bg-gray-100 dark:bg-gray-900')}
                                spellCheck={false}
                              />
                            </div>

                            <div className="flex-1 flex flex-col min-h-0">
                              <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">Response Decryption Script</label>
                              <textarea
                                value={editForm.responseScript}
                                onChange={e => setEditForm({ ...editForm, responseScript: e.target.value })}
                                readOnly={isDefaultRule(editForm.id)}
                                className={cn('flex-1 p-2 font-mono text-xs border border-gray-300 dark:border-gray-600 rounded bg-gray-50 dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:border-blue-500 outline-none resize-none min-h-32', isDefaultRule(editForm.id) && 'opacity-60 cursor-not-allowed bg-gray-100 dark:bg-gray-900')}
                                spellCheck={false}
                              />
                            </div>

                            <div className="flex-1 flex flex-col min-h-0">
                              <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">Query Params Decryption Script</label>
                              <textarea
                                value={editForm.queryScript || ''}
                                onChange={e => setEditForm({ ...editForm, queryScript: e.target.value })}
                                readOnly={isDefaultRule(editForm.id)}
                                className={cn('flex-1 p-2 font-mono text-xs border border-gray-300 dark:border-gray-600 rounded bg-gray-50 dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:border-blue-500 outline-none resize-none min-h-24', isDefaultRule(editForm.id) && 'opacity-60 cursor-not-allowed bg-gray-100 dark:bg-gray-900')}
                                spellCheck={false}
                                placeholder="// Script to decrypt query parameters..."
                              />
                            </div>
                          </>
                        )}

                    <div className="flex justify-end pt-2 border-t border-gray-100 dark:border-gray-800">
                      {!isDefaultRule(editForm.id) && (
                        <button
                          type="button"
                          onClick={handleUpdateRule}
                          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded transition-colors"
                        >
                          Confirm Changes
                        </button>
                      )}
                      {isDefaultRule(editForm.id) && (
                        <div className="text-xs text-gray-400 italic">
                          Default rules are read-only.
                        </div>
                      )}
                    </div>
                  </div>
                )
              : (
                  <div className="flex-1 flex items-center justify-center text-gray-400 text-sm">
                    Select a rule to edit
                  </div>
                )}
          </div>
        </div>

        <div className="h-12 flex-none flex items-center justify-end px-4 border-t border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 space-x-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-gray-600 dark:text-gray-400 text-sm hover:underline"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="px-4 py-2 bg-green-600 hover:bg-green-700 text-white text-sm font-medium rounded transition-colors"
          >
            Save All Rules
          </button>
        </div>
      </div>
    </div>
  )
}

interface RestrictedConfigCardProps {
  title: string
  config: RestrictedAesConfig
  onChange: (patch: Partial<RestrictedAesConfig>) => void
  readOnly: boolean
}

function RestrictedConfigCard({ title, config, onChange, readOnly }: RestrictedConfigCardProps) {
  return (
    <div className="border border-gray-200 dark:border-gray-700 rounded p-3 space-y-3 bg-gray-50 dark:bg-gray-800/40">
      <h3 className="text-xs font-bold text-gray-700 dark:text-gray-300">{title}</h3>
      <div className="grid grid-cols-2 gap-3">
        <FormSelect label="Algorithm" value={config.algorithm} readOnly={readOnly} onChange={value => onChange({ algorithm: value as RestrictedAesAlgorithm })} options={AES_ALGORITHM_OPTIONS} />
        <FormSelect label="Cipher Encoding" value={config.cipherEncoding} readOnly={readOnly} onChange={value => onChange({ cipherEncoding: value as RestrictedEncoding })} options={ENCODING_OPTIONS} />
        <FormInput label="AES Key" value={config.key} readOnly={readOnly} onChange={value => onChange({ key: value })} placeholder="secret-key or hex/base64" />
        <FormSelect label="Key Encoding" value={config.keyEncoding} readOnly={readOnly} onChange={value => onChange({ keyEncoding: value as RestrictedEncoding })} options={ENCODING_OPTIONS} />
        <FormInput label="AES IV" value={config.iv} readOnly={readOnly} onChange={value => onChange({ iv: value })} placeholder="cbc/gcm required" />
        <FormSelect label="IV Encoding" value={config.ivEncoding} readOnly={readOnly} onChange={value => onChange({ ivEncoding: value as RestrictedEncoding })} options={ENCODING_OPTIONS} />
        <FormSelect label="Output Encoding" value={config.outputEncoding} readOnly={readOnly} onChange={value => onChange({ outputEncoding: value as RestrictedEncoding })} options={ENCODING_OPTIONS} />
      </div>
    </div>
  )
}

interface FormSelectProps {
  label: string
  value: string
  onChange: (value: string) => void
  options: Array<{ label: string, value: string }>
  readOnly: boolean
}

function FormSelect({ label, value, onChange, options, readOnly }: FormSelectProps) {
  return (
    <label className="block">
      <span className="block text-[11px] font-semibold text-gray-600 dark:text-gray-300 mb-1">{label}</span>
      <select
        value={value}
        onChange={e => onChange(e.target.value)}
        disabled={readOnly}
        className={cn('w-full p-2 text-xs border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:border-blue-500 outline-none', readOnly && 'opacity-60 cursor-not-allowed bg-gray-100 dark:bg-gray-900')}
      >
        {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  )
}

interface FormInputProps {
  label: string
  value: string
  onChange: (value: string) => void
  placeholder: string
  readOnly: boolean
}

function FormInput({ label, value, onChange, placeholder, readOnly }: FormInputProps) {
  return (
    <label className="block">
      <span className="block text-[11px] font-semibold text-gray-600 dark:text-gray-300 mb-1">{label}</span>
      <input
        value={value}
        onChange={e => onChange(e.target.value)}
        readOnly={readOnly}
        placeholder={placeholder}
        className={cn('w-full p-2 text-xs border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:border-blue-500 outline-none', readOnly && 'opacity-60 cursor-not-allowed bg-gray-100 dark:bg-gray-900')}
      />
    </label>
  )
}
