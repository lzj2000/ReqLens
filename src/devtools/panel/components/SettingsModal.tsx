import { useEffect, useState } from 'react'
import { defaultRules } from '../../../../rules.config'
import { type DecryptionRule, getDecryptionRules, saveDecryptionRules } from '../../../shared/storage'
import { cn } from '../../../shared/utils'

interface SettingsModalProps {
  isOpen: boolean
  onClose: () => void
}

const DEFAULT_SCRIPT_TEMPLATE = `// input: string (encrypted content)
// libraries: { CryptoJS }
// return: string (decrypted content)

try {
  // Example: AES Decryption
  // const bytes = libraries.CryptoJS.AES.decrypt(input, 'secret-key');
  // return bytes.toString(libraries.CryptoJS.enc.Utf8);
  
  return input;
} catch (e) {
  return 'Error: ' + e.message;
}`

export function SettingsModal({ isOpen, onClose }: SettingsModalProps) {
  const [rules, setRules] = useState<DecryptionRule[]>([])
  const [editingId, setEditingId] = useState<string | null>(null)

  // 临时编辑状态
  const [editForm, setEditForm] = useState<DecryptionRule | null>(null)

  const loadRules = async () => {
    const storedRules = await getDecryptionRules()
    setRules(storedRules)
  }

  useEffect(() => {
    if (isOpen) {
      loadRules()
    }
  }, [isOpen])

  const handleSave = async () => {
    await saveDecryptionRules(rules)
    onClose()
  }

  const handleAddNew = () => {
    const newRule: DecryptionRule = {
      id: crypto.randomUUID(),
      domainRegex: '',
      requestScript: DEFAULT_SCRIPT_TEMPLATE,
      responseScript: DEFAULT_SCRIPT_TEMPLATE,
      queryScript: `// input: Array<{name: string, value: string}>
// libraries: { CryptoJS?: any }
// return: Array<{name: string, value: string}>
//
// 约束：必须返回数组，否则 UI 不展示解密结果
// 说明：当脚本中引用到 CryptoJS（例如 libraries.CryptoJS）时，会尝试向目标页面注入并自动重试几秒；
//      若目请标站点 CSP/网络阻止注入，libraries.CryptoJS 可能不存在，自行兜底

try {
  // Example 1: 仅对某个字段做 base64 解码
  // return input.map((q) => {
  //   if (q.name === 'token') {
  //     return { ...q, value: atob(q.value) }
  //   }
  //   return q
  // })

  // Example 2: 使用 CryptoJS（注入可能失败，请先判断）
  // if (!libraries.CryptoJS) {
  //   return [{ name: '__error', value: 'CryptoJS 不可用（可能被 CSP/网络阻止）' }]
  // }
  // return input.map((q) => {
  //   if (q.name === 'token') {
  //     const bytes = libraries.CryptoJS.AES.decrypt(q.value, 'secret-key')
  //     const plain = bytes.toString(libraries.CryptoJS.enc.Utf8)
  //     return { ...q, value: plain }
  //   }
  //   return q
  // })

  return input
} catch (e) {
  // 建议把错误转成一个“可展示”的项，避免静默失败
  return [{ name: '__error', value: String(e && e.message ? e.message : e) }]
}`,
      enabled: true,
    }
    setRules([...rules, newRule])
    setEditingId(newRule.id)
    setEditForm(newRule)
  }

  const handleDelete = (id: string) => {
    const newRules = rules.filter(r => r.id !== id)
    setRules(newRules)
    if (editingId === id) {
      setEditingId(null)
      setEditForm(null)
    }
  }

  const handleEdit = (rule: DecryptionRule) => {
    setEditingId(rule.id)
    setEditForm({ ...rule })
  }

  // 检查是否为默认规则
  const isDefaultRule = (id: string) => {
    return defaultRules.some(r => r.id === id)
  }

  const handleUpdateRule = () => {
    if (!editForm)
      return
    const newRules = rules.map(r => r.id === editForm.id ? editForm : r)
    setRules(newRules)
    setEditingId(null)
    setEditForm(null)
  }

  if (!isOpen)
    return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-4xl h-[80vh] bg-white dark:bg-gray-900 rounded-lg shadow-xl flex flex-col overflow-hidden border border-gray-200 dark:border-gray-700">
        <div className="h-12 flex-none flex items-center justify-between px-4 border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800">
          <h2 className="font-bold text-gray-900 dark:text-gray-100">Decryption Settings</h2>
          <button type="button" onClick={onClose} className="text-gray-500 hover:text-gray-700 dark:hover:text-gray-300">
            ✕
          </button>
        </div>

        <div className="flex-1 flex overflow-hidden">
          {/* 左侧列表 */}
          <div className="w-64 border-r border-gray-200 dark:border-gray-700 flex flex-col bg-gray-50 dark:bg-gray-800">
            <div className="p-2 border-b border-gray-200 dark:border-gray-700">
              <button
                type="button"
                onClick={handleAddNew}
                className="w-full py-1.5 px-3 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium rounded transition-colors"
              >
                + Add Rule
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {rules.map(rule => (
                <div
                  key={rule.id}
                  onClick={() => handleEdit(rule)}
                  className={cn(
                    'flex items-center justify-between px-3 py-2 rounded cursor-pointer text-xs group',
                    editingId === rule.id
                      ? 'bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300'
                      : 'hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300',
                  )}
                >
                  <span className="truncate flex-1 font-medium">
                    {rule.domainRegex || 'New Rule'}
                    {isDefaultRule(rule.id) && <span className="ml-2 text-xs text-gray-400 bg-gray-200 dark:bg-gray-700 px-1 rounded">Default</span>}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      handleDelete(rule.id)
                    }}
                    className={cn(
                      'opacity-0 group-hover:opacity-100 ml-2 text-red-500 hover:text-red-700',
                      isDefaultRule(rule.id) && 'hidden', // 默认规则不可删除
                    )}
                  >
                    🗑
                  </button>
                </div>
              ))}
              {rules.length === 0 && (
                <div className="text-center text-gray-400 text-xs py-4">No rules defined</div>
              )}
            </div>
          </div>

          {/* 右侧编辑区 */}
          <div className="flex-1 flex flex-col bg-white dark:bg-gray-900">
            {editForm
              ? (
                  <div className="flex-1 flex flex-col p-4 space-y-4 overflow-y-auto">
                    <div>
                      <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                        Domain Regex
                      </label>
                      <input
                        type="text"
                        value={editForm.domainRegex}
                        onChange={e => setEditForm({ ...editForm, domainRegex: e.target.value })}
                        placeholder="e.g. api\.example\.com"
                        readOnly={isDefaultRule(editForm.id)}
                        className={cn(
                          'w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:border-blue-500 outline-none',
                          isDefaultRule(editForm.id) && 'opacity-60 cursor-not-allowed bg-gray-100 dark:bg-gray-900',
                        )}
                      />
                      <div className="mt-1 flex items-center">
                        <input
                          type="checkbox"
                          id="rule-enabled"
                          checked={editForm.enabled}
                          disabled={isDefaultRule(editForm.id)}
                          onChange={e => setEditForm({ ...editForm, enabled: e.target.checked })}
                          className="mr-2"
                        />
                        <label htmlFor="rule-enabled" className="text-xs text-gray-500">Enable this rule</label>
                      </div>
                    </div>

                    <div className="flex-1 flex flex-col min-h-0">
                      <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                        Request Decryption Script
                      </label>
                      <textarea
                        value={editForm.requestScript}
                        onChange={e => setEditForm({ ...editForm, requestScript: e.target.value })}
                        readOnly={isDefaultRule(editForm.id)}
                        className={cn(
                          'flex-1 p-2 font-mono text-xs border border-gray-300 dark:border-gray-600 rounded bg-gray-50 dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:border-blue-500 outline-none resize-none',
                          isDefaultRule(editForm.id) && 'opacity-60 cursor-not-allowed bg-gray-100 dark:bg-gray-900',
                        )}
                        spellCheck={false}
                      />
                    </div>

                    <div className="flex-1 flex flex-col min-h-0">
                      <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                        Response Decryption Script
                      </label>
                      <textarea
                        value={editForm.responseScript}
                        onChange={e => setEditForm({ ...editForm, responseScript: e.target.value })}
                        readOnly={isDefaultRule(editForm.id)}
                        className={cn(
                          'flex-1 p-2 font-mono text-xs border border-gray-300 dark:border-gray-600 rounded bg-gray-50 dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:border-blue-500 outline-none resize-none',
                          isDefaultRule(editForm.id) && 'opacity-60 cursor-not-allowed bg-gray-100 dark:bg-gray-900',
                        )}
                        spellCheck={false}
                      />
                    </div>

                    <div className="flex-1 flex flex-col min-h-0">
                      <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                        Query Params Decryption Script
                      </label>
                      <textarea
                        value={editForm.queryScript || ''}
                        onChange={e => setEditForm({ ...editForm, queryScript: e.target.value })}
                        readOnly={isDefaultRule(editForm.id)}
                        className={cn(
                          'flex-1 p-2 font-mono text-xs border border-gray-300 dark:border-gray-600 rounded bg-gray-50 dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:border-blue-500 outline-none resize-none',
                          isDefaultRule(editForm.id) && 'opacity-60 cursor-not-allowed bg-gray-100 dark:bg-gray-900',
                        )}
                        spellCheck={false}
                        placeholder="// Script to decrypt query parameters..."
                      />
                    </div>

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
