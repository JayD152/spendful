import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { Trash2, Shield, Loader2, RefreshCw } from 'lucide-react'
import { deleteAdminUser, fetchAdminUsers } from '../../api'
import { useAuth } from '../../lib/auth'

type AdminUser = {
  id: number
  name: string
  email: string
  avatar: string | null
  isAdmin: boolean
}

export const Route = createFileRoute('/_app/admin')({
  component: AdminPage,
})

function AdminPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [users, setUsers] = useState<AdminUser[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<number | null>(null)

  async function loadUsers() {
    setLoading(true)
    setError(null)
    try {
      const result = await fetchAdminUsers()
      setUsers(result)
    } catch (err: any) {
      setError(String(err?.response?.data?.error ?? err?.message ?? err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!user?.isAdmin) {
      navigate({ to: '/dashboard' })
      return
    }
    void loadUsers()
  }, [user, navigate])

  async function handleDeleteUser(id: number) {
    setDeletingId(id)
    try {
      await deleteAdminUser(id)
      await loadUsers()
    } catch (err: any) {
      setError(String(err?.response?.data?.error ?? err?.message ?? err))
    } finally {
      setDeletingId(null)
    }
  }

  if (!user?.isAdmin) return null

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Shield className="w-5 h-5 text-primary" />
            Admin Dashboard
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Manage users and access control
          </p>
        </div>
        <button
          onClick={() => void loadUsers()}
          className="flex items-center gap-2 px-3 py-2 rounded-xl border border-border text-xs font-semibold hover:bg-secondary/50 transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-coral/30 bg-coral/5 px-4 py-3 text-xs text-coral">
          {error}
        </div>
      )}

      <div className="bg-card border border-border rounded-2xl overflow-hidden">
        <div className="grid grid-cols-[1fr,1fr,120px,100px] gap-3 px-4 py-3 text-xs text-muted-foreground border-b border-border">
          <span>Name</span>
          <span>Email</span>
          <span>Role</span>
          <span>Actions</span>
        </div>
        {loading ? (
          <div className="px-4 py-6 flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading users...
          </div>
        ) : users.length === 0 ? (
          <div className="px-4 py-6 text-sm text-muted-foreground">No users found.</div>
        ) : (
          users.map((row) => (
            <div
              key={row.id}
              className="grid grid-cols-[1fr,1fr,120px,100px] gap-3 px-4 py-3 text-sm border-b border-border last:border-b-0 items-center"
            >
              <span className="font-medium truncate">{row.name}</span>
              <span className="text-muted-foreground truncate">{row.email}</span>
              <span>
                <span className={`inline-flex items-center rounded-md px-2 py-1 text-[10px] font-semibold ${row.isAdmin ? 'bg-primary/15 text-primary' : 'bg-secondary text-muted-foreground'}`}>
                  {row.isAdmin ? 'Admin' : 'User'}
                </span>
              </span>
              <button
                onClick={() => void handleDeleteUser(row.id)}
                disabled={deletingId === row.id || row.id === user.id}
                className="inline-flex items-center gap-1 text-coral hover:text-coral/80 disabled:opacity-40 disabled:cursor-not-allowed"
                title={row.id === user.id ? 'Cannot delete yourself' : 'Delete user'}
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
