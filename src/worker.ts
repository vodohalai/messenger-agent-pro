import { json, text, badRequest, unauthorized, parseJSON } from "./utils";
import { openaiChat, openaiVision, openaiEmbed } from "./openai";
import { sendText, sendImageUrl, sendSenderAction } from "./facebook";
import { searchImage, streamAsset } from "./r2";
import { ingestImage, searchImageSemantic } from "./semantic";
import { getSummary, setSummary, getPromptSuffixKV, getHistory, appendHistory } from "./session";

type Env = {
  OPENAI_API_KEY: string;
  OPENAI_MODEL: string;
  FB_PAGE_ACCESS_TOKEN: string;
  FB_APP_SECRET: string;
  FB_VERIFY_TOKEN: string;
  R2_BUCKET: R2Bucket;
  KV_SESSIONS: KVNamespace;
  ASSETS_PUBLIC_BASE_URL?: string;
  KV_CONFIG?: KVNamespace;
  PROMPT_SUFFIX?: string;
  HISTORY_LIMIT?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_SUPPORT_CHAT_ID?: string;
  SUPPORT_SUPPRESS_MINUTES?: string;
  FB_PAGE_USERNAME?: string;
};

type FacebookWebhook = {
  object: string;
  entry: { id: string; time: number; messaging: any[] }[];
};

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/__disabled_admin__" && request.method === "GET") {
      const html = "<!doctype html><html><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>Admin</title><style>body{font-family:system-ui,Segoe UI,Arial;padding:16px}label{display:block;margin:8px 0}table{width:100%;border-collapse:collapse;margin-top:12px}th,td{border:1px solid #ddd;padding:8px}</style></head><body><h1>Admin Upload & Ingest</h1><form id=\"uploadForm\" enctype=\"multipart/form-data\"><label>Prefix <input type=\"text\" name=\"prefix\" placeholder=\"gallery\"></label><label>Files <input type=\"file\" name=\"files\" multiple></label><button type=\"submit\">Tải lên</button></form><div id=\"uploadResult\"></div><hr><div><label>Prefix <input type=\"text\" id=\"listPrefix\" placeholder=\"gallery\"></label><button id=\"btnList\">Tải danh sách</button><button id=\"btnIngest\">Ingest các ảnh hiển thị</button></div><table id=\"tbl\"><thead><tr><th>Key</th><th>Kích thước</th><th>URL</th></tr></thead><tbody></tbody></table><script>var uploadForm=document.getElementById('uploadForm');var uploadResult=document.getElementById('uploadResult');var btnList=document.getElementById('btnList');var btnIngest=document.getElementById('btnIngest');var listPrefix=document.getElementById('listPrefix');var tbody=document.querySelector('#tbl tbody');uploadForm.addEventListener('submit',function(e){e.preventDefault();var fd=new FormData(uploadForm);fetch('/admin/upload',{method:'POST',body:fd}).then(function(r){return r.json()}).then(function(j){uploadResult.textContent=JSON.stringify(j)}).catch(function(err){uploadResult.textContent='Lỗi: '+err});});btnList.addEventListener('click',function(){var p=listPrefix.value;var url='/admin/list'+(p?'?prefix='+encodeURIComponent(p):'');fetch(url).then(function(r){return r.json()}).then(function(j){tbody.innerHTML='';(j.items||[]).forEach(function(it){var tr=document.createElement('tr');tr.innerHTML='<td>'+it.key+'</td><td>'+it.size+'</td><td><a href=\"'+it.url+'\" target=\"_blank\">'+it.url+'</a></td>';tbody.appendChild(tr);});});});btnIngest.addEventListener('click',function(){var keys=[].map.call(tbody.querySelectorAll('tr'),function(tr){return tr.children[0].textContent});if(!keys.length){alert('Không có ảnh để ingest');return;}fetch('/ingest/batch',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({keys:keys})}).then(function(r){return r.json()}).then(function(j){alert('Đã ingest: '+(j.processed||0));});});</script></body></html>";
      return new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
    }
    if (url.pathname === "/admin" && request.method === "GET") {
      let html = "";
      html += "<!doctype html><html><head><meta charset=\"utf-8\">";
      html += "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">";
      html += "<title>Admin v2</title>";
      html += "<style>body{font-family:system-ui,Segoe UI,Arial;padding:16px}label{display:block;margin:8px 0}table{width:100%;border-collapse:collapse;margin-top:12px}th,td{border:1px solid #ddd;padding:8px}</style>";
      html += "</head><body><h1>Admin Upload & Ingest (v2)</h1>";
      html += "<section><h2>Ảnh vừa tải lên</h2>";
      html += "<form id=\"uploadForm\" enctype=\"multipart/form-data\"><label>Prefix <input type=\"text\" name=\"prefix\" placeholder=\"gallery\"></label><label>Files <input type=\"file\" name=\"files\" multiple></label><button type=\"submit\">Tải lên</button></form>";
      html += "<div id=\"renameInfo\" style=\"margin:8px 0;color:#555\">Tên file sẽ được chuyển sang tiếng Việt không dấu trước khi tải lên.</div>";
      html += "<table id=\"tblToUpload\"><thead><tr><th>Tên gốc</th><th>Tên chuyển</th></tr></thead><tbody></tbody></table>";
      html += "<div id=\"uploadResult\"></div><div><button id=\"btnIngestUploaded\">Ingest ảnh vừa tải lên</button></div><div id=\"ingestUploadedStatus\" style=\"margin-top:8px;color:#555\"></div>";
      html += "<table id=\"tblUploaded\"><thead><tr><th>Key</th></tr></thead><tbody></tbody></table></section>";
      html += "<hr><section><h2>Danh sách theo prefix</h2><div><label>Prefix <input type=\"text\" id=\"listPrefix\" placeholder=\"gallery\"></label><button id=\"btnList\">Tải danh sách</button><button id=\"btnIngest\">Ingest các ảnh hiển thị</button></div>";
      html += "<table id=\"tbl\"><thead><tr><th>Key</th><th>Kích thước</th><th>URL</th></tr></thead><tbody></tbody></table><div id=\"ingestListStatus\" style=\"margin-top:8px;color:#555\"></div>";
      html += "<script>(function(){var uploadForm=document.getElementById('uploadForm');var uploadResult=document.getElementById('uploadResult');var btnList=document.getElementById('btnList');var btnIngest=document.getElementById('btnIngest');var btnIngestUploaded=document.getElementById('btnIngestUploaded');var listPrefix=document.getElementById('listPrefix');var tbody=document.querySelector('#tbl tbody');var tbodyUp=document.querySelector('#tblUploaded tbody');var statusUp=document.getElementById('ingestUploadedStatus');var statusList=document.getElementById('ingestListStatus');var lastUploadedKeys=[];var inputFiles=uploadForm.querySelector('input[name=files]');var tbodyPlan=document.querySelector('#tblToUpload tbody');var plannedFiles=[];";
      html += "function vn2ascii(s){s=s.replace(/Đ/g,'D').replace(/đ/g,'d');s=s.normalize('NFD').replace(/[\u0300-\u036f]/g,'');s=s.replace(/\s+/g,'_');s=s.replace(/[^A-Za-z0-9_.-]/g,'_');s=s.replace(/_+/g,'_');return s;}";
      html += "function normName(name){var idx=name.lastIndexOf('.');var base=idx>=0?name.slice(0,idx):name;var ext=idx>=0?name.slice(idx):'';return vn2ascii(base)+ext;}";
      html += "inputFiles.addEventListener('change',function(){plannedFiles=[];tbodyPlan.innerHTML='';var fs=inputFiles.files||[];for(var i=0;i<fs.length;i++){var f=fs[i];var newName=normName(f.name);var nf=new File([f],newName,{type:f.type});plannedFiles.push(nf);var tr=document.createElement('tr');var td1=document.createElement('td');td1.textContent=f.name;var td2=document.createElement('td');td2.textContent=newName;tr.appendChild(td1);tr.appendChild(td2);tbodyPlan.appendChild(tr);} });";
      html += "uploadForm.addEventListener('submit',function(e){e.preventDefault();var fd=new FormData();var p=uploadForm.querySelector('input[name=prefix]').value||'';fd.append('prefix',p);var fs=plannedFiles.length?plannedFiles:(inputFiles.files||[]);for(var i=0;i<fs.length;i++){fd.append('files',fs[i],fs[i].name);}fetch('/admin/upload',{method:'POST',body:fd}).then(function(r){return r.json()}).then(function(j){uploadResult.textContent=JSON.stringify(j);tbodyUp.innerHTML='';lastUploadedKeys=[];(j.uploaded||[]).forEach(function(it){if(it.ok){lastUploadedKeys.push(it.key);var tr=document.createElement('tr');var td=document.createElement('td');td.textContent=it.key;tr.appendChild(td);tbodyUp.appendChild(tr);}});if(!lastUploadedKeys.length&&(j.ingested||[]).length){(j.ingested||[]).forEach(function(it){if(it.ok){lastUploadedKeys.push(it.key);var tr=document.createElement('tr');var td=document.createElement('td');td.textContent=it.key;tr.appendChild(td);tbodyUp.appendChild(tr);}});} }).catch(function(err){uploadResult.textContent='Lỗi: '+err});});";
      html += "btnIngestUploaded.addEventListener('click',function(){var keys=lastUploadedKeys.slice();if(!keys.length){alert('Không có ảnh mới');return;}var orig=btnIngestUploaded.textContent;btnIngestUploaded.disabled=true;btnIngestUploaded.textContent='Đang ingest...';statusUp.textContent='Đang xử lý '+keys.length+' ảnh, vui lòng chờ...';fetch('/ingest/batch',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({keys:keys})}).then(function(r){return r.json()}).then(function(j){var ok=0;var arr=j.results||[];for(var i=0;i<arr.length;i++){if(arr[i]&&arr[i].ok)ok++;}statusUp.textContent='Đã ingest: '+ok+'/'+keys.length+' ảnh thành công';}).catch(function(){statusUp.textContent='Lỗi khi ingest ảnh';}).finally(function(){btnIngestUploaded.disabled=false;btnIngestUploaded.textContent=orig;});});";
      html += "btnList.addEventListener('click',function(){var p=listPrefix.value;var url='/admin/list'+(p?'?prefix='+encodeURIComponent(p):'');fetch(url).then(function(r){return r.json()}).then(function(j){tbody.innerHTML='';(j.items||[]).forEach(function(it){var tr=document.createElement('tr');var td1=document.createElement('td');td1.textContent=it.key;var td2=document.createElement('td');td2.textContent=it.size;var td3=document.createElement('td');var a=document.createElement('a');a.href=it.url;a.target='_blank';a.textContent=it.url;td3.appendChild(a);tr.appendChild(td1);tr.appendChild(td2);tr.appendChild(td3);tbody.appendChild(tr);});});});";
      html += "btnIngest.addEventListener('click',function(){var keys=[].map.call(tbody.querySelectorAll('tr'),function(tr){return tr.children[0].textContent});if(!keys.length){alert('Không có ảnh để ingest');return;}var orig=btnIngest.textContent;btnIngest.disabled=true;btnIngest.textContent='Đang ingest...';statusList.textContent='Đang xử lý '+keys.length+' ảnh trong danh sách, vui lòng chờ...';fetch('/ingest/batch',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({keys:keys})}).then(function(r){return r.json()}).then(function(j){var ok=0;var arr=j.results||[];for(var i=0;i<arr.length;i++){if(arr[i]&&arr[i].ok)ok++;}statusList.textContent='Đã ingest: '+ok+'/'+keys.length+' ảnh thành công';}).catch(function(){statusList.textContent='Lỗi khi ingest danh sách';}).finally(function(){btnIngest.disabled=false;btnIngest.textContent=orig;});});";
      html += "})();</script></section></body></html>";
      return new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
    }
    if (url.pathname === "/admin/list" && request.method === "GET") {
      const prefix = url.searchParams.get("prefix") || undefined;
      const list = await env.R2_BUCKET.list({ prefix });
      const base = env.ASSETS_PUBLIC_BASE_URL ? env.ASSETS_PUBLIC_BASE_URL.replace(/\/$/, "") : undefined;
      const items = list.objects.map(o => ({ key: o.key, size: o.size, uploaded: o.uploaded?.toISOString() || "", url: base ? `${base}/${o.key}` : `/assets/${o.key}` }));
      return json({ items });
    }
    if (url.pathname === "/admin/upload" && request.method === "POST") {
      const form = await request.formData();
      const prefix = (form.get("prefix") as string) || "";
      const files = form.getAll("files");
      const results: { key: string; ok: boolean }[] = [];
      const ingested: { key: string; ok: boolean }[] = [];
      for (const f of files) {
        if (!f || typeof f !== "object" || !(f as any).stream) continue;
        const name = ((f as any).name as string) || "file";
        const safeName = name.replace(/[^\w\-\.\p{L}]/gu, "_");
        const key = `${prefix}${prefix && !prefix.endsWith("/") ? "/" : ""}${safeName}`;
        try {
          await env.R2_BUCKET.put(key, (f as any).stream(), { httpMetadata: { contentType: ((f as any).type as string) || undefined } });
          results.push({ key, ok: true });
        } catch {
          results.push({ key, ok: false });
        }
      }
      const base = env.ASSETS_PUBLIC_BASE_URL ? env.ASSETS_PUBLIC_BASE_URL.replace(/\/$/, "") : undefined;
      for (const r of results) {
        if (!r.ok) continue;
        const absUrl = base ? `${base}/${r.key}` : new URL(`/assets/${r.key}`, request.url).href;
        try {
          await ingestImage(env as any, absUrl, r.key);
          ingested.push({ key: r.key, ok: true });
        } catch {
          ingested.push({ key: r.key, ok: false });
        }
      }
      return json({ ok: true, uploaded: results, ingested });
    }
    if (url.pathname === "/webhook/facebook" && request.method === "GET") {
      const mode = url.searchParams.get("hub.mode");
      const token = url.searchParams.get("hub.verify_token");
      const challenge = url.searchParams.get("hub.challenge");
      if (mode === "subscribe" && token === env.FB_VERIFY_TOKEN && challenge) return text(challenge);
      return unauthorized();
    }
    if (url.pathname === "/webhook/facebook" && request.method === "POST") {
      const raw = await request.arrayBuffer();
      if (!verifySignature(request, env, raw)) return unauthorized();
      const body = new TextDecoder().decode(raw);
      const data = parseJSON<FacebookWebhook>(body);
      if (!data || data.object !== "page" || !Array.isArray(data.entry)) return badRequest({ error: "invalid" });
      for (const ent of data.entry) {
        for (const msg of ent.messaging) {
          ctx.waitUntil(handleMessaging(env, msg));
        }
      }
      return json({ ok: true });
    }
    if (url.pathname.startsWith("/assets/") && request.method === "GET") {
      const key = decodeURIComponent(url.pathname.replace("/assets/", ""));
      return streamAsset(env, key);
    }
    if (url.pathname === "/ingest" && request.method === "POST") {
      const bodyText = await request.text();
      const b = parseJSON<{ key?: string; url?: string }>(bodyText) || {};
      const key = b.key;
      let absUrl = b.url;
      if (!absUrl && key) {
        absUrl = env.ASSETS_PUBLIC_BASE_URL ? `${env.ASSETS_PUBLIC_BASE_URL.replace(/\/$/, "")}/${key}` : new URL(`/assets/${key}`, request.url).href;
      }
      if (!key || !absUrl) return badRequest({ error: "missing key or url" });
      const meta = await ingestImage(env, absUrl, key);
      return json({ ok: true, key: meta.key });
    }
    if (url.pathname === "/ingest/batch" && request.method === "POST") {
      const bodyText = await request.text();
      const b = parseJSON<{ keys?: string[]; urls?: string[] }>(bodyText) || {};
      const keys = Array.isArray(b.keys) ? b.keys : [];
      const urls = Array.isArray(b.urls) ? b.urls : [];
      const entries: { key: string; url: string }[] = [];
      for (const k of keys) entries.push({ key: k, url: env.ASSETS_PUBLIC_BASE_URL ? `${env.ASSETS_PUBLIC_BASE_URL.replace(/\/$/, "")}/${k}` : new URL(`/assets/${k}`, request.url).href });
      for (const u of urls) {
        const keyGuess = u.split("/").slice(-1)[0] || `image-${entries.length}`;
        entries.push({ key: keyGuess, url: u });
      }
      if (!entries.length) return badRequest({ error: "empty batch" });
      const results: { key: string; ok: boolean }[] = [];
      for (const e of entries) {
        try {
          const meta = await ingestImage(env, e.url, e.key);
          results.push({ key: meta.key, ok: true });
        } catch {
          results.push({ key: e.key, ok: false });
        }
      }
      return json({ ok: true, processed: results.length, results });
    }
    if (url.pathname === "/admin/support-logs" && request.method === "GET") {
      if (!env.KV_CONFIG) return json({ items: [] });
      const lim = parseInt(url.searchParams.get("limit") || "50", 10) || 50;
      const list = await env.KV_CONFIG.list({ prefix: "support:log:" });
      const keys = list.keys.sort((a, b) => (a.name > b.name ? -1 : 1)).slice(0, lim);
      const items: any[] = [];
      for (const k of keys) {
        const v = await env.KV_CONFIG.get(k.name);
        let parsed: any = null;
        try { parsed = v ? JSON.parse(v) : null; } catch { parsed = v; }
        items.push({ key: k.name, value: parsed });
      }
      return json({ items });
    }
    if (url.pathname === "/admin/test-telegram" && request.method === "POST") {
      const text = (await request.text()) || "Ping từ admin";
      const ok = await sendTelegram(env, text);
      return json({ ok });
    }
    if (url.pathname === "/admin/telegram/getUpdates" && request.method === "GET") {
      const data = await telegramGetUpdates(env);
      return json(data || { ok: false });
    }
    if (url.pathname === "/admin/telegram/getChat" && request.method === "GET") {
      const id = url.searchParams.get("id") || env.TELEGRAM_SUPPORT_CHAT_ID || "";
      const data = await telegramGetChat(env, id);
      return json(data || { ok: false });
    }
    return new Response("", { status: 404 });
  }
};

