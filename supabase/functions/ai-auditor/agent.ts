// محادثة Gemini مع أدوات (function calling): النموذج بيطلب أداة قراءة، منشغّلها (tools.ts) ومنرجّعله النتيجة،
// لحد ما يكتب الجواب. أقصى 5 جولات، وآخر جولة بدون أدوات حتى يجاوب أكيد. ضمن وقت أقل من حد Supabase.
import { logUsage } from "../_shared/gemini.ts";

type Exec = (name: string, args: any) => Promise<any>;
export type AgentResult = { ok: true; text: string; tools: string[] } | { ok: false; status: number; message: string; timedOut: boolean };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function runAgent(apiKey: string, system: string, user: string, decls: unknown[], exec: Exec, opts: { tag: string; totalMs?: number; rounds?: number }): Promise<AgentResult> {
  const primary = Deno.env.get("GEMINI_MODEL") || "gemini-flash-latest";
  const models = [...new Set([primary, "gemini-flash-lite-latest"])];
  const deadline = Date.now() + (opts.totalMs ?? 100_000);
  const rounds = opts.rounds ?? 5;
  let mi = 0, lastStatus = 0, lastMsg = "", timedOut = false;
  const contents: any[] = [{ role: "user", parts: [{ text: user }] }];
  const used: string[] = [];

  for (let round = 0; round < rounds; round++) {
    const last = round === rounds - 1;
    let cand: any = null;
    for (let attempt = 0; attempt < 3 && !cand; attempt++) {
      const remaining = deadline - Date.now();
      if (remaining < 4_000) return { ok: false, status: 504, message: "timeout", timedOut: true };
      const model = models[mi];
      const started = Date.now();
      let r: Response, out: any;
      try {
        r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents,
            tools: [{ functionDeclarations: decls }],
            toolConfig: { functionCallingConfig: { mode: last ? "NONE" : "AUTO" } },
            generationConfig: { temperature: 0.2, thinkingConfig: { thinkingBudget: 1024 } },
          }),
          signal: AbortSignal.timeout(Math.min(45_000, remaining)),
        });
        out = await r.json().catch(() => ({}));
      } catch (e) {
        const to = (e as Error)?.name === "TimeoutError" || (e as Error)?.name === "AbortError";
        lastStatus = 504; lastMsg = to ? "timeout" : String((e as Error)?.message || e); timedOut = timedOut || to;
        await logUsage({ tag: opts.tag, model, status: 504, ms: Date.now() - started });
        // بأول جولة بس منقدر نغيّر الموديل (بعدها المحادثة فيها توقيعات تفكير خاصة بالموديل)
        if (round === 0 && mi < models.length - 1) { mi++; continue; }
        return { ok: false, status: 504, message: lastMsg, timedOut: true };
      }
      await logUsage({ tag: opts.tag, model, status: r.status, usage: out?.usageMetadata, ms: Date.now() - started });
      console.log(JSON.stringify({ tag: opts.tag, model, round, attempt, status: r.status, ms: Date.now() - started, finish: out?.candidates?.[0]?.finishReason, err: r.ok ? undefined : out?.error?.message?.slice(0, 200) }));
      if (r.ok && out?.candidates?.[0]?.content) { cand = out.candidates[0]; break; }
      lastStatus = r.ok ? 422 : r.status;
      lastMsg = r.ok ? `finish: ${out?.candidates?.[0]?.finishReason || "empty"}` : (out?.error?.message || `Gemini ${r.status}`);
      if (r.ok || r.status === 429 || [500, 502, 503, 504].includes(r.status)) {
        if (round === 0 && mi < models.length - 1 && (r.status === 429 || attempt > 0)) { mi++; continue; }
        if (r.status !== 429) { await sleep(1200); continue; }
      }
      return { ok: false, status: lastStatus, message: lastMsg, timedOut: false };
    }
    if (!cand) return { ok: false, status: lastStatus || 503, message: lastMsg, timedOut };

    const parts: any[] = cand.content.parts || [];
    const calls = parts.filter((p) => p.functionCall);
    if (!calls.length) {
      const text = parts.filter((p) => !p.thought && typeof p.text === "string").map((p) => p.text).join("").trim();
      if (text) return { ok: true, text, tools: used };
      return { ok: false, status: 422, message: "empty", timedOut: false };
    }
    contents.push(cand.content);
    const responses = await Promise.all(calls.map(async (p, i) => {
      const { name, args, id } = p.functionCall;
      used.push(name);
      const result = i < 6 ? await exec(name, args || {}) : { error: "طلبات كتير بنفس الوقت، اطلبها بالجولة الجاية" };
      let s = JSON.stringify(result);
      if (s.length > 24_000) s = s.slice(0, 24_000) + "…(مقطوع)";
      return { functionResponse: { ...(id ? { id } : {}), name, response: { result: s } } };
    }));
    contents.push({ role: "user", parts: responses });
  }
  return { ok: false, status: 422, message: "no answer", timedOut: false };
}
