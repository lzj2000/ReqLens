import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export * from './network'

/**
 * 合并 Tailwind CSS 类名
 * - 使用 clsx 处理条件类名
 * - 使用 tailwind-merge 解决类名冲突（如 px-2 和 px-4）
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