function getSignature(request: Request) {
  const h = request.headers.get("X-Hub-Signature-256") || request.headers.get("x-hub-signature-256");
  if (!h) return null;
  const m = /^sha256=(.+)$/.exec(h);
  return m ? m[1] : null;
}

function hex(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += bytes[i].toString(16).padStart(2, "0");
  return s;
}

function timingEqual(a: string, b: string) {
  const aa = new TextEncoder().encode(a);
  const bb = new TextEncoder().encode(b);
  if (aa.length !== bb.length) return false;
  let r = 0;
  for (let i = 0; i < aa.length; i++) r |= aa[i] ^ bb[i];
  return r === 0;
}

function verifySignature(request: Request, env: Env, raw: ArrayBuffer) {
  const sig = getSignature(request);
  if (!sig) return false;
  const key = new TextEncoder().encode(env.FB_APP_SECRET);
  return crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]).then(k => crypto.subtle.sign("HMAC", k, raw)).then(mac => timingEqual(hex(mac), sig)).catch(() => false);
}

async function handleMessaging(env: Env, msg: any) {
  const senderId = msg.sender?.id;
  const pageId = msg.recipient?.id;
  const textMsg = msg.message?.text as string | undefined;
  const attachments = msg.message?.attachments as any[] | undefined;
  if (!senderId) return;
  const suppressUntilRaw = env.KV_CONFIG ? await env.KV_CONFIG.get(`support:suppress_until:${senderId}`) : null;
  if (suppressUntilRaw) {
    const suppressUntil = parseInt(suppressUntilRaw, 10);
    if (Number.isFinite(suppressUntil) && Date.now() < suppressUntil) return;
  }
  if (textMsg) {
    const aiSupport = await aiDecideSupportIntent(env, textMsg);
    if (aiSupport) {
      console.log("[support] intent detected", { senderId, pageId, text: textMsg });
      await logSupport(env, senderId, { stage: "intent", pageId, text: textMsg });
      const lastRaw = env.KV_CONFIG ? await env.KV_CONFIG.get(`support:last_notified:${senderId}`) : null;
      let shouldNotify = true;
      if (lastRaw) {
        const last = parseInt(lastRaw, 10);
        const mins = parseInt(env.SUPPORT_SUPPRESS_MINUTES || "1440", 10) || 1440;
        if (Number.isFinite(last) && Date.now() - last < mins * 60 * 1000) shouldNotify = false;
      }
      if (shouldNotify && env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_SUPPORT_CHAT_ID) {
        const link = env.FB_PAGE_USERNAME ? `https://m.me/${env.FB_PAGE_USERNAME}` : (pageId ? `https://www.facebook.com/messages/t/${pageId}` : `https://m.me/`);
        const when = new Date().toISOString();
        const content = `Yêu cầu hỗ trợ trực tiếp\nPSID: ${senderId}\nLink: ${link}\nThời gian: ${when}\nNội dung: ${textMsg}\nGợi ý: Chủ động nhắn trước, xác nhận nhu cầu, hẹn thời gian hỗ trợ.`;
        console.log("[support] sending telegram", { chat: env.TELEGRAM_SUPPORT_CHAT_ID, len: content.length });
        const sent = await sendTelegram(env, content);
        await logSupport(env, senderId, { stage: "telegram", ok: sent, text: content });
        console.log("[support] telegram result", { ok: sent });
        if (env.KV_CONFIG) {
          await env.KV_CONFIG.put(`support:last_notified:${senderId}`, String(Date.now()));
          const until = Date.now() + (parseInt(env.SUPPORT_SUPPRESS_MINUTES || "1440", 10) || 1440) * 60 * 1000;
          await env.KV_CONFIG.put(`support:suppress_until:${senderId}`, String(until));
        }
      }
      return;
    }
  }
  const summary = await getSummary(env, senderId);
  if (textMsg) {
    const needSupport = await isHumanSupportIntentEmbedding(env, textMsg);
    if (needSupport) {
      const lastRaw = env.KV_CONFIG ? await env.KV_CONFIG.get(`support:last_notified:${senderId}`) : null;
      let shouldNotify = true;
      if (lastRaw) {
        const last = parseInt(lastRaw, 10);
        const mins = parseInt(env.SUPPORT_SUPPRESS_MINUTES || "1440", 10) || 1440;
        if (Number.isFinite(last) && Date.now() - last < mins * 60 * 1000) shouldNotify = false;
      }
      if (shouldNotify && env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_SUPPORT_CHAT_ID) {
        const link = env.FB_PAGE_USERNAME ? `https://m.me/${env.FB_PAGE_USERNAME}` : (pageId ? `https://www.facebook.com/messages/t/${pageId}` : `https://m.me/`);
        const when = new Date().toISOString();
        const content = `Yêu cầu hỗ trợ trực tiếp\nPSID: ${senderId}\nLink: ${link}\nThời gian: ${when}\nNội dung: ${textMsg}\nGợi ý: Chủ động nhắn trước, xác nhận nhu cầu, hẹn thời gian hỗ trợ.`;
        await sendTelegram(env, content);
        if (env.KV_CONFIG) {
          await env.KV_CONFIG.put(`support:last_notified:${senderId}`, String(Date.now()));
          const until = Date.now() + (parseInt(env.SUPPORT_SUPPRESS_MINUTES || "1440", 10) || 1440) * 60 * 1000;
          await env.KV_CONFIG.put(`support:suppress_until:${senderId}`, String(until));
        }
      }
      return;
    }
  }
  if (attachments && attachments.length) {
    const img = attachments.find(a => a.type === "image");
    const url = img?.payload?.url as string | undefined;
    if (url) {
      await sendSenderAction(env, senderId, "typing_on");
      const prompt = textMsg || "Mô tả chi tiết nội dung ảnh";
      const res = await openaiVision(env, prompt, url);
      const reply = res || "Không phân tích được ảnh";
      await sendText(env, senderId, reply);
      const limit = parseInt(env.HISTORY_LIMIT || "10", 10) || 10;
      await appendHistory(env, senderId, [{ role: "user", content: textMsg || "(ảnh)" }, { role: "assistant", content: reply }], limit);
      await sendSenderAction(env, senderId, "typing_off");
      await setSummary(env, senderId, reply.slice(0, 500));
      return;
    }
  }
  if (textMsg) {
    const intent = extractIntent(textMsg);
    if (intent.kind === "image_search") {
      await sendSenderAction(env, senderId, "typing_on");
      const foundSemantic = await searchImageSemantic(env as any, intent.query);
      const found = foundSemantic || (await searchImage(env, intent.query));
      if (found) {
        await sendImageUrl(env, senderId, found);
        const limit = parseInt(env.HISTORY_LIMIT || "10", 10) || 10;
        await appendHistory(env, senderId, [{ role: "user", content: textMsg }, { role: "assistant", content: `Đã gửi ảnh: ${intent.query}` }], limit);
        await sendSenderAction(env, senderId, "typing_off");
        await setSummary(env, senderId, `Đã gửi ảnh: ${intent.query}`);
        return;
      }
      await sendText(env, senderId, "Không tìm thấy ảnh phù hợp trong kho R2");
      await sendSenderAction(env, senderId, "typing_off");
      return;
    }
    await sendSenderAction(env, senderId, "typing_on");
    const suffixKV = await getPromptSuffixKV(env.KV_CONFIG, senderId);
    const promptSuffix = suffixKV || env.PROMPT_SUFFIX || "Trả lời ngắn gọn bằng tiếng Việt.";
    const limit = parseInt(env.HISTORY_LIMIT || "10", 10) || 10;
    const history = await getHistory(env, senderId, limit);
    const messages: any[] = [];
    messages.push({ role: "system", content: promptSuffix });
    if (summary) messages.push({ role: "system", content: `Ngữ cảnh: ${summary}` });
    for (const m of history) messages.push(m);
    messages.push({ role: "user", content: textMsg });
    const resp = await openaiChat(env, messages);
    const reply = resp || "Xin lỗi, hiện không thể trả lời";
    await sendText(env, senderId, reply);
    await appendHistory(env, senderId, [{ role: "user", content: textMsg }, { role: "assistant", content: reply }], limit);
    await sendSenderAction(env, senderId, "typing_off");
    await setSummary(env, senderId, reply.slice(0, 500));
    return;
  }
  await sendText(env, senderId, "Bạn hãy gửi câu hỏi hoặc ảnh");
}

