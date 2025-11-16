type Env = { KV_SESSIONS: KVNamespace };

export async function getSummary(env: Env, id: string) {
  return (await env.KV_SESSIONS.get(`summary:${id}`)) || "";
}

export async function setSummary(env: Env, id: string, summary: string) {
  await env.KV_SESSIONS.put(`summary:${id}`, summary, { expirationTtl: 60 * 60 * 24 });
}

export async function getPromptSuffixKV(kv: KVNamespace | undefined, id?: string) {
  if (!kv) return null;
  if (id) {
    const perUser = await kv.get(`config:prompt_suffix:${id}`);
    if (perUser) return perUser;
  }
  return (await kv.get(`config:prompt_suffix`)) || null;
}

export type HistoryMessage = { role: "user" | "assistant"; content: string };

export async function getHistory(env: Env, id: string, limit: number): Promise<HistoryMessage[]> {
  const raw = await env.KV_SESSIONS.get(`history:${id}`);
  if (!raw) return [];
  let arr: HistoryMessage[] = [];
  try {
    arr = JSON.parse(raw) as HistoryMessage[];
  } catch {
    arr = [];
  }
  if (!Array.isArray(arr)) return [];
  if (limit > 0 && arr.length > limit) return arr.slice(arr.length - limit);
  return arr;
}

export async function appendHistory(env: Env, id: string, messages: HistoryMessage[], limit: number) {
  const curr = await getHistory(env, id, Math.max(limit, 0) + messages.length);
  const next = curr.concat(messages);
  const trimmed = limit > 0 && next.length > limit ? next.slice(next.length - limit) : next;
  await env.KV_SESSIONS.put(`history:${id}`, JSON.stringify(trimmed), { expirationTtl: 60 * 60 * 24 * 7 });
}