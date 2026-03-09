/**
 * 解析 multipart/form-data 请求体
 * @param body 原始请求体文本
 * @param boundary 分隔符 (如果未提供，尝试自动检测)
 */
export function parseMultipartBody(body: string, boundary?: string): string {
  if (!body)
    return ''

  // 1. 如果没有提供 boundary，尝试从 body 中探测
  // 通常第一行就是 --boundary
  let actualBoundary = boundary
  if (!actualBoundary) {
    const firstLine = body.split('\n')[0].trim()
    if (firstLine.startsWith('--')) {
      actualBoundary = firstLine.substring(2)
    }
  }

  if (!actualBoundary) {
    return '[Unable to detect boundary for multipart data]'
  }

  // 2. 分割 parts
  // 注意：split 的时候要带上 -- 前缀
  const parts = body.split(`--${actualBoundary}`)

  // 3. 解析每一部分
  const parsedParts = parts
    .map((part) => {
      // 去除首尾空白 (part 通常包含前面的换行符)
      const cleanPart = part.trim()
      if (!cleanPart || cleanPart === '--')
        return null // 忽略空的部分或结束标记

      // 分离头部和内容
      // 头部和内容之间通常由两个换行符 (\r\n\r\n 或 \n\n) 分隔
      const headerEndIndex = cleanPart.includes('\n\n')
        ? cleanPart.indexOf('\n\n')
        : cleanPart.indexOf('\r\n\r\n')

      if (headerEndIndex === -1)
        return null

      const headerText = cleanPart.substring(0, headerEndIndex).trim()
      // 内容部分需要跳过分隔符
      const contentStartIndex = headerEndIndex + (cleanPart.includes('\r\n\r\n') ? 4 : 2)
      const content = cleanPart.substring(contentStartIndex)

      // 解析头部
      const headers: Record<string, string> = {}
      headerText.split('\n').forEach((line) => {
        const [key, ...values] = line.split(':')
        if (key && values.length) {
          headers[key.trim().toLowerCase()] = values.join(':').trim()
        }
      })

      // 解析 Content-Disposition 获取 name 和 filename
      const disposition = headers['content-disposition'] || ''
      const nameMatch = disposition.match(/name="([^"]+)"/)
      const filenameMatch = disposition.match(/filename="([^"]+)"/)

      const name = nameMatch ? nameMatch[1] : 'unknown'
      const filename = filenameMatch ? filenameMatch[1] : undefined

      // 构造结果
      if (filename) {
        // 文件类型
        return {
          type: 'file',
          name,
          filename,
          contentType: headers['content-type'] || 'unknown',
          size: `${content.length} bytes (approx)`,
          preview: '[Binary File Content]',
        }
      }
      else {
        // 普通字段
        return {
          type: 'field',
          name,
          value: content,
        }
      }
    })
    .filter(Boolean)

  // 4. 格式化为 JSON 字符串以便展示
  return JSON.stringify(parsedParts, null, 2)
}

/**
 * 从 Content-Type header 中提取 boundary
 */
export function getBoundaryFromContentType(contentType: string): string | undefined {
  const match = contentType.match(/boundary=(?:"([^"]+)"|([^;]+))/i)
  return match ? (match[1] || match[2]) : undefined
}

/**
 * 规范化 URL 为 origin + pathname，用于忽略 query 匹配
 */
export function normalizeUrlToPath(rawUrl: string): string | null {
  try {
    const parsedUrl = new URL(rawUrl)
    return `${parsedUrl.origin}${parsedUrl.pathname}`
  }
  catch {
    return null
  }
}
