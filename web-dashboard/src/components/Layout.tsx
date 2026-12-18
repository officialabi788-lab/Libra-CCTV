import { NavLink } from 'react-router-dom'
import { useAuth } from '../App'
import { useEffect, useState } from 'react'
import { Shield, ScanLine, LayoutDashboard, CalendarClock, Camera, Users, ScrollText, LogOut, Radio } from 'lucide-react'

export default function Layout({ children, title }: { children: React.ReactNode; title?: string }) {
  const { profile, signOut, demoMode } = useAuth()
  const [now, setNow] = useState(new Date())
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t) }, [])

  const time = now.toLocaleTimeString('en-GB', { hour12: false })
  const date = now.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase()

  const nav = [
    { to: '/', icon: ScanLine, label: 'Vision Engine' },
    { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
    { to: '/events', icon: CalendarClock, label: 'Events' },
    { to: '/cameras', icon: Camera, label: 'Cameras' },
    { to: '/users', icon: Users, label: 'Users', adminOnly: true },
    { to: '/audit', icon: ScrollText, label: 'Audit Log', adminOnly: true },
  ]

  return (
    <div className="app-shell">
      <header className="topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          <div className="brand">
            <Shield size={26} color="#2dd4ff" strokeWidth={1.8} style={{ marginRight: 4 }} />
            <div>
              <div className="brand-mark">LIBRA <span>CCTV</span></div>
              <div className="brand-sub">Intelligent Surveillance System</div>
            </div>
          </div>
          <nav className="top-nav">
            {nav.filter(n => !n.adminOnly || profile?.role === 'admin').map(n => (
              <NavLink key={n.to} to={n.to} end={n.to === '/'} className={({ isActive }) => 'nav-link' + (isActive ? ' active' : '')}>
                <n.icon size={14} />
                <span>{n.label}</span>
              </NavLink>
            ))}
          </nav>
        </div>
        <div className="topbar-right">
          {demoMode && <span className="status-badge warn">DEMO MODE</span>}
          <div className="topbar-clock">
            <span className="time">{time}</span>
            <span>{date}</span>
          </div>
          <div className="topbar-user">
            <Radio size={14} color="#3ddc97" />
            <span style={{ maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{profile?.full_name || profile?.email}</span>
            <span className="role-pill">{profile?.role}</span>
            <button className="btn-ghost" onClick={signOut} title="Sign out" style={{ padding: '7px 8px' }}><LogOut size={14} /></button>
          </div>
        </div>
      </header>
      <div className="page-wrap">
        {title && <div className="page-title-row"><h1 className="page-title">{title}</h1></div>}
        {children}
      </div>
      <footer className="footer">
        <span>LIBRA CCTV v1.0.0</span>
        <span>SECURE MONITORING NODE</span>
        <span>{demoMode ? 'DEMO DATA — CONNECT SUPABASE FOR LIVE OPERATION' : 'CONNECTED'}</span>
      </footer>
    </div>
  )
}
