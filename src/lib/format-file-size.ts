export function formatFileSize(size: number) {
  if (size < 1024) return size + ' B'
  if (size < 1048576) return (size / 1024).toFixed(1) + ' KB'
  if (size < 1073741824) return (size / 1048576).toFixed(1) + ' MB'
  return (size / 1073741824).toFixed(1) + ' GB'
}
