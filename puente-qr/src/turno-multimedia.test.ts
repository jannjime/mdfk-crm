import { test } from "node:test";
import assert from "node:assert/strict";
import { atenderTurno } from "./cerebro/turno.ts";

/**
 * 092 — Un turno completo contra un CRM simulado: llega una nota de voz, el
 * agente la transcribe (modelo multimodal), piensa con la transcripción (el
 * modelo del negocio) y contesta.
 */
test("092: el agente contesta lo que el cliente dijo en una nota de voz", async () => {
  process.env.CRM_URL = "http://crm.test";
  process.env.BOT_API_KEY = "k";
  const llamadasLlm: { model: string; messages: { role: string; content: unknown }[] }[] = [];
  const enviados: string[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const u = String(url);
    const json = (b: unknown) => new Response(JSON.stringify(b), { headers: { "content-type": "application/json" } });
    if (u.endsWith("/api/bot/profile")) {
      return json({
        profile: { name: "Bravito", tone: null, instructions: "Vende hamburguesas.", escalationRules: null, greeting: null, role: "calificador", tools: ["escalar"] },
        kb: "Bravaza S/ 26",
        llm: { path: "/api/bot/llm", model: "openai/gpt-4o-mini", provider: "openrouter" },
      });
    }
    if (u.includes("/api/bot/context")) {
      return json({ contact: { id: "c1", name: "Lucía", phone: "51900000101" }, conversation: { id: "cv1", aiEnabled: true, handoffAt: null, windowOpen: true }, lead: null, adOrigen: null });
    }
    if (u.endsWith("/api/bot/typing")) return json({ ok: true });
    if (u.includes("/api/bot/media/ma_voz")) {
      return new Response(Buffer.alloc(2048, 7), { headers: { "content-type": "audio/ogg; codecs=opus" } });
    }
    if (u.endsWith("/api/bot/llm/chat/completions")) {
      const cuerpo = JSON.parse(String(init?.body));
      llamadasLlm.push(cuerpo);
      const esAudio = JSON.stringify(cuerpo.messages).includes("input_audio");
      return json({ choices: [{ message: { content: esAudio ? "Quiero una Bravaza en combo para recoger" : "¡Listo Lucía! Bravaza en combo para recoger 🍔" } }] });
    }
    if (u.endsWith("/api/bot/messages")) {
      enviados.push(JSON.parse(String(init?.body)).text);
      return json({ messageId: "m-out" });
    }
    return new Response("{}", { status: 404 });
  }) as typeof fetch;
  try {
    await atenderTurno({
      dispatchId: "d1",
      conversation: { id: "cv1", channel: "whatsapp", aiEnabled: true },
      messages: [{ id: "m1", type: "audio", text: null, mediaId: "ma_voz", mimeType: "audio/ogg; codecs=opus" }],
    });
  } finally {
    globalThis.fetch = original;
  }
  assert.equal(llamadasLlm.length, 2, "una para transcribir y otra para contestar");
  assert.match(llamadasLlm[0]!.model, /^google\/gemini/, "un Gemini del catálogo (o el respaldo)");
  assert.equal(llamadasLlm[1]!.model, "openai/gpt-4o-mini", "conversa con el modelo del negocio");
  const conversacion = JSON.stringify(llamadasLlm[1]!.messages);
  assert.match(conversacion, /Nota de voz del cliente, transcrita.*Bravaza en combo para recoger/);
  assert.doesNotMatch(conversacion, /No puedes escucharla/);
  assert.deepEqual(enviados, ["¡Listo Lucía! Bravaza en combo para recoger 🍔"]);
});
