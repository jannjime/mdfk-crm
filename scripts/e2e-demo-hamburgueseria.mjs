/**
 * Self-test E2E — 091: la demo de «Restaurantes y comida rápida».
 *
 * Con la base vacía: elige el tipo de negocio, carga la demo desde la Bandeja
 * y revisa que se vea la hamburguesería (no la ferretería) en la Bandeja, el
 * Pipeline, Contactos, el Agente y el Laboratorio.
 * Uso: node --env-file=<env> scripts/e2e-demo-hamburgueseria.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const BASE = process.env.APP_BASE_URL ?? "http://localhost:3000";
const OWNER = { email: process.env.E2E_EMAIL ?? "e2e-burger@mdfk.test", password: process.env.E2E_PASSWORD ?? "password-e2e-burger" };

let failures = 0;
function ok(name, cond, extra = "") {
  if (cond) console.log(`  OK  ${name}`);
  else {
    failures++;
    console.log(`  FALLA  ${name}${extra ? ` — ${extra}` : ""}`);
  }
}

mkdirSync(".tmp", { recursive: true });
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 } });
const api = (p, init = {}) => ctx.request.fetch(`${BASE}${p}`, { ...init, headers: { origin: BASE, ...(init.headers ?? {}) } });

try {
  let r = await api("/api/auth/sign-up/email", { method: "POST", data: { ...OWNER, name: "Dueño" } });
  if (!r.ok()) r = await api("/api/auth/sign-in/email", { method: "POST", data: OWNER });
  ok("el dueño entra", r.ok());
  r = await api("/api/settings/negocio", { method: "PUT", data: { tipo: "comida", agenda: false, pedidos: true } });
  ok("tipo de negocio: comida", r.ok(), String(r.status()));

  console.log("\n== Cargar la demo desde la Bandeja ==");
  const page = await ctx.newPage();
  const errores = [];
  page.on("pageerror", (e) => errores.push(e.message));
  await page.goto(`${BASE}/inbox`);
  await page.getByRole("button", { name: "Cargar datos de demostración" }).click();
  await page.getByText("Lucía Paredes").first().waitFor({ timeout: 30000 });
  ok("aparecen los clientes de la hamburguesería", (await page.getByText("Andrea Quispe").count()) > 0);
  ok("ni rastro de la ferretería", (await page.getByText("María Fernanda López").count()) === 0);
  await page.getByText("Lucía Paredes").first().click();
  await page.getByText(/Total: S\/ 74/).first().waitFor();
  ok("el hilo muestra el pedido con total en soles", true);
  ok("nadie quedó esperando a una persona (la demo se ve limpia)", (await page.getByText(/espera a una persona/).count()) === 0);
  await page.getByText("Santiago de Surco").first().waitFor({ timeout: 10000 }).catch(() => {});
  ok("la ficha de Lucía se ve en el panel", (await page.getByText("Santiago de Surco").count()) > 0);
  await page.screenshot({ path: ".tmp/burger-1-bandeja.png" });

  console.log("\n== Pipeline ==");
  const etapas = ((await (await api("/api/pipeline/stages")).json()).stages ?? []).map((s) => s.name);
  ok("etapas de comida", JSON.stringify(etapas) === JSON.stringify(["Nuevo", "Viendo la carta", "Pedido confirmado", "En preparación", "En camino", "Entregado", "Cancelado"]), JSON.stringify(etapas));
  await page.goto(`${BASE}/pipeline`);
  await page.getByText("En preparación").first().waitFor();
  await page.getByText("Diego Ramírez").first().waitFor();
  ok("los pedidos están en el tablero", (await page.getByText("Valeria Chávez").count()) > 0);
  await page.screenshot({ path: ".tmp/burger-2-pipeline.png" });

  console.log("\n== Ficha, agente, conocimiento y Laboratorio ==");
  const lucia = ((await (await api("/api/contacts?q=Lucía")).json()).contacts ?? [])[0];
  ok("ficha con pedido, distrito y pago", lucia?.ficha?.pedido === "2 combos Bravaza" && lucia?.ficha?.pago === "Yape", JSON.stringify(lucia?.ficha));
  const perfil = (await (await api("/api/agent/profile")).json()).profile;
  ok("el agente es Bravito", perfil.name === "Bravito" && /hamburguesas/.test(perfil.instructions));
  const kb = (await (await api("/api/kb")).json()).entries ?? [];
  ok("la carta está en el conocimiento", kb.some((e) => /Bravaza/.test(e.answer ?? "")));
  ok("sin datos por completar", !kb.some((e) => /COMPLETAR/.test(`${e.answer}${e.content}`)));
  const qr = (await (await api("/api/quick-replies")).json()).respuestas ?? [];
  ok("respuestas rápidas de la hamburguesería", ["carta", "yape", "listo", "promo"].every((a) => qr.some((q) => q.atajo === a)));
  const runs = (await (await api("/api/lab/runs")).json()).runs ?? [];
  ok("una corrida de Laboratorio de ejemplo (86)", runs.length === 1 && runs[0].score === 86, JSON.stringify(runs.map((x) => x.score)));
  const detalle = runs[0] ? await (await api(`/api/lab/runs/${runs[0].id}`)).json() : {};
  ok("el Laboratorio encontró el hueco (vegetariano)", /vegetarian/i.test(JSON.stringify(detalle)));
  await page.goto(`${BASE}/lab`);
  await page.getByText(/1 hallazgo/).first().waitFor({ timeout: 15000 }).catch(() => {});
  await page.screenshot({ path: ".tmp/burger-3-lab.png" });

  console.log("\n== 097 · Menú y pedidos de la demo ==");
  const m = await (await api("/api/menu")).json();
  ok("menú con 15 productos y 6 zonas", m.productos?.length === 15 && m.zonas?.length === 6, `${m.productos?.length}/${m.zonas?.length}`);
  const ped = await (await api("/api/pedidos")).json();
  ok("4 pedidos de ejemplo en el tablero", ped.pedidos?.length === 4, String(ped.pedidos?.length));
  const pedLucia = ped.pedidos?.find((p) => p.clienteNombre === "Lucía Paredes");
  ok("el de Lucía: en camino, S/ 74.00, pagado con Yape", pedLucia?.estado === "en_camino" && pedLucia?.totalCents === 7400 && pedLucia?.pagado === true, JSON.stringify(pedLucia)?.slice(0, 200));
  await page.goto(`${BASE}/pedidos`);
  await page.getByTestId("pedido-1").waitFor();
  await page.screenshot({ path: ".tmp/burger-4-pedidos.png" });

  console.log("\n== Exportar ==");
  r = await api("/api/contacts/export");
  ok("la demo se puede exportar a Excel", r.ok() && (r.headers()["x-total-contactos"] ?? "") === "7", r.headers()["x-total-contactos"]);

  r = await api("/api/seed/demo", { method: "POST" });
  ok("no se carga dos veces sobre datos (409)", r.status() === 409, String(r.status()));
  ok("sin errores de JS", errores.length === 0, errores.join(" | "));
} catch (err) {
  failures++;
  console.log(`  FALLA  excepción: ${err?.stack ?? err}`);
} finally {
  await browser.close();
}
console.log(failures === 0 ? "\nTodo verde." : `\n${failures} fallas.`);
process.exit(failures === 0 ? 0 : 1);
