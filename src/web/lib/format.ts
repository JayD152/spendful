export function formatCurrency(amount: number, opts?: { signed?: boolean; decimals?: number }): string {
  const decimals = opts?.decimals ?? 2
  const abs = Math.abs(Number.isFinite(amount) ? amount : 0)
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })
  if (amount < 0) return `-$${formatted}`
  if (opts?.signed && amount > 0) return `+$${formatted}`
  return `$${formatted}`
}

export function formatShortDate(isoDate: string | null | undefined): string {
  if (!isoDate) return '—'
  const clean = isoDate.slice(0, 10)
  const date = new Date(`${clean}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) return isoDate
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
}

export function formatFullDate(isoDate: string | null | undefined): string {
  if (!isoDate) return '—'
  const clean = isoDate.slice(0, 10)
  const date = new Date(`${clean}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) return isoDate
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10)
}

export function formatRelativeDays(days: number): string {
  if (days <= 0) return 'Today'
  if (days === 1) return 'Tomorrow'
  if (days < 7) return `In ${days} days`
  const weeks = Math.round(days / 7)
  if (days < 30) return `In ${weeks} wk${weeks === 1 ? '' : 's'}`
  return `In ${Math.round(days / 30)} mo`
}

export function formatPctDelta(pct: number | null | undefined): string | null {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) return null
  if (pct === 0) return '0.0%'
  return `${pct > 0 ? '+' : ''}${pct.toFixed(1)}%`
}
