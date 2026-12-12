// Kaizen AI chat proxy: keeps the Azure key on the server. Stateless and logs nothing: the app sends the whole
// (incognito) conversation each time and the reply goes straight back.
// Secret (Dashboard -> Edge Functions -> Secrets): AZURE_AI_KEY. Optional overrides: AZURE_AI_ENDPOINT, AZURE_AI_MODEL,
// ALLOWED_EMAILS (comma-separated; anyone else is refused).
import { createClient } from 'npm:@supabase/supabase-js@2';

const ENDPOINT = Deno.env.get('AZURE_AI_ENDPOINT') ?? 'https://ayushjadaun6-5117-resource.services.ai.azure.com/openai/v1';
const MODEL = Deno.env.get('AZURE_AI_MODEL') ?? 'grok-4-1-fast-non-reasoning';
const ALLOWED = (Deno.env.get('ALLOWED_EMAILS') ?? 'ayushjadaun6@gmail.com').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);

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
  if (!user?.email || !ALLOWED.includes(user.email.toLowerCase())) return json(403, { error: 'Not allowed' });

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

  const key = Deno.env.get('AZURE_AI_KEY');
  if (!key) return json(500, { error: 'AZURE_AI_KEY secret is not set' });
  const r = await fetch(`${ENDPOINT}/chat/completions`, {
    method: 'POST',
    headers: { 'api-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: MODEL, messages: [{ role: 'system', content: SYSTEM }, ...turns], max_tokens: 1500 }),
  });
  const out = await r.json().catch(() => ({}));
  if (!r.ok) return json(502, { error: out?.error?.message ?? `Azure error ${r.status}` });
  return json(200, { reply: out.choices?.[0]?.message?.content ?? '' });
});
