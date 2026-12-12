// Kaizen AI chat proxy: keeps the Azure key on the server. Stateless and logs nothing: the app sends the whole
// (incognito) conversation each time and the reply goes straight back.
// Secrets (Dashboard -> Edge Functions -> Secrets): AZURE_AI_ENDPOINT (…/openai/v1), AZURE_AI_KEY,
// AZURE_AI_MODEL (deployment name), ALLOWED_EMAILS (comma-separated; anyone else is refused).
import { createClient } from 'npm:@supabase/supabase-js@2';

const SYSTEM =
  "You are Kaizen, a private assistant inside the user's personal life app (fitness, food, attendance, money, habits, tasks). " +
  'Be direct, warm and concise. Use plain language. This chat is incognito: nothing is saved after it closes.';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'POST only' });

  const jwt = req.headers.get('Authorization')?.replace('Bearer ', '') ?? '';
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!);
  const { data: { user } } = await sb.auth.getUser(jwt);
  const allowed = (Deno.env.get('ALLOWED_EMAILS') ?? '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);
  if (!user?.email || !allowed.includes(user.email.toLowerCase())) return json(403, { error: 'Not allowed' });

  let messages: { role: string; content: string }[];
  try {
    ({ messages } = await req.json());
  } catch {
    return json(400, { error: 'Bad JSON' });
  }
  if (!Array.isArray(messages) || !messages.length) return json(400, { error: 'messages required' });
  // only user/assistant turns from the app, capped so one chat can't run up a huge bill
  const turns = messages
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .slice(-40)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 8000) }));

  const r = await fetch(`${Deno.env.get('AZURE_AI_ENDPOINT')}/chat/completions`, {
    method: 'POST',
    headers: { 'api-key': Deno.env.get('AZURE_AI_KEY')!, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: Deno.env.get('AZURE_AI_MODEL'), messages: [{ role: 'system', content: SYSTEM }, ...turns], max_tokens: 1500 }),
  });
  const out = await r.json().catch(() => ({}));
  if (!r.ok) return json(502, { error: out?.error?.message ?? `Azure error ${r.status}` });
  return json(200, { reply: out.choices?.[0]?.message?.content ?? '' });
});
