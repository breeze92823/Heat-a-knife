// Number labels for the windows.
// 1.5 -> "1.5", 2 -> "2", 1.35 -> "1.35"
export function mult(x) {
  if (x >= 100) return Math.round(x).toLocaleString('en-US')
  return String(Math.round(x * 100) / 100)
}
// 0.35 -> "+35%"
export const pct = (x) => `+${Math.round(x * 100).toLocaleString('en-US')}%`
