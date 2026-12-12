import { signedInClient } from './sync';

export type ChatMsg = { role: 'user' | 'assistant'; content: string };

/** One AI reply for the whole conversation so far. Goes through the ai-chat Supabase function (key stays server-side). */
export async function chatReply(messages: ChatMsg[]): Promise<string> {
  const sb = await signedInClient();
  if (!sb) throw new Error('Log in first: Settings → Cloud sync.');
  const { data, error } = await sb.functions.invoke<{ reply?: string; error?: string }>('ai-chat', { body: { messages } });
  if (error) {
    // FunctionsHttpError carries the function's JSON body
    const body = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error(body?.error ?? error.message);
  }
  return data?.reply ?? '';
}
