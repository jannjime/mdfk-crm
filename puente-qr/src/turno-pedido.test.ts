import { test } from "node:test";
import assert from "node:assert/strict";
import { atenderTurno } from "./cerebro/turno.ts";
import { olvidarPerfil } from "./cerebro/crm-bot.ts";

/**
 * 097 — Un turno completo con toma de pedidos: el menú va en las
 * instrucciones, el modelo llama registrar_pedido, el CRM devuelve el total y
 * la confirmación con ese total PASA el filtro de precios (no está en el KB).
 */
test("097: el agente registra el pedido y confirma el total que calculó el CRM", async () => {
  process.env.CRM_URL = "http://crm.test";
  olvidarPerfil();
  process.env.BOT_API_KEY = "k";
  const llamadasLlm: { messages: { role: string; content: unknown }[]; tools?: { function: { name: string } }[] }[] = [];
  const pedidosRecibidos: unknown[] = [];
  const enviados: string[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const u = String(url);
    const json = (b: unknown, status = 200) =>
      new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
    if (u.endsWith("/api/bot/profile")) {
      return json({
        profile: { name: "Bravito", tone: null, instructions: "Vende hamburguesas.", escalationRules: null, greeting: null, role: "calificador", tools: ["escalar"] },
        kb: "Hamburguesería en Surco.",
        llm: { path: "/api/bot/llm", model: "openai/gpt-4o-mini", provider: "openrouter" },
        modulos: { pedidos: true },
      });
    }
    if (u.includes("/api/bot/context")) {
      return json({ contact: { id: "c1", name: "Lucía", phone: "51900000101" }, conversation: { id: "cv1", aiEnabled: true, handoffAt: null, windowOpen: true }, lead: null, adOrigen: null });
    }
    if (u.endsWith("/api/bot/typing")) return json({ ok: true });
    if (u.endsWith("/api/bot/menu")) {
      return json({
        moneda: "PEN",
        productos: [
          { id: "mi_1", nombre: "Bravaza", categoria: "Hamburguesas", descripcion: null, precio: "S/ 26.00" },
          { id: "mi_2", nombre: "Combo (papas nativas + gaseosa)", categoria: "Combos", descripcion: null, precio: "S/ 8.00" },
        ],
        agotados: ["Brownie con helado"],
        zonas: [{ nombre: "Santiago de Surco", costo: "S/ 6.00" }],
      });
    }
    if (u.endsWith("/api/bot/pedidos")) {
      pedidosRecibidos.push(JSON.parse(String(init?.body)));
      return json(
        {
          pedido: {
            numero: 7,
            entrega: "delivery",
            items: [
              { nombre: "Bravaza", cantidad: 2, precio: "S/ 26.00", notas: null },
              { nombre: "Combo (papas nativas + gaseosa)", cantidad: 2, precio: "S/ 8.00", notas: null },
            ],
            subtotal: "S/ 68.00",
            delivery: "S/ 6.00",
            total: "S/ 74.00",
          },
        },
        201
      );
    }
    if (u.endsWith("/api/bot/llm/chat/completions")) {
      const cuerpo = JSON.parse(String(init?.body));
      llamadasLlm.push(cuerpo);
      const yaRegistro = JSON.stringify(cuerpo.messages).includes("Pedido #7 registrado");
      if (!yaRegistro) {
        return json({
          choices: [
            {
              message: {
                content: null,
                tool_calls: [
                  {
                    id: "t1",
                    type: "function",
                    function: {
                      name: "registrar_pedido",
                      arguments: JSON.stringify({
                        items: [{ nombre: "Bravaza", cantidad: 2 }, { nombre: "Combo (papas nativas + gaseosa)", cantidad: 2 }],
                        entrega: "delivery",
                        direccion: "Los Álamos 345",
                        zona: "Surco",
                        pago: "Yape",
                      }),
                    },
                  },
                ],
              },
            },
          ],
        });
      }
      return json({ choices: [{ message: { content: "¡Listo Lucía! Tu pedido #7 quedó registrado. Total: S/ 74.00 🛵" } }] });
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
      messages: [{ id: "m1", type: "text", text: "Sí, confirmo: 2 Bravazas en combo a Los Álamos 345, Surco. Pago con Yape" }],
    });
  } finally {
    globalThis.fetch = original;
  }
  const sistema = String(llamadasLlm[0]!.messages[0]!.content);
  assert.match(sistema, /Menú de hoy/);
  assert.match(sistema, /Bravaza: S\/ 26\.00/);
  assert.match(sistema, /Agotado hoy \(no lo ofrezcas\): Brownie con helado/);
  assert.ok(llamadasLlm[0]!.tools!.some((t) => t.function.name === "registrar_pedido"));
  assert.equal(pedidosRecibidos.length, 1);
  assert.equal((pedidosRecibidos[0] as { conversationId: string }).conversationId, "cv1");
  // El total (S/ 74.00) no está en el KB, pero el CRM lo calculó: pasa el filtro.
  assert.deepEqual(enviados, ["¡Listo Lucía! Tu pedido #7 quedó registrado. Total: S/ 74.00 🛵"]);
});

test("097: sin el módulo, el agente no ve el menú ni la herramienta", async () => {
  process.env.CRM_URL = "http://crm.test";
  olvidarPerfil();
  const herramientas: string[][] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const u = String(url);
    const json = (b: unknown) => new Response(JSON.stringify(b), { headers: { "content-type": "application/json" } });
    if (u.endsWith("/api/bot/profile")) {
      return json({ profile: { name: "A", tone: null, instructions: null, escalationRules: null, greeting: null, role: "calificador", tools: [] }, kb: "", llm: { path: "/api/bot/llm", model: "m" } });
    }
    if (u.includes("/api/bot/context")) return json({ contact: { id: "c", name: null, phone: null }, conversation: { id: "cv", aiEnabled: true, handoffAt: null, windowOpen: true }, lead: null, adOrigen: null });
    if (u.endsWith("/api/bot/menu")) throw new Error("no debería pedir el menú");
    if (u.endsWith("/api/bot/llm/chat/completions")) {
      const c = JSON.parse(String(init?.body));
      herramientas.push((c.tools ?? []).map((t: { function: { name: string } }) => t.function.name));
      return json({ choices: [{ message: { content: "Hola" } }] });
    }
    return json({ ok: true, messageId: "x" });
  }) as typeof fetch;
  try {
    await atenderTurno({ dispatchId: "d", conversation: { id: "cv", channel: "whatsapp", aiEnabled: true }, messages: [{ id: "m", type: "text", text: "hola" }] });
  } finally {
    globalThis.fetch = original;
  }
  assert.ok(!herramientas[0]!.includes("registrar_pedido"));
});
