import { ArrowDownRight, ArrowUpRight, Minus, Sparkles } from 'lucide-react'
import { formatCurrency, formatPctDelta } from '../lib/format'

export function DeltaPill({
  delta,
  percent,
  invertSentiment = false,
  isNew = false,
  compact = false,
}: {
  delta: number | null | undefined
  percent?: number | null
  /** True for debt/spending where going DOWN is good (emerald) and going UP is bad (coral). */
  invertSentiment?: boolean
  isNew?: boolean
  compact?: boolean
}) {
  if (isNew) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-chart-3/12 text-chart-3 px-2 py-0.5 text-[10px] font-semibold tracking-wide uppercase">
        <Sparkles className="w-2.5 h-2.5" />
        New
      </span>
    )
  }

  if (delta === null || delta === undefined || Math.abs(delta) < 0.005) {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full bg-secondary/80 text-muted-foreground font-mono font-medium ${
          compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]'
        }`}
      >
        <Minus className="w-3 h-3" />
        $0.00
      </span>
    )
  }

  const isPositiveMove = delta > 0
  const isGood = invertSentiment ? !isPositiveMove : isPositiveMove
  const colorClass = isGood
    ? 'bg-primary/12 text-primary border border-primary/20'
    : 'bg-coral/12 text-coral border border-coral/20'
  const Icon = isPositiveMove ? ArrowUpRight : ArrowDownRight
  const pctStr = formatPctDelta(percent)

  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-full font-mono font-semibold tabular-nums ${colorClass} ${
        compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]'
      }`}
    >
      <Icon className="w-3 h-3 shrink-0" />
      <span>{formatCurrency(delta, { signed: true })}</span>
      {pctStr && !compact && <span className="opacity-70 ml-0.5">({pctStr})</span>}
    </span>
  )
}
