type Env = {
  OPENAI_API_KEY: string;
  OPENAI_MODEL: string;
  EMBEDDING_MODEL?: string;
};

export async function openaiChat(env: Env, messages: unknown[]) {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.OPENAI_API_KEY}`,
      "content-type": "application/json"
    },
    body: JSON.stringify({ model: env.OPENAI_MODEL, messages })
  });
  if (!res.ok) return null;
  const j: any = await res.json();
  const c = j.choices?.[0]?.message?.content;
  if (typeof c !== "string") return null;
  return c as string;
}

export async function openaiVision(env: Env, prompt: string, imageUrl: string) {
  const messages = [
    {
      role: "user",
      content: [
        { type: "text", text: prompt },
        { type: "image_url", image_url: { url: imageUrl } }
      ]
    }
  ];
  return openaiChat(env, messages as unknown[]);
}

export async function openaiEmbed(env: Env, input: string): Promise<number[] | null> {
  const model = env.EMBEDDING_MODEL || "text-embedding-3-small";
  const res = await fetch("https://api.openai.com/v1/embeddings", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.OPENAI_API_KEY}`,
      "content-type": "application/json"
    },
    body: JSON.stringify({ model, input })
  });
  if (!res.ok) return null;
  const j: any = await res.json();
  const v = j.data?.[0]?.embedding;
  if (!Array.isArray(v)) return null;
  return v as number[];
}