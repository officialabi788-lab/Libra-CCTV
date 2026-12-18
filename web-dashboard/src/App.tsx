import { Routes, Route, Navigate } from 'react-router-dom'
import { useEffect, useState, createContext, useContext } from 'react'
import { supabase, isSupabaseConfigured } from './lib/supabase'
import type { Profile } from './types'
import VisionPage from './pages/VisionPage'
import DashboardPage from './pages/DashboardPage'
import LoginPage from './pages/LoginPage'
import EventsPage from './pages/EventsPage'
import CamerasPage from './pages/CamerasPage'
import UsersPage from './pages/UsersPage'
import AuditPage from './pages/AuditPage'

interface AuthCtx {
  profile: Profile | null
  loading: boolean
  signOut: () => Promise<void>
  demoMode: boolean
}

const AuthContext = createContext<AuthCtx>({ profile: null, loading: true, signOut: async () => {}, demoMode: false })
export const useAuth = () => useContext(AuthContext)

const DEMO_PROFILE: Profile = {
  id: 'demo-admin',
  email: 'admin@libra.local',
  full_name: 'Master Administrator',
  role: 'admin',
  created_at: new Date().toISOString(),
}

export default function App() {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const [demoMode, setDemoMode] = useState(false)

  useEffect(() => {
    let mounted = true

    async function load() {
      if (!isSupabaseConfigured) {
        // Demo mode: auto-login as admin for preview
        if (mounted) { setProfile(DEMO_PROFILE); setDemoMode(true); setLoading(false) }
        return
      }
      const { data: { session } } = await supabase.auth.getSession()
      if (session?.user && mounted) {
        const { data } = await supabase.from('profiles').select('*').eq('id', session.user.id).maybeSingle()
        if (mounted) setProfile((data as Profile) || { id: session.user.id, email: session.user.email || '', full_name: null, role: 'viewer', created_at: new Date().toISOString() })
      }
      if (mounted) setLoading(false)
    }
    load()

    const { data: sub } = supabase.auth.onAuthStateChange(async (_event, session) => {
      if (!isSupabaseConfigured) return
      if (session?.user) {
        const { data } = await supabase.from('profiles').select('*').eq('id', session.user.id).maybeSingle()
        setProfile((data as Profile) || { id: session.user.id, email: session.user.email || '', full_name: null, role: 'viewer', created_at: new Date().toISOString() })
      } else {
        setProfile(null)
      }
      setLoading(false)
    })

    return () => { mounted = false; sub.subscription.unsubscribe() }
  }, [])

  const signOut = async () => {
    if (!isSupabaseConfigured) { setProfile(DEMO_PROFILE); return }
    await supabase.auth.signOut()
    setProfile(null)
  }

  if (loading) {
    return <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#7f93ad', fontFamily: 'Rajdhani, sans-serif', letterSpacing: '0.2em' }}>INITIALIZING LIBRA CCTV...</div>
  }

  return (
    <AuthContext.Provider value={{ profile, loading, signOut, demoMode }}>
      <Routes>
        <Route path="/login" element={profile ? <Navigate to="/" /> : <LoginPage />} />
        <Route path="/" element={profile ? <VisionPage /> : <Navigate to="/login" />} />
        <Route path="/vision" element={profile ? <VisionPage /> : <Navigate to="/login" />} />
        <Route path="/dashboard" element={profile ? <DashboardPage /> : <Navigate to="/login" />} />
        <Route path="/events" element={profile ? <EventsPage /> : <Navigate to="/login" />} />
        <Route path="/cameras" element={profile ? <CamerasPage /> : <Navigate to="/login" />} />
        <Route path="/users" element={profile ? <UsersPage /> : <Navigate to="/login" />} />
        <Route path="/audit" element={profile ? <AuditPage /> : <Navigate to="/login" />} />
        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
    </AuthContext.Provider>
  )
}
