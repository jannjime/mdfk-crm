import { test } from "node:test";
import assert from "node:assert/strict";
import { atenderTurno, recuerdosDelCrm } from "./cerebro/turno.ts";
import { olvidarPerfil } from "./cerebro/crm-bot.ts";
import { olvidar } from "./cerebro/memoria.ts";

test("098: los mensajes del CRM se vuelven memoria (sin la ráfaga actual)", () => {
  const r = recuerdosDelCrm(
    [
      { id: "a", from: "customer", type: "text", text: "Quiero 2 Bravazas", at: "2026-12-01T10:00:00Z" },
      { id: "b", from: "agent", type: "text", text: "Te resumo: 2 Bravazas a S/ 26.00 c/u. ¿Confirmas?", at: "2026-12-01T10:00:05Z" },
      { id: "c", from: "team", type: "text", text: "Hola, soy Martín", at: "2026-12-01T10:01:00Z" },
      { id: "d", from: "customer", type: "audio", text: null, at: "2026-12-01T10:02:00Z" },
      { id: "e", from: "customer", type: "text", text: "Sí, confirmo", at: "2026-12-01T10:03:00Z" },
    ],
    new Set(["e"])
  );
  assert.deepEqual(r.map((x) => x.rol), ["cliente", "agente", "equipo", "cliente"]);
  assert.match(r[3]!.texto, /nota de voz/);
  assert.ok(!r.some((x) => x.id === "e"), "la ráfaga actual entra aparte");
});

test("098: una conversación sin memoria se reconstruye con el historial del CRM", async () => {
  process.env.CRM_URL = "http://crm.test";
  olvidarPerfil();
  olvidar("cv_sin_memoria");
  let conversacion = "";
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const u = String(url);
    const json = (b: unknown) => new Response(JSON.stringify(b), { headers: { "content-type": "application/json" } });
    if (u.endsWith("/api/bot/profile")) {
      return json({ profile: { name: "Bravito", tone: null, instructions: null, escalationRules: null, greeting: null, role: "calificador", tools: [] }, kb: "", llm: { path: "/api/bot/llm", model: "m" } });
    }
    if (u.includes("/api/bot/context")) {
      return json({
        contact: { id: "c", name: "Lucía", phone: null },
        conversation: { id: "cv_sin_memoria", aiEnabled: true, handoffAt: null, windowOpen: true },
        lead: null,
        adOrigen: null,
        recentMessages: [
          { id: "m1", from: "customer", type: "text", text: "Quiero 2 Bravazas para delivery a Surco", at: "2026-12-01T10:00:00Z" },
          { id: "m2", from: "agent", type: "text", text: "Te resumo tu pedido. ¿Lo confirmas?", at: "2026-12-01T10:00:05Z" },
          { id: "m3", from: "customer", type: "text", text: "Sí, confirmo", at: "2026-12-01T10:01:00Z" },
        ],
      });
    }
    if (u.endsWith("/api/bot/llm/chat/completions")) {
      conversacion = JSON.stringify(JSON.parse(String(init?.body)).messages);
      return json({ choices: [{ message: { content: "¡Perfecto!" } }] });
    }
    return json({ ok: true, messageId: "x" });
  }) as typeof fetch;
  try {
    await atenderTurno({
      dispatchId: "d",
      conversation: { id: "cv_sin_memoria", channel: "whatsapp", aiEnabled: true },
      messages: [{ id: "m3", type: "text", text: "Sí, confirmo" }],
    });
  } finally {
    globalThis.fetch = original;
    olvidar("cv_sin_memoria");
  }
  assert.match(conversacion, /Quiero 2 Bravazas para delivery a Surco/);
  assert.match(conversacion, /Te resumo tu pedido/);
  // «Sí, confirmo» una sola vez: la ráfaga no se duplica con el historial.
  assert.equal(conversacion.split("Sí, confirmo").length - 1, 1);
});
