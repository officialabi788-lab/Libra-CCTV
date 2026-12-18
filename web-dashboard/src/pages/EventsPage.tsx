import { useEffect, useMemo, useState } from 'react'
import Layout from '../components/Layout'
import { getEvents, getCameras, deleteEvent } from '../lib/api'
import type { DetectionEvent, Camera } from '../types'
import { useAuth } from '../App'
import { Download, Trash2, Play, Image as ImageIcon, Search } from 'lucide-react'

export default function EventsPage() {
  const { profile } = useAuth()
  const [events, setEvents] = useState<DetectionEvent[]>([])
  const [cameras, setCameras] = useState<Camera[]>([])
  const [q, setQ] = useState('')
  const [typeFilter, setTypeFilter] = useState('all')
  const [cameraFilter, setCameraFilter] = useState('all')
  const [loading, setLoading] = useState(true)

  const load = async () => {
    setLoading(true)
    const [e, c] = await Promise.all([getEvents(200), getCameras()])
    setEvents(e); setCameras(c)
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  const filtered = useMemo(() => {
    return events.filter(e => {
      if (typeFilter !== 'all' && e.event_type !== typeFilter) return false
      if (cameraFilter !== 'all' && e.camera_id !== cameraFilter) return false
      if (q) {
        const hay = `${e.event_type} ${e.camera_name} ${e.camera_id} ${JSON.stringify(e.metadata)}`.toLowerCase()
        if (!hay.includes(q.toLowerCase())) return false
      }
      return true
    })
  }, [events, q, typeFilter, cameraFilter])

  const onDelete = async (id: string) => {
    if (!confirm('Delete this event? This cannot be undone.')) return
    await deleteEvent(id)
    setEvents(prev => prev.filter(e => e.id !== id))
  }

  const exportCSV = () => {
    const header = ['id','created_at','camera','event_type','confidence','object_count','motion_detected','snapshot_url','clip_url']
    const rows = filtered.map(e => [e.id, e.created_at, e.camera_name || e.camera_id || '', e.event_type, e.confidence ?? '', e.object_count, e.motion_detected, e.snapshot_url || '', e.clip_url || ''])
    const csv = [header, ...rows].map(r => r.map(v => `"${String(v).replace(/"/g,'""')}"`).join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a'); a.href = url; a.download = `libra-cctv-events-${new Date().toISOString().slice(0,10)}.csv`; a.click()
    URL.revokeObjectURL(url)
  }

  const canManage = profile?.role === 'admin' || profile?.role === 'operator'

  return (
    <Layout title="Event Management">
      <div className="main-layout" style={{ gridTemplateColumns: '1fr' }}>
        <div className="panel">
          <div className="panel-header">
            <div className="panel-title"><span className="dot"></span>Detection Events</div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <span className="muted mono" style={{ fontSize: 10 }}>{filtered.length} / {events.length}</span>
              <button className="btn-ghost" onClick={exportCSV}><Download size={13} style={{ marginRight: 6, verticalAlign: '-2px' }} />Export CSV</button>
            </div>
          </div>
          <div className="filter-bar">
            <div style={{ position: 'relative', flex: '1 1 220px' }}>
              <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#5c6f87' }} />
              <input className="input" placeholder="Search events..." value={q} onChange={e => setQ(e.target.value)} style={{ paddingLeft: 32, width: '100%' }} />
            </div>
            <select className="input" value={typeFilter} onChange={e => setTypeFilter(e.target.value)}>
              <option value="all">All types</option>
              <option value="person">Person</option>
              <option value="vehicle">Vehicle</option>
              <option value="motion">Motion</option>
              <option value="intrusion">Intrusion</option>
              <option value="object">Object</option>
              <option value="presence">Presence</option>
              <option value="scene_change">Scene change</option>
            </select>
            <select className="input" value={cameraFilter} onChange={e => setCameraFilter(e.target.value)}>
              <option value="all">All cameras</option>
              {cameras.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <button className="btn-ghost" onClick={load}>Refresh</button>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Camera</th>
                  <th>Type</th>
                  <th>Confidence</th>
                  <th>Objects</th>
                  <th>Motion</th>
                  <th className="hide-mobile">Snapshot</th>
                  <th className="hide-mobile">Clip</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading && <tr><td colSpan={9} className="empty-state">LOADING EVENTS...</td></tr>}
                {!loading && filtered.length === 0 && <tr><td colSpan={9} className="empty-state">NO EVENTS FOUND</td></tr>}
                {!loading && filtered.map(e => (
                  <tr key={e.id}>
                    <td className="mono" style={{ whiteSpace: 'nowrap' }}>{new Date(e.created_at).toLocaleString('en-GB', { day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit', second:'2-digit' })}</td>
                    <td>{e.camera_name || e.camera_id || '—'}</td>
                    <td><span className={`event-tag ${e.event_type}`}>{e.event_type.replace('_',' ')}</span></td>
                    <td className="mono">{e.confidence != null ? `${(e.confidence * 100).toFixed(0)}%` : '—'}</td>
                    <td className="mono">{e.object_count}</td>
                    <td>{e.motion_detected ? <span style={{ color: '#f5c451' }}>YES</span> : <span className="muted">NO</span>}</td>
                    <td className="hide-mobile">
                      {e.snapshot_url ? <a href={e.snapshot_url} target="_blank" rel="noreferrer" className="btn-ghost" style={{ padding: '4px 8px', display: 'inline-flex', gap: 4, alignItems: 'center' }}><ImageIcon size={12} />View</a> : <span className="muted">—</span>}
                    </td>
                    <td className="hide-mobile">
                      {e.clip_url ? <a href={e.clip_url} target="_blank" rel="noreferrer" className="btn-ghost" style={{ padding: '4px 8px', display: 'inline-flex', gap: 4, alignItems: 'center' }}><Play size={12} />Play</a> : <span className="muted">—</span>}
                    </td>
                    <td>
                      {canManage ? (
                        <button className="btn-danger" style={{ padding: '5px 8px' }} onClick={() => onDelete(e.id)} title="Delete"><Trash2 size={12} /></button>
                      ) : <span className="muted">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </Layout>
  )
}
