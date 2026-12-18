// Deno Edge Function — sends Telegram notifications for LIBRA CCTV alerts.
// Secrets: TELEGRAM_BOT_TOKEN, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (all server-side only)
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

Deno.serve(async (req: Request) => {
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  }
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })

  try {
    const auth = req.headers.get('Authorization') || ''
    const token = auth.replace('Bearer ', '')
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
      { global: { headers: { Authorization: req.headers.get('Authorization')! } } }
    )

    // Verify caller (JWT) — only authenticated operator/admin can dispatch
    const { data: { user }, error: authError } = await supabase.auth.getUser(token)
    if (authError || !user) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: cors })

    const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
    if (!profile || !['admin', 'operator'].includes(profile.role)) {
      return new Response(JSON.stringify({ error: 'Forbidden' }), { status: 403, headers: cors })
    }

    const body = await req.json()
    const { message, event_id, camera_id } = body as { message: string; event_id?: string; camera_id?: string }
    if (!message) return new Response(JSON.stringify({ error: 'message required' }), { status: 400, headers: cors })

    const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN')
    const chatId = Deno.env.get('TELEGRAM_CHAT_ID') || body.chat_id
    if (!botToken || !chatId) {
      return new Response(JSON.stringify({ error: 'Telegram not configured' }), { status: 503, headers: cors })
    }

    const text = `🚨 *LIBRA CCTV ALERT*\n${message}\n\nCamera: ${camera_id || 'unknown'}\nEvent: ${event_id || 'n/a'}\nTime: ${new Date().toISOString()}`
    const tg = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'Markdown' }),
    })
    const tgResult = await tg.json()
    if (!tg.ok) return new Response(JSON.stringify({ error: tgResult }), { status: 502, headers: cors })

    // Record audit
    await supabase.from('audit_logs').insert({
      user_id: user.id, action: 'TELEGRAM_ALERT_SENT',
      resource: event_id || camera_id || 'alert', details: { ok: true }
    })

    return new Response(JSON.stringify({ ok: true }), { headers: { ...cors, 'Content-Type': 'application/json' } })
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), { status: 500, headers: cors })
  }
})
