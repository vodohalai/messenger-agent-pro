export function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" }
  });
}

export function badRequest(data: unknown) {
  return json(data, 400);
}

export function unauthorized() {
  return new Response("", { status: 401 });
}

export function notFound() {
  return new Response("", { status: 404 });
}

export function text(body: string, status = 200) {
  return new Response(body, { status, headers: { "content-type": "text/plain" } });
}

export function parseJSON<T>(body: string): T | null {
  try {
    return JSON.parse(body) as T;
  } catch {
    return null;
  }
}

export function getMimeFromKey(key: string): string {
  const ext = key.split(".").pop()?.toLowerCase();
  if (!ext) return "application/octet-stream";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "png") return "image/png";
  if (ext === "gif") return "image/gif";
  if (ext === "webp") return "image/webp";
  if (ext === "svg") return "image/svg+xml";
  return "application/octet-stream";
}

export async function hmacSHA256(key: ArrayBuffer, msg: ArrayBuffer) {
  const cryptoKey = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return crypto.subtle.sign("HMAC", cryptoKey, msg);
}

export function toHex(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let out = "";
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, "0");
  return out;
}

export function timingSafeEqual(a: string, b: string): boolean {
  const xa = new TextEncoder().encode(a);
  const xb = new TextEncoder().encode(b);
  if (xa.length !== xb.length) return false;
  let result = 0;
  for (let i = 0; i < xa.length; i++) result |= xa[i] ^ xb[i];
  return result === 0;
}