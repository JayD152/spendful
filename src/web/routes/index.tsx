import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useAuth } from '../lib/auth'
import { useEffect } from 'react'
import {
  Sprout,
  ClipboardCheck,
  TrendingUp,
  Lock,
  ArrowRight,
  Loader2,
} from 'lucide-react'

export const Route = createFileRoute('/')({
  component: LandingPage,
})

function LandingPage() {
  const { isAuthenticated, signInWithGoogle, isLoading } = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    if (isAuthenticated) {
      navigate({ to: '/dashboard' })
    }
  }, [isAuthenticated, navigate])

  const features = [
    {
      icon: ClipboardCheck,
      title: 'Weekly Check-Ins',
      description:
        'Enter your weekly or biweekly pay, bank balances, debt, goals, and subscriptions with their due dates in under two minutes.',
    },
    {
      icon: TrendingUp,
      title: 'Automatic Week-over-Week Math',
      description:
        'Every entry is compared against your previous check-in so you instantly see net worth change, debt paid down, and implied weekly spending.',
    },
    {
      icon: Lock,
      title: 'Private by Design',
      description:
        'Zero bank linking. Zero third-party aggregators. Your numbers stay strictly manual and saved locally to your ledger.',
    },
  ]

  return (
    <div className="min-h-svh flex flex-col relative overflow-hidden">
      {/* Background effects */}
      <div className="hero-glow fixed inset-0 pointer-events-none" />
      <div
        className="fixed inset-0 pointer-events-none"
        style={{
          backgroundImage: 'radial-gradient(oklch(1 0 0 / 4%) 1px, transparent 1px)',
          backgroundSize: '24px 24px',
        }}
      />

      {/* Nav */}
      <nav className="relative z-10 flex items-center justify-between px-6 md:px-12 py-5">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-primary/15 border border-primary/20 flex items-center justify-center">
            <Sprout className="w-4.5 h-4.5 text-primary" />
          </div>
          <span className="text-xl font-bold tracking-tight">
            Spend<span className="text-primary">ful</span>
          </span>
        </div>
        <button
          onClick={signInWithGoogle}
          disabled={isLoading}
          className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
        >
          Sign In
        </button>
      </nav>

      {/* Hero */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 -mt-12">
        <div className="max-w-2xl mx-auto text-center animate-fade-in-up">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full glass text-xs font-medium text-primary mb-8">
            <Lock className="w-3.5 h-3.5" />
            100% manual &middot; No bank linking
          </div>

          <h1 className="text-4xl sm:text-5xl md:text-6xl font-bold tracking-tight leading-[1.08] mb-6">
            One check-in a week.
            <br />
            <span className="text-primary">Total clarity.</span>
          </h1>

          <p className="text-base sm:text-lg text-muted-foreground max-w-lg mx-auto mb-10 leading-relaxed font-light">
            Log your pay, bank balances, debts, savings goals, and subscriptions
            every week. Spendful compares every snapshot against the last so you
            always know where your money went.
          </p>

          <button
            onClick={signInWithGoogle}
            disabled={isLoading}
            className="group inline-flex items-center gap-3 bg-foreground text-background px-7 py-3.5 rounded-xl font-semibold text-base hover:opacity-90 transition-all active:scale-[0.98] disabled:opacity-60"
          >
            {isLoading ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <svg className="w-5 h-5" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
              </svg>
            )}
            Continue with Google
            <ArrowRight className="w-4 h-4 opacity-50 group-hover:translate-x-0.5 transition-transform" />
          </button>
        </div>

        {/* Features */}
        <div className="relative z-10 w-full max-w-4xl mx-auto mt-20 mb-16 grid grid-cols-1 md:grid-cols-3 gap-5">
          {features.map((feature, i) => (
            <div
              key={feature.title}
              className={`animate-fade-in-up stagger-${i + 3} glass rounded-2xl p-6 card-hover`}
            >
              <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center mb-4">
                <feature.icon className="w-5 h-5 text-primary" />
              </div>
              <h3 className="font-semibold text-sm mb-2">{feature.title}</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">{feature.description}</p>
            </div>
          ))}
        </div>
      </main>

      {/* Footer */}
      <footer className="relative z-10 text-center py-6 text-xs text-muted-foreground/50">
        100% manual weekly tracking &middot; No bank connections
      </footer>
    </div>
  )
}
