const BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
export const CHAT_MODEL = () => process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
export const EMBED_MODEL = () => process.env.GEMINI_EMBED_MODEL || 'gemini-embedding-001';

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function call(model, method, body) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new ApiError(500, 'GEMINI_API_KEY is not set on the server.');

  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${BASE}/${model}:${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    });
    if (res.ok) return res.json();

    // Retry once when the service is briefly busy.
    if (res.status === 503 && attempt === 0) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      continue;
    }
    console.error(`Gemini ${method} failed (${res.status}):`, await res.text());
    throw new ApiError(res.status, `Gemini request failed with status ${res.status}.`);
  }
}

export async function embed(texts, taskType) {
  const model = EMBED_MODEL();
  const vectors = [];
  for (let i = 0; i < texts.length; i += 100) {
    const data = await call(model, 'batchEmbedContents', {
      requests: texts.slice(i, i + 100).map((text) => ({
        model: `models/${model}`,
        content: { parts: [{ text }] },
        taskType,
        outputDimensionality: 768,
      })),
    });
    vectors.push(...data.embeddings.map((e) => e.values));
  }
  return vectors;
}

export async function generate(system, user, schema) {
  const data = await call(CHAT_MODEL(), 'generateContent', {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ text: user }] }],
    generationConfig: { responseMimeType: 'application/json', responseSchema: schema },
  });
  const parts = data.candidates?.[0]?.content?.parts ?? [];
  const text = parts.filter((p) => !p.thought).map((p) => p.text ?? '').join('');
  try {
    return JSON.parse(text);
  } catch {
    throw new ApiError(502, 'The model returned an unreadable answer.');
  }
}