function extractIntent(text: string): { kind: "image_search" | "chat"; query: string } {
  const t = text.toLowerCase();
  if (/[\s]?(gửi|cho|cần|tìm)[\s]+(ảnh|hình)/.test(t) || t.includes("ảnh") || t.includes("hình")) {
    return { kind: "image_search", query: text };
  }
  return { kind: "chat", query: text };
}

async function isHumanSupportIntentEmbedding(env: Env, text: string) {
  const phrases = [
    "có phải là ai không",
    "robot à",
    "muốn nói chuyện với người thật",
    "muốn gặp nhân viên hỗ trợ",
    "tư vấn trực tiếp",
    "is this ai",
    "are you ai",
    "talk to a human",
    "human support",
    "human operator please"
  ];
  const t = text.toLowerCase();
  const tAscii = stripAccents(t);
  const ruleHit = (
    /\bai\b/.test(tAscii) && (tAscii.includes("co phai") || tAscii.includes("phai") || tAscii.includes("khong") || tAscii.includes("ai khong") || tAscii.includes("co phai ai"))
  ) || /\brobot\b/.test(tAscii) || tAscii.includes("nguoi that") || tAscii.includes("nhan vien ho tro") || tAscii.includes("ho tro truc tiep") || tAscii.includes("tu van truc tiep") || /talk\s*to\s*a\s*human/.test(tAscii);
  if (ruleHit) return true;
  const keyEmb = "support:embeddings_v1";
  let bank: number[][] | null = null;
  if (env.KV_CONFIG) {
    const raw = await env.KV_CONFIG.get(keyEmb);
    if (raw) {
      try { bank = JSON.parse(raw) as number[][]; } catch { bank = null; }
    }
  }
  if (!bank) {
    const arr: number[][] = [];
    for (const p of phrases) {
      const v = await openaiEmbed(env, p);
      if (v && v.length) arr.push(v);
    }
    bank = arr;
    if (env.KV_CONFIG) await env.KV_CONFIG.put(keyEmb, JSON.stringify(bank));
  }
  const q = await openaiEmbed(env, text);
  if (!q || !q.length || !bank || !bank.length) return false;
  let best = -Infinity;
  for (const v of bank) {
    const s = cosine(q, v);
    if (s > best) best = s;
  }
  return best >= 0.72;
}

