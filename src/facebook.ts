type Env = {
  FB_PAGE_ACCESS_TOKEN: string;
};

export async function sendText(env: Env, recipientId: string, text: string) {
  const url = `https://graph.facebook.com/v17.0/me/messages?access_token=${encodeURIComponent(env.FB_PAGE_ACCESS_TOKEN)}`;
  const body = { recipient: { id: recipientId }, message: { text } };
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return res.ok;
}

export async function sendImageUrl(env: Env, recipientId: string, imageUrl: string) {
  const url = `https://graph.facebook.com/v17.0/me/messages?access_token=${encodeURIComponent(env.FB_PAGE_ACCESS_TOKEN)}`;
  const body = { recipient: { id: recipientId }, message: { attachment: { type: "image", payload: { url: imageUrl } } } };
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return res.ok;
}

export async function sendSenderAction(env: Env, recipientId: string, action: "typing_on" | "typing_off" | "mark_seen") {
  const url = `https://graph.facebook.com/v17.0/me/messages?access_token=${encodeURIComponent(env.FB_PAGE_ACCESS_TOKEN)}`;
  const body = { recipient: { id: recipientId }, sender_action: action };
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return res.ok;
}