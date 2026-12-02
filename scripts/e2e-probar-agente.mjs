/**
 * Self-test E2E — 096: «Probar el agente» en la pantalla Agente.
 *
 * Requiere la app viva con un cerebro conectado (BRAIN_DISPATCH_URL +
 * BOT_API_KEY, p. ej. el puente-qr local) y OPENROUTER_BASE_URL → ai-mock.
 * Uso: node --env-file=<env> scripts/e2e-probar-agente.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const BASE = process.env.APP_BASE_URL ?? "http://localhost:3000";
const OWNER = { email: process.env.E2E_EMAIL ?? "e2e-probar@mdfk.test", password: process.env.E2E_PASSWORD ?? "password-e2e-probar" };
const S = Date.now().toString(36);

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
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const api = (c, p, init = {}) => c.request.fetch(`${BASE}${p}`, { ...init, headers: { origin: BASE, ...(init.headers ?? {}) } });

try {
  let r = await api(ctx, "/api/auth/sign-up/email", { method: "POST", data: { ...OWNER, name: "Dueño" } });
  if (!r.ok()) r = await api(ctx, "/api/auth/sign-in/email", { method: "POST", data: OWNER });
  ok("el dueño entra", r.ok());

  const page = await ctx.newPage();
  const errores = [];
  page.on("pageerror", (e) => errores.push(e.message));
  await page.goto(`${BASE}/agent`);
  await page.getByText("Probar el agente").first().waitFor({ timeout: 20000 });
  ok("la tarjeta «Probar el agente» aparece con el agente conectado", true);

  const caja = page.getByLabel("Mensaje de prueba");
  await caja.fill("Hola, ¿qué combos tienen?");
  await caja.press("Enter");
  ok("el mensaje del cliente se ve al instante", (await page.getByTestId("probar-agente-chat").getByText("Hola, ¿qué combos tienen?").count()) === 1);
  const respuesta = page.locator('[data-rol="agente"]').first();
  await respuesta.waitFor({ timeout: 120000 });
  const texto = await respuesta.innerText();
  ok("el agente real contesta", texto.trim().length > 0, texto);
  ok("contesta a lo que se le dijo (ai-mock hace eco)", /combos/i.test(texto), texto);

  await caja.fill(`Segundo mensaje ${S}`);
  await page.getByRole("button", { name: "Enviar" }).click();
  await page.locator('[data-rol="agente"]').nth(1).waitFor({ timeout: 120000 });
  ok("la conversación sigue (segundo turno)", (await page.locator('[data-rol="agente"]').count()) >= 2);
  await page.screenshot({ path: ".tmp/probar-agente.png" });

  await page.getByRole("button", { name: "Reiniciar" }).click();
  ok("reiniciar limpia el chat", (await page.locator('[data-rol="agente"]').count()) === 0);

  const sinConv = (await (await api(ctx, "/api/conversations")).json()).conversations ?? [];
  ok("no deja conversaciones en la Bandeja (es de prueba)", sinConv.length === 0, String(sinConv.length));

  // Permisos: un miembro no puede (gasta saldo de IA).
  const M = { name: `Mozo ${S}`, email: `mozo-${S}@mdfk.test`, password: `temporal-${S}` };
  await api(ctx, "/api/settings/team", { method: "POST", data: M });
  const m = await browser.newContext();
  await api(m, "/api/auth/sign-in/email", { method: "POST", data: M });
  r = await api(m, "/api/agent/simulate", { method: "POST", data: { turns: ["hola"] } });
  ok("un miembro no puede simular → 403", r.status() === 403, String(r.status()));
  r = await api(ctx, "/api/agent/simulate", { method: "POST", data: { turns: [] } });
  ok("sin mensaje → 4xx", r.status() >= 400 && r.status() < 500, String(r.status()));
  ok("sin errores de JS", errores.length === 0, errores.join(" | "));
} catch (err) {
  failures++;
  console.log(`  FALLA  excepción: ${err?.stack ?? err}`);
} finally {
  await browser.close();
}
console.log(failures === 0 ? "\nTodo verde." : `\n${failures} fallas.`);
process.exit(failures === 0 ? 0 : 1);
