import { getMimeFromKey } from "./utils";

type Env = { R2_BUCKET: R2Bucket; ASSETS_PUBLIC_BASE_URL?: string };

export async function streamAsset(env: Env, key: string) {
  const obj = await env.R2_BUCKET.get(key);
  if (!obj) return new Response("", { status: 404 });
  const ct = obj.httpMetadata?.contentType || getMimeFromKey(key);
  return new Response(obj.body, { headers: { "content-type": ct } });
}

export async function searchImage(env: Env, query: string) {
  const terms = normalizeQuery(query).filter(t => !STOPWORDS.has(stripAccents(t)));
  let cursor: string | undefined = undefined;
  let best: string | null = null;
  let bestScore = -Infinity;
  do {
    const list = await env.R2_BUCKET.list({ cursor });
    for (const o of list.objects) {
      const k = o.key.toLowerCase();
      const kAscii = stripAccents(k);
      let score = 0;
      for (const t of terms) {
        const tt = stripAccents(t);
        if (k.includes(t) || kAscii.includes(tt)) score += 1;
      }
      if (score > bestScore && score > 0) {
        bestScore = score;
        best = o.key;
      }
    }
    cursor = list.truncated ? list.cursor : undefined;
  } while (cursor);
  if (!best) return null;
  if (env.ASSETS_PUBLIC_BASE_URL) return `${env.ASSETS_PUBLIC_BASE_URL.replace(/\/$/, "")}/${best}`;
  return `/assets/${best}`;
}

function normalizeQuery(q: string) {
  return q.toLowerCase().replace(/[^a-z0-9\p{L}\s]/gu, " ").split(/\s+/).filter(Boolean);
}

function stripAccents(s: string) {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

const STOPWORDS = new Set([
  "anh",
  "hinh",
  "hinh anh",
  "xem",
  "gui",
  "cho",
  "cho xem",
  "xem anh",
  "xem hinh",
  "buc",
]);