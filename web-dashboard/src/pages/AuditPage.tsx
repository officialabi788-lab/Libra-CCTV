import { useEffect, useState } from 'react'
import Layout from '../components/Layout'
import { getAuditLogs } from '../lib/api'
import type { AuditLog } from '../types'
import { useAuth } from '../App'
import { ShieldAlert } from 'lucide-react'

export default function AuditPage() {
  const { profile } = useAuth()
  const [logs, setLogs] = useState<AuditLog[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => { (async () => { setLoading(true); setLogs(await getAuditLogs(200)); setLoading(false) })() }, [])

  if (profile?.role !== 'admin') {
    return (
      <Layout title="Audit Log">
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
    <Layout title="Audit Log">
      <div className="main-layout" style={{ gridTemplateColumns: '1fr' }}>
        <div className="panel">
          <div className="panel-header">
            <div className="panel-title"><span className="dot"></span>Access & Action Log</div>
            <span className="muted mono" style={{ fontSize: 10 }}>{logs.length} ENTRIES</span>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead><tr><th>Time</th><th>User</th><th>Action</th><th>Resource</th><th className="hide-mobile">Details</th></tr></thead>
              <tbody>
                {loading && <tr><td colSpan={5} className="empty-state">LOADING...</td></tr>}
                {!loading && logs.map(l => (
                  <tr key={l.id}>
                    <td className="mono" style={{ whiteSpace: 'nowrap' }}>{new Date(l.created_at).toLocaleString('en-GB')}</td>
                    <td className="mono">{l.user_email || l.user_id || 'system'}</td>
                    <td><span className="status-badge idle">{l.action}</span></td>
                    <td className="mono">{l.resource}</td>
                    <td className="hide-mobile mono muted" style={{ maxWidth: 360, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{JSON.stringify(l.details)}</td>
                  </tr>
                ))}
                {!loading && logs.length === 0 && <tr><td colSpan={5} className="empty-state">NO AUDIT ENTRIES</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </Layout>
  )
}
