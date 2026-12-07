// صوت بشري للرفيق: Gemini TTS (نفس مفتاح GEMINI_API_KEY). بيرجّع WAV (24kHz mono) كـ base64.
// بنجرّب الأرخص والأسرع أول (flash-lite)، وإذا ما زبط الأقوى، وبالآخر النموذج القديم عن طريق generateContent.
import { logUsage } from "./gemini.ts";

export const TTS_VOICES = ["Achird", "Sadachbia", "Sulafat", "Despina"]; // اللي بتطلع بإعدادات الرفيق (بيقبل كمان id من مكتبة الأصوات)
export const TTS_STYLE_DEFAULT =
  "Natural Jordanian (Levantine/Shami) Arabic accent, warm, friendly and relaxed, like a smart young assistant in a café talking to the owner. Natural conversational pace, not robotic, not formal Fusha.";

const API = "https://generativelanguage.googleapis.com/v1beta";

// PCM 16bit → WAV (للنموذج القديم اللي بيرجّع PCM بدون رأس)
function pcmToWav(pcm: Uint8Array, rate = 24000): Uint8Array<ArrayBufferLike> {
  const out = new Uint8Array(44 + pcm.length);
  const v = new DataView(out.buffer);
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) out[o + i] = s.charCodeAt(i); };
  w(0, "RIFF"); v.setUint32(4, 36 + pcm.length, true); w(8, "WAVE"); w(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, "data"); v.setUint32(40, pcm.length, true); out.set(pcm, 44);
  return out;
}
const b64ToBytes = (b: string): Uint8Array<ArrayBufferLike> => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
function bytesToB64(u: Uint8Array): string {
  let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}

async function viaInteractions(key: string, model: string, text: string, voice: string, style: string, ms: number) {
  const r = await fetch(`${API}/interactions`, {
    method: "POST",
    headers: { "x-goog-api-key": key, "content-type": "application/json" },
    body: JSON.stringify({
      model,
      input: [{ type: "user_input", content: [{ type: "text", text, annotations: [{ type: "speech_metadata", style }] }] }],
      response_format: { type: "audio", mime_type: "audio/wav" },
      generation_config: { speech_config: [{ voice }] },
    }),
    signal: AbortSignal.timeout(ms),
  });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${model} ${r.status}: ${String(j?.error?.message || "").slice(0, 160)}`);
  const audio = (j.steps || []).filter((s: any) => s.type === "model_output").flatMap((s: any) => s.content || []).filter((c: any) => c.type === "audio").pop();
  if (!audio?.data) throw new Error(`${model}: ما رجع صوت`);
  let bytes = b64ToBytes(audio.data);
  if (!(bytes[0] === 0x52 && bytes[1] === 0x49)) bytes = pcmToWav(bytes); // مش RIFF = PCM خام
  return { wav: bytes, usage: j.usage };
}

async function viaGenerate(key: string, model: string, text: string, voice: string, style: string, ms: number) {
  const r = await fetch(`${API}/models/${model}:generateContent`, {
    method: "POST",
    headers: { "x-goog-api-key": key, "content-type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: `${style}\nSay this exactly:\n${text}` }] }],
      generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } },
    }),
    signal: AbortSignal.timeout(ms),
  });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${model} ${r.status}: ${String(j?.error?.message || "").slice(0, 160)}`);
  const d = j?.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData)?.inlineData?.data;
  if (!d) throw new Error(`${model}: ما رجع صوت`);
  const bytes = b64ToBytes(d);
  return { wav: bytes[0] === 0x52 && bytes[1] === 0x49 ? bytes : pcmToWav(bytes), usage: j.usageMetadata };
}

export async function speak(key: string, text: string, opts: { voice?: string; style?: string; tag?: string } = {}) {
  // صوت جاهز من القائمة، أو id صوت من مكتبة الأصوات (حروف وأرقام بس)
  const voice = /^[A-Za-z0-9_.\-]{2,80}$/.test(String(opts.voice || "")) ? String(opts.voice) : "Achird";
  const style = (opts.style || TTS_STYLE_DEFAULT).slice(0, 400);
  const tries: [string, typeof viaInteractions][] = [
    ["gemini-3.8-flash-lite-tts", viaInteractions],
    ["gemini-3.8-flash-tts", viaInteractions],
    ["gemini-3.1-flash-tts-preview", viaGenerate],
  ];
  const errors: string[] = [];
  for (const [model, fn] of tries) {
    const t0 = Date.now();
    try {
      const { wav, usage } = await fn(key, model, text, voice, style, 30_000);
      logUsage({ tag: opts.tag || "bot-voice", model, status: 200, usage, ms: Date.now() - t0 });
      return { ok: true as const, model, voice, audio: bytesToB64(wav) };
    } catch (e) {
      errors.push(String((e as Error).message || e));
    }
  }
  return { ok: false as const, error: errors.join(" | ").slice(0, 600) };
}
