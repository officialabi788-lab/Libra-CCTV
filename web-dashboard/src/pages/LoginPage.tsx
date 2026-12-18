import { useState } from 'react'
import { supabase, isSupabaseConfigured } from '../lib/supabase'
import { Shield } from 'lucide-react'

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!isSupabaseConfigured) {
      setError('Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env to enable real authentication.')
      return
    }
    setLoading(true)
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) setError(error.message)
    setLoading(false)
  }

  return (
    <div className="login-wrap">
      <div className="login-card">
        <div className="login-brand">
          <Shield size={38} color="#2dd4ff" strokeWidth={1.5} style={{ margin: '0 auto 10px' }} />
          <span className="brand-mark">LIBRA <span>CCTV</span></span>
          <p>INTELLIGENT SURVEILLANCE SYSTEM</p>
        </div>
        <form onSubmit={onSubmit}>
          <div className="field">
            <label htmlFor="email">Email</label>
            <input id="email" className="input" type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="operator@libra.security" required autoComplete="username" />
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <input id="password" className="input" type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="••••••••" required autoComplete="current-password" />
          </div>
          <button type="submit" className="btn-primary" style={{ width: '100%', marginTop: 8, padding: '12px 16px' }} disabled={loading}>
            {loading ? 'AUTHENTICATING...' : 'SECURE SIGN IN'}
          </button>
          {error && <div className="login-error">{error}</div>}
        </form>
        <div className="login-note">
          <strong style={{ color: '#9fb3cc' }}>Authorized access only.</strong> All access is logged.
          <br />Roles: Master Administrator / Security Operator / Viewer.
          {!isSupabaseConfigured && <><br /><br /><span style={{ color: '#f5c451' }}>Configuration required:</span> connect a Supabase project to enable authentication and live data.</>}
        </div>
      </div>
    </div>
  )
}
