import { openaiVision, openaiEmbed } from "./openai";

type Env = {
  KV_CONFIG?: KVNamespace;
  ASSETS_PUBLIC_BASE_URL?: string;
  R2_BUCKET: R2Bucket;
  OPENAI_API_KEY: string;
  OPENAI_MODEL: string;
  EMBEDDING_MODEL?: string;
};

type Meta = {
  key: string;
  caption: string;
  embedding: number[];
};

export async function ingestImage(env: Env, absUrl: string, key: string) {
  const visionPrompt = "Mô tả ngắn gọn, chính xác nội dung ảnh.";
  let caption = (await openaiVision(env, visionPrompt, absUrl)) || "";
  if (!caption) {
    const base = key.split("/").slice(-1)[0] || key;
    caption = (base.replace(/\.[a-z0-9]+$/i, "").replace(/[\-_]+/g, " ").trim()) || base;
  }
  const embedding = caption ? (await openaiEmbed(env, caption)) || [] : [];
  const meta: Meta = { key, caption, embedding };
  await saveMeta(env, meta);
  return meta;
}

export async function saveMeta(env: Env, meta: Meta) {
  if (!env.KV_CONFIG) return;
  const idxKey = `meta:index`;
  const metaKey = `meta:${meta.key}`;
  const existing = await env.KV_CONFIG.get(idxKey);
  let arr: string[] = [];
  try {
    arr = existing ? (JSON.parse(existing) as string[]) : [];
  } catch {
    arr = [];
  }
  if (!arr.includes(meta.key)) arr.push(meta.key);
  await env.KV_CONFIG.put(idxKey, JSON.stringify(arr));
  await env.KV_CONFIG.put(metaKey, JSON.stringify(meta));
}

export async function searchImageSemantic(env: Env, query: string): Promise<string | null> {
  const idxKey = `meta:index`;
  const existing = await env.KV_CONFIG?.get(idxKey);
  if (!existing) return null;
  let keys: string[] = [];
  try {
    keys = JSON.parse(existing) as string[];
  } catch {
    keys = [];
  }
  if (!keys.length) return null;
  const qv = await openaiEmbed(env, query);
  if (!qv) return null;
  let bestKey: string | null = null;
  let bestScore = -Infinity;
  for (const k of keys) {
    const metaRaw = await env.KV_CONFIG!.get(`meta:${k}`);
    if (!metaRaw) continue;
    let meta: Meta | null = null;
    try { meta = JSON.parse(metaRaw) as Meta; } catch { meta = null; }
    if (!meta || !Array.isArray(meta.embedding) || !meta.embedding.length) continue;
    const s = cosineSimilarity(qv, meta.embedding);
    if (s > bestScore) { bestScore = s; bestKey = meta.key; }
  }
  if (!bestKey) return null;
  if (env.ASSETS_PUBLIC_BASE_URL) return `${env.ASSETS_PUBLIC_BASE_URL.replace(/\/$/, "")}/${bestKey}`;
  return `/assets/${bestKey}`;
}

function cosineSimilarity(a: number[], b: number[]) {
  const n = Math.min(a.length, b.length);
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < n; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom ? dot / denom : -Infinity;
}