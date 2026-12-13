import { GEMINI_API_KEYS, GEMINI_MODEL } from './aiConfig.js';

// 実AI呼び出し: x-goog-api-key ヘッダー送信、キー3本ローテーション、
// タイムアウト付き。失敗時は例外を投げる（テンプレートで誤魔化さない）。
const MODELS = [GEMINI_MODEL, 'gemini-3.5-flash-lite'].filter(Boolean);
let keyIndex = 0;

async function callOnce(key, model, body, timeoutMs) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      },
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim();
    if (!text) throw new Error('empty response');
    return text;
  } finally {
    clearTimeout(timer);
  }
}

// system: 前提プロンプト / history: [{role:'user'|'model', text}] / userText
export async function generateReply(system, history, userText) {
  const contents = [
    ...history.map((h) => ({ role: h.role, parts: [{ text: h.text }] })),
    { role: 'user', parts: [{ text: userText }] },
  ];
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents,
    generationConfig: { temperature: 0.9, maxOutputTokens: 300, thinkingConfig: { thinkingLevel: 'minimal' } },
  };
  let lastErr = null;
  // 全キー × 全モデルを順に試す。成功したキーを次回の先頭にする。
  for (let k = 0; k < GEMINI_API_KEYS.length; k++) {
    const idx = (keyIndex + k) % GEMINI_API_KEYS.length;
    for (const model of MODELS) {
      try {
        const text = await callOnce(GEMINI_API_KEYS[idx], model, body, 20000);
        keyIndex = idx;
        return text;
      } catch (e) {
        lastErr = e;
      }
    }
  }
  throw lastErr || new Error('AI接続に失敗しました');
}
