// Deno Edge Function — sends email notifications for LIBRA CCTV alerts via Resend API.
// Secrets: RESEND_API_KEY, ALERT_FROM_EMAIL, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

Deno.serve(async (req: Request) => {
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  }
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })

  try {
    const token = (req.headers.get('Authorization') || '').replace('Bearer ', '')
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
      { global: { headers: { Authorization: req.headers.get('Authorization')! } } }
    )
    const { data: { user }, error: authError } = await supabase.auth.getUser(token)
    if (authError || !user) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: cors })
    const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
    if (!profile || !['admin', 'operator'].includes(profile.role)) {
      return new Response(JSON.stringify({ error: 'Forbidden' }), { status: 403, headers: cors })
    }

    const body = await req.json()
    const { to, message, event_id, camera_id, subject } = body as {
      to: string; message: string; event_id?: string; camera_id?: string; subject?: string
    }
    if (!to || !message) return new Response(JSON.stringify({ error: 'to and message required' }), { status: 400, headers: cors })

    const apiKey = Deno.env.get('RESEND_API_KEY')
    const from = Deno.env.get('ALERT_FROM_EMAIL') || 'LIBRA CCTV <alerts@yourdomain.com>'
    if (!apiKey) return new Response(JSON.stringify({ error: 'Email not configured' }), { status: 503, headers: cors })

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from, to: [to],
        subject: subject || `LIBRA CCTV Alert — ${new Date().toISOString()}`,
        html: `<h2 style="color:#0f1726">LIBRA CCTV Security Alert</h2><p>${message}</p><p><small>Camera: ${camera_id || 'unknown'}<br>Event: ${event_id || 'n/a'}<br>Time: ${new Date().toISOString()}</small></p>`,
      }),
    })
    if (!res.ok) return new Response(JSON.stringify({ error: await res.text() }), { status: 502, headers: cors })

    await supabase.from('audit_logs').insert({
      user_id: user.id, action: 'EMAIL_ALERT_SENT', resource: event_id || camera_id || 'alert', details: { to }
    })
    return new Response(JSON.stringify({ ok: true }), { headers: { ...cors, 'Content-Type': 'application/json' } })
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), { status: 500, headers: cors })
  }
})