function cosine(a: number[], b: number[]) {
  const n = Math.min(a.length, b.length);
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < n; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  const d = Math.sqrt(na) * Math.sqrt(nb);
  return d ? dot / d : -Infinity;
}

async function sendTelegram(env: Env, text: string) {
  const token = env.TELEGRAM_BOT_TOKEN;
  const chat = env.TELEGRAM_SUPPORT_CHAT_ID;
  if (!token || !chat) return false;
  const url = `https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`;
  const chat_id: any = /^-?\d+$/.test(chat) ? Number(chat) : chat;
  const body1 = { chat_id, text } as any;
  console.log("[support] telegram request", { url, chat: chat_id });
  let res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body1) });
  let ok = res.ok;
  let info = await res.text().catch(() => "");
  await logSupport(env, "system", { stage: "telegram_res", ok, info });
  console.log("[support] telegram response", { ok, info: info.slice(0, 200) });
  if (!ok && /chat not found/i.test(info) && typeof chat_id === "number") {
    const s = String(chat_id);
    if (s.startsWith("-") && !s.startsWith("-100")) {
      const alt = Number("-100" + String(Math.abs(chat_id)));
      const body2 = { chat_id: alt, text } as any;
      console.log("[support] telegram retry with -100 prefix", { alt });
      res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body2) });
      ok = res.ok;
      info = await res.text().catch(() => "");
      await logSupport(env, "system", { stage: "telegram_res_retry", ok, info });
      console.log("[support] telegram retry response", { ok, info: info.slice(0, 200) });
    }
  }
  return ok;
}

