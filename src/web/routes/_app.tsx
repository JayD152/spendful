import { createFileRoute, Outlet, Link, useNavigate, useMatches } from '@tanstack/react-router'
import { useAuth } from '../lib/auth'
import { useEffect, useState } from 'react'
import {
  LayoutDashboard,
  ClipboardCheck,
  Landmark,
  Repeat,
  Target,
  ArrowLeftRight,
  Lightbulb,
  Shield,
  LogOut,
  Sprout,
  Menu,
  X,
} from 'lucide-react'

export const Route = createFileRoute('/_app')({
  component: AppLayout,
})

const baseNavItems = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/check-in', label: 'Weekly Check-In', icon: ClipboardCheck },
  { to: '/accounts', label: 'Accounts & Debt', icon: Landmark },
  { to: '/subscriptions', label: 'Subscriptions', icon: Repeat },
  { to: '/goals', label: 'Goals', icon: Target },
  { to: '/transactions', label: 'Transactions', icon: ArrowLeftRight },
  { to: '/insights', label: 'Insights', icon: Lightbulb },
] as const

function AppLayout() {
  const { isAuthenticated, user, signOut, isLoading } = useAuth()
  const navigate = useNavigate()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const matches = useMatches()
  const currentPath = matches[matches.length - 1]?.fullPath || '/dashboard'

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      navigate({ to: '/' })
    }
  }, [isAuthenticated, isLoading, navigate])

  if (isLoading) return null
  if (!isAuthenticated || !user) return null

  const navItems = user.isAdmin
    ? ([...baseNavItems, { to: '/admin', label: 'Admin', icon: Shield }] as const)
    : baseNavItems

  const initials = user.name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)

  return (
    <div className="min-h-svh flex">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/60 z-40 lg:hidden backdrop-blur-xs"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`
          fixed lg:sticky top-0 left-0 z-50 h-svh w-[264px]
          bg-sidebar border-r border-sidebar-border
          flex flex-col
          transition-transform duration-300 ease-out
          ${sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}
        `}
      >
        {/* Logo */}
        <div className="flex items-center gap-2.5 px-6 py-5 border-b border-sidebar-border">
          <div className="w-8 h-8 rounded-lg bg-primary/15 flex items-center justify-center border border-primary/20">
            <Sprout className="w-4.5 h-4.5 text-primary" />
          </div>
          <div>
            <span className="text-lg font-bold tracking-tight block leading-none">
              Spend<span className="text-primary">ful</span>
            </span>
            <span className="text-[10px] text-muted-foreground tracking-wider uppercase font-medium">
              Weekly Ledger
            </span>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="ml-auto lg:hidden text-muted-foreground hover:text-foreground"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const isActive = currentPath === item.to
            const isCheckIn = item.to === '/check-in'
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setSidebarOpen(false)}
                className={`
                  relative flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium
                  transition-all duration-200
                  ${
                    isActive
                      ? 'bg-primary/12 text-primary'
                      : 'text-muted-foreground hover:text-foreground hover:bg-sidebar-accent'
                  }
                `}
              >
                {isActive && (
                  <div className="absolute -left-3 top-1/2 -translate-y-1/2 w-[3px] h-5 bg-primary rounded-r-full" />
                )}
                <item.icon className="w-[18px] h-[18px] shrink-0" />
                <span className="flex-1">{item.label}</span>
                {isCheckIn && !isActive && (
                  <span className="text-[9px] uppercase tracking-wider font-semibold px-1.5 py-0.5 rounded bg-primary/10 text-primary">
                    Log
                  </span>
                )}
              </Link>
            )
          })}
        </nav>

        {/* Privacy note */}
        <div className="mx-3 mb-3 px-3 py-2.5 rounded-xl bg-secondary/40 border border-border/60">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            100% Manual Entry
          </p>
          <p className="text-[11px] text-muted-foreground/80 mt-0.5 leading-snug">
            No bank logins required. Log your numbers once a week to track changes.
          </p>
        </div>

        {/* User section */}
        <div className="px-3 py-4 border-t border-sidebar-border">
          <div className="flex items-center gap-3 px-3 py-2">
            <div className="w-8 h-8 rounded-full bg-primary/15 border border-primary/20 flex items-center justify-center text-xs font-semibold text-primary">
              {initials}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">{user.name}</p>
              <p className="text-xs text-muted-foreground truncate">{user.email}</p>
            </div>
            <button
              onClick={signOut}
              className="text-muted-foreground hover:text-destructive transition-colors"
              title="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main content */}
      <main className="flex-1 min-w-0">
        {/* Mobile header */}
        <header className="sticky top-0 z-30 lg:hidden flex items-center justify-between gap-3 px-4 py-3 bg-background/85 backdrop-blur-md border-b border-border">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="text-muted-foreground hover:text-foreground"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2">
              <Sprout className="w-4 h-4 text-primary" />
              <span className="font-semibold text-sm">Spendful</span>
            </div>
          </div>
          <Link
            to="/check-in"
            className="text-xs font-semibold bg-primary text-primary-foreground px-3 py-1.5 rounded-lg"
          >
            Check-In
          </Link>
        </header>

        <div className="p-4 sm:p-6 lg:p-8 max-w-[1400px] mx-auto">
          <Outlet />
        </div>
      </main>
    </div>
  )
}
