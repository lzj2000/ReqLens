import { useEffect, useRef, useState } from 'react'
import { cn } from '../../../shared/utils'

interface SplitPaneProps {
  children: [React.ReactNode, React.ReactNode]
  className?: string
  initialSize?: number
  minSize?: number
  maxSize?: number
}

/**
 * 可拖拽分割面板
 */
export function SplitPane({
  children,
  className,
  initialSize = 300,
  minSize = 100,
  maxSize = 800,
}: SplitPaneProps) {
  const [leftSize, setLeftSize] = useState(initialSize)
  const [isDragging, setIsDragging] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const [left, right] = children

  // 处理拖拽开始
  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault()
    setIsDragging(true)
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
  }

  // 处理拖拽过程和结束
  useEffect(() => {
    if (!isDragging)
      return

    const handleMouseMove = (e: MouseEvent) => {
      if (!containerRef.current)
        return

      const containerRect = containerRef.current.getBoundingClientRect()
      // 计算相对于容器左侧的偏移量
      const newSize = e.clientX - containerRect.left

      // 限制范围
      if (newSize >= minSize && newSize <= maxSize) {
        setLeftSize(newSize)
      }
    }

    const handleMouseUp = () => {
      setIsDragging(false)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }

    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseup', handleMouseUp)

    return () => {
      document.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('mouseup', handleMouseUp)
    }
  }, [isDragging, minSize, maxSize])

  return (
    <div
      ref={containerRef}
      className={cn('flex h-full w-full overflow-hidden', className)}
    >
      {/* 左侧面板 */}
      <div
        className="flex-shrink-0 overflow-hidden flex flex-col"
        style={{ width: leftSize }}
      >
        {left}
      </div>

      {/* 拖拽手柄 */}
      <div
        className={cn(
          'w-1 cursor-col-resize hover:bg-blue-400 flex-shrink-0 z-10 transition-colors',
          'bg-gray-200 dark:bg-gray-700',
          isDragging && 'bg-blue-500',
        )}
        onMouseDown={handleMouseDown}
      />

      {/* 右侧面板 */}
      <div className="flex-1 overflow-hidden flex flex-col min-w-0">
        {right}
      </div>
    </div>
  )
}