function stripAccents(s: string) {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

async function logSupport(env: Env, id: string, data: unknown) {
  if (!env.KV_CONFIG) return;
  const key = `support:log:${Date.now()}:${id}:${Math.random().toString(36).slice(2)}`;
  try { await env.KV_CONFIG.put(key, JSON.stringify(data)); } catch {}
}

async function telegramGetUpdates(env: Env) {
  const token = env.TELEGRAM_BOT_TOKEN;
  if (!token) return null;
  const url = `https://api.telegram.org/bot${encodeURIComponent(token)}/getUpdates`;
  const res = await fetch(url);
  if (!res.ok) return { ok: false, status: res.status };
  const j: any = await res.json().catch(() => null);
  return j;
}

async function telegramGetChat(env: Env, chatId: string) {
  const token = env.TELEGRAM_BOT_TOKEN;
  if (!token || !chatId) return null;
  const url = `https://api.telegram.org/bot${encodeURIComponent(token)}/getChat`;
  const body = { chat_id: chatId.startsWith("-") ? Number(chatId) : chatId } as any;
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) return { ok: false, status: res.status };
  const j: any = await res.json().catch(() => null);
  return j;
}

function renderAdmin() {
  return "<!doctype html><html><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>Admin</title></head><body><h1>Admin Upload & Ingest</h1><form method=\"post\" enctype=\"multipart/form-data\" action=\"/admin/upload\"><label>Prefix <input type=\"text\" name=\"prefix\" placeholder=\"gallery\"></label><label>Files <input type=\"file\" name=\"files\" multiple></label><button type=\"submit\">Tải lên</button></form><hr><form id=\"listForm\"><label>Prefix <input type=\"text\" name=\"prefix\" id=\"listPrefix\" placeholder=\"gallery\"></label><button type=\"button\" id=\"btnList\">Tải danh sách</button><button type=\"button\" id=\"btnIngest\">Ingest các ảnh hiển thị</button></form><table id=\"tbl\"><thead><tr><th>Key</th><th>Kích thước</th><th>URL</th></tr></thead><tbody></tbody></table><script>var btnList=document.getElementById('btnList');var btnIngest=document.getElementById('btnIngest');var listPrefix=document.getElementById('listPrefix');var tbody=document.querySelector('#tbl tbody');btnList.addEventListener('click',function(){var p=listPrefix.value;var url='/admin/list'+(p?'?prefix='+encodeURIComponent(p):'');fetch(url).then(function(r){return r.json()}).then(function(j){tbody.innerHTML='';(j.items||[]).forEach(function(it){var tr=document.createElement('tr');tr.innerHTML='<td>'+it.key+'</td><td>'+it.size+'</td><td><a href=\"'+it.url+'\" target=\"_blank\">'+it.url+'</a></td>';tbody.appendChild(tr);});});});btnIngest.addEventListener('click',function(){var keys=[].map.call(tbody.querySelectorAll('tr'),function(tr){return tr.children[0].textContent});if(!keys.length){alert('Không có ảnh để ingest');return;}fetch('/ingest/batch',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({keys:keys})}).then(function(r){return r.json()}).then(function(j){alert('Đã ingest: '+(j.processed||0));});});</script></body></html>";}
async function aiDecideSupportIntent(env: Env, text: string) {
  const sys = "Bạn là bộ phân loại ý định. Chỉ trả về một từ: 'human_support' nếu người dùng muốn nói chuyện với người thật/nhân viên hỗ trợ hoặc đang hỏi liệu bot có phải là AI, robot; nếu không thì trả về 'none'. Viết thường, không giải thích.";
  const messages = [
    { role: "system", content: sys },
    { role: "user", content: text }
  ];
  const out = await openaiChat(env, messages as unknown[]);
  if (!out) return false;
  const s = out.trim().toLowerCase();
  return s.includes("human_support");
}