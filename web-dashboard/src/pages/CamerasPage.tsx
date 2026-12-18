import { useEffect, useState } from 'react'
import Layout from '../components/Layout'
import { getCameras, updateCamera } from '../lib/api'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import type { Camera } from '../types'
import { useAuth } from '../App'
import { Plus, Save } from 'lucide-react'

export default function CamerasPage() {
  const { profile } = useAuth()
  const [cameras, setCameras] = useState<Camera[]>([])
  const [saving, setSaving] = useState<string | null>(null)
  const isAdmin = profile?.role === 'admin'

  const load = async () => { setCameras(await getCameras()) }
  useEffect(() => { load() }, [])

  const onSave = async (cam: Camera) => {
    setSaving(cam.id)
    await updateCamera(cam.id, { name: cam.name, location: cam.location, status: cam.status, config: cam.config })
    setSaving(null)
  }

  const addCamera = async () => {
    if (!isSupabaseConfigured) { alert('Connect Supabase to add cameras.'); return }
    const name = prompt('Camera name (e.g. FRONT GATE):')
    if (!name) return
    await supabase.from('cameras').insert({ name, location: '', status: 'offline', config: { sensitivity: 70, motion_enabled: true, object_detection_enabled: true, recording_enabled: true } })
    load()
  }

  const updateLocal = (id: string, patch: Partial<Camera>) => {
    setCameras(prev => prev.map(c => c.id === id ? { ...c, ...patch } : c))
  }

  return (
    <Layout title="Camera Management">
      <div className="main-layout" style={{ gridTemplateColumns: '1fr' }}>
        <div className="panel">
          <div className="panel-header">
            <div className="panel-title"><span className="dot"></span>Registered Cameras</div>
            {isAdmin && <button className="btn-primary" onClick={addCamera}><Plus size={13} style={{ marginRight: 6, verticalAlign: '-2px' }} />Add Camera</button>}
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Location</th>
                  <th>Status</th>
                  <th>Sensitivity</th>
                  <th>Motion</th>
                  <th>Object AI</th>
                  <th>Recording</th>
                  <th className="hide-mobile">Last Seen</th>
                  {isAdmin && <th>Save</th>}
                </tr>
              </thead>
              <tbody>
                {cameras.map(c => (
                  <tr key={c.id}>
                    <td>
                      {isAdmin ? <input className="input" value={c.name} onChange={e => updateLocal(c.id, { name: e.target.value })} style={{ minWidth: 140 }} /> : c.name}
                    </td>
                    <td>
                      {isAdmin ? <input className="input" value={c.location || ''} onChange={e => updateLocal(c.id, { location: e.target.value })} style={{ minWidth: 140 }} /> : (c.location || '—')}
                    </td>
                    <td>
                      {isAdmin ? (
                        <select className="input" value={c.status} onChange={e => updateLocal(c.id, { status: e.target.value as Camera['status'] })}>
                          <option value="online">online</option>
                          <option value="offline">offline</option>
                          <option value="degraded">degraded</option>
                          <option value="unknown">unknown</option>
                        </select>
                      ) : <span className={`status-badge ${c.status === 'online' ? 'ok' : c.status === 'degraded' ? 'warn' : 'idle'}`}>{c.status}</span>}
                    </td>
                    <td>
                      {isAdmin ? <input className="input" type="number" min={10} max={100} value={c.config?.sensitivity ?? 70} onChange={e => updateLocal(c.id, { config: { ...c.config, sensitivity: Number(e.target.value) } })} style={{ width: 80 }} /> : <span className="mono">{c.config?.sensitivity ?? 70}%</span>}
                    </td>
                    <td><Toggle checked={!!c.config?.motion_enabled} disabled={!isAdmin} onChange={v => updateLocal(c.id, { config: { ...c.config, motion_enabled: v } })} /></td>
                    <td><Toggle checked={!!c.config?.object_detection_enabled} disabled={!isAdmin} onChange={v => updateLocal(c.id, { config: { ...c.config, object_detection_enabled: v } })} /></td>
                    <td><Toggle checked={!!c.config?.recording_enabled} disabled={!isAdmin} onChange={v => updateLocal(c.id, { config: { ...c.config, recording_enabled: v } })} /></td>
                    <td className="hide-mobile mono muted" style={{ whiteSpace: 'nowrap' }}>{c.last_seen_at ? new Date(c.last_seen_at).toLocaleString() : '—'}</td>
                    {isAdmin && <td><button className="btn-ghost" onClick={() => onSave(c)} disabled={saving === c.id}><Save size={13} /></button></td>}
                  </tr>
                ))}
                {cameras.length === 0 && <tr><td colSpan={9} className="empty-state">NO CAMERAS REGISTERED</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </Layout>
  )
}

function Toggle({ checked, disabled, onChange }: { checked: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <button onClick={() => !disabled && onChange(!checked)} aria-pressed={checked}
      style={{ width: 36, height: 20, borderRadius: 10, border: '1px solid ' + (checked ? 'rgba(45,212,255,0.6)' : '#2a3d5a'), background: checked ? 'rgba(45,212,255,0.2)' : '#0a1220', position: 'relative', cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.6 : 1, transition: 'all 150ms' }}>
      <span style={{ position: 'absolute', top: 2, left: checked ? 18 : 2, width: 14, height: 14, borderRadius: '50%', background: checked ? '#2dd4ff' : '#5c6f87', transition: 'left 150ms' }} />
    </button>
  )
}
