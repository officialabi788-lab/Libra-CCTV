import { useEffect, useState } from 'react'
import Layout from '../components/Layout'
import { getProfiles } from '../lib/api'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import type { Profile, UserRole } from '../types'
import { useAuth } from '../App'
import { ShieldAlert } from 'lucide-react'

export default function UsersPage() {
  const { profile } = useAuth()
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [loading, setLoading] = useState(true)

  const load = async () => { setLoading(true); setProfiles(await getProfiles()); setLoading(false) }
  useEffect(() => { load() }, [])

  const updateRole = async (id: string, role: UserRole) => {
    if (!isSupabaseConfigured) { alert('Connect Supabase to manage users.'); return }
    await supabase.from('profiles').update({ role }).eq('id', id)
    setProfiles(prev => prev.map(p => p.id === id ? { ...p, role } : p))
  }

  if (profile?.role !== 'admin') {
    return (
      <Layout title="User Management">
        <div className="main-layout" style={{ gridTemplateColumns: '1fr' }}>
          <div className="panel"><div className="panel-body" style={{ padding: 40, textAlign: 'center', color: '#7f93ad' }}>
            <ShieldAlert size={32} style={{ margin: '0 auto 12px', display: 'block', color: '#f5c451' }} />
            Administrator access required.
          </div></div>
        </div>
      </Layout>
    )
  }

  return (
    <Layout title="User Management">
      <div className="main-layout" style={{ gridTemplateColumns: '1fr' }}>
        <div className="panel">
          <div className="panel-header">
            <div className="panel-title"><span className="dot"></span>Users & Roles</div>
            <span className="muted mono" style={{ fontSize: 10 }}>{profiles.length} USERS</span>
          </div>
          <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--line-soft)', fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.7 }}>
            Roles: <span style={{ color: '#2dd4ff' }}>admin</span> (full control), <span style={{ color: '#f5c451' }}>operator</span> (monitor + manage events/cameras), <span style={{ color: '#9fb3cc' }}>viewer</span> (read-only).
            New users are created via Supabase Auth; profiles are auto-provisioned by database trigger.
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead><tr><th>Name</th><th>Email</th><th>Role</th><th className="hide-mobile">User ID</th><th className="hide-mobile">Created</th></tr></thead>
              <tbody>
                {loading && <tr><td colSpan={5} className="empty-state">LOADING...</td></tr>}
                {!loading && profiles.map(p => (
                  <tr key={p.id}>
                    <td>{p.full_name || '—'}</td>
                    <td className="mono">{p.email}</td>
                    <td>
                      <select className="input" value={p.role} onChange={e => updateRole(p.id, e.target.value as UserRole)} style={{ minWidth: 130 }}>
                        <option value="admin">admin</option>
                        <option value="operator">operator</option>
                        <option value="viewer">viewer</option>
                      </select>
                    </td>
                    <td className="hide-mobile mono muted" style={{ fontSize: 10 }}>{p.id}</td>
                    <td className="hide-mobile mono muted">{new Date(p.created_at).toLocaleDateString()}</td>
                  </tr>
                ))}
                {!loading && profiles.length === 0 && <tr><td colSpan={5} className="empty-state">NO USERS FOUND</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </Layout>
  )
}
