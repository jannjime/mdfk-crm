/**
 * Self-test E2E — 090: Configuración → Tipo de negocio.
 *
 * Requiere la app viva SIN `AGENDA` en el entorno, con WA_MOCK_ENABLED=true y
 * OPENROUTER_BASE_URL → ai-mock. Con E2E_FASE=reinicio solo comprueba que lo
 * elegido sobrevive a un reinicio del servidor (se corre después de reiniciar).
 *
 * Uso: node --env-file=<env> scripts/e2e-tipo-negocio.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const BASE = process.env.APP_BASE_URL ?? "http://localhost:3000";
const OWNER = { email: process.env.E2E_EMAIL ?? "e2e-negocio@mdfk.test", password: process.env.E2E_PASSWORD ?? "password-e2e-negocio" };
const FASE = process.env.E2E_FASE ?? "completa";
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
const salud = async () => (await (await api(ctx, "/api/health")).json()).features?.agenda;
const etapas = async () => ((await (await api(ctx, "/api/pipeline/stages")).json()).stages ?? []).map((s) => s.name);

try {
  let r = await api(ctx, "/api/auth/sign-up/email", { method: "POST", data: { ...OWNER, name: "Dueño" } });
  if (!r.ok()) r = await api(ctx, "/api/auth/sign-in/email", { method: "POST", data: OWNER });
  ok("el dueño entra", r.ok());

  if (FASE === "reinicio") {
    console.log("== Tras reiniciar el servidor ==");
    const n = (await (await api(ctx, "/api/settings/negocio")).json());
    ok("el tipo guardado sigue siendo comida", n.negocio?.tipo === "comida", JSON.stringify(n));
    ok("la agenda sigue ENCENDIDA (se eligió así antes del reinicio)", (await salud()) === true && n.agenda?.origen === "pantalla", JSON.stringify(n.agenda));
  } else {
    console.log("== Punto de partida (sin AGENDA en el entorno) ==");
    ok("la agenda arranca apagada", (await salud()) === false);
    let n = await (await api(ctx, "/api/settings/negocio")).json();
    ok("sin tipo elegido; la agenda la decide el despliegue", n.negocio?.tipo === null && n.agenda?.origen === "despliegue", JSON.stringify(n));

    const page = await ctx.newPage();
    const errores = [];
    page.on("pageerror", (e) => errores.push(e.message));
    page.on("dialog", (d) => void d.accept());
    await page.goto(`${BASE}/settings/negocio`);
    await page.getByRole("heading", { name: "Tipo de negocio" }).waitFor().catch(() => {});
    await page.getByText("Elige a qué se dedica este negocio").waitFor();
    ok("«Tipo de negocio» está en el menú", (await page.getByRole("link", { name: "Tipo de negocio" }).count()) > 0);
    ok("sin agenda, no hay «Agenda» en el menú", (await page.getByRole("link", { name: "Agenda", exact: true }).count()) === 0);

    console.log("\n== Clínica y salud ==");
    await page.getByRole("radio", { name: /Clínica y salud/ }).click();
    const sw = page.getByRole("switch", { name: "Agenda de citas" });
    ok("la agenda se sugiere encendida", (await sw.getAttribute("aria-checked")) === "true");
    await page.screenshot({ path: ".tmp/negocio-1-salud.png" });
    await page.getByRole("button", { name: "Guardar" }).click();
    await page.getByRole("status").filter({ hasText: "Clínica y salud" }).waitFor({ timeout: 30000 });
    ok("agenda encendida al instante, sin reiniciar", (await salud()) === true);
    await page.getByRole("link", { name: "Agenda", exact: true }).waitFor({ timeout: 10000 }).catch(() => {});
    ok("aparece «Agenda» en el menú", (await page.getByRole("link", { name: "Agenda", exact: true }).count()) > 0);
    ok("pipeline de la clínica", (await etapas()).includes("Evaluación agendada"), JSON.stringify(await etapas()));
    r = await api(ctx, "/api/calendar/settings");
    ok("la superficie de agenda existe (no 404)", r.status() !== 404, String(r.status()));
    const perfil = (await (await api(ctx, "/api/agent/profile")).json()).profile;
    ok("agente de la clínica", perfil.name === "Asistente de la clínica");

    console.log("\n== Restaurantes y comida rápida ==");
    await page.getByRole("radio", { name: /Restaurantes y comida rápida/ }).click();
    ok("la agenda se sugiere apagada", (await sw.getAttribute("aria-checked")) === "false");
    await page.getByRole("button", { name: "Guardar" }).click();
    await page.getByRole("status").filter({ hasText: "Restaurantes y comida rápida" }).waitFor({ timeout: 30000 });
    ok("agenda apagada al instante", (await salud()) === false);
    r = await api(ctx, "/api/calendar/settings");
    ok("la superficie de agenda vuelve a no existir (404)", r.status() === 404, String(r.status()));
    ok("pipeline de comida", (await etapas()).includes("En preparación"), JSON.stringify(await etapas()));
    await page.screenshot({ path: ".tmp/negocio-2-comida.png" });

    console.log("\n== El dueño decide: comida, pero con reservas ==");
    await page.reload();
    await page.getByText("Elige a qué se dedica este negocio").waitFor();
    ok("«(actual)» marca el tipo guardado", (await page.getByRole("radio", { name: /Restaurantes y comida rápida.*\(actual\)/ }).count()) === 1);
    await page.getByRole("radio", { name: /Restaurantes y comida rápida/ }).click();
    await page.getByRole("switch", { name: "Agenda de citas" }).click();
    ok("sin cambio de tipo, la plantilla no se vuelve a cargar por defecto", !(await page.getByRole("checkbox").isChecked()));
    await page.getByRole("button", { name: "Guardar" }).click();
    await page.getByRole("status").filter({ hasText: "agenda de citas está encendida" }).waitFor({ timeout: 30000 });
    ok("comida + agenda encendida", (await salud()) === true);

    console.log("\n== «Otros» con IA ==");
    r = await api(ctx, "/api/settings/negocio", { method: "PUT", data: { tipo: "no-existe", agenda: true } });
    ok("tipo desconocido → 4xx", r.status() >= 400 && r.status() < 500, String(r.status()));

    console.log("\n== Permisos ==");
    const MIEMBRO = { name: `Mozo ${S}`, email: `mozo-${S}@mdfk.test`, password: `temporal-${S}` };
    r = await api(ctx, "/api/settings/team", { method: "POST", data: MIEMBRO });
    const m = await browser.newContext();
    await api(m, "/api/auth/sign-in/email", { method: "POST", data: MIEMBRO });
    r = await api(m, "/api/settings/negocio", { method: "PUT", data: { tipo: "comida", agenda: false } });
    ok("un miembro no puede cambiar el tipo → 403", r.status() === 403, String(r.status()));
    const pm = await m.newPage();
    await pm.goto(`${BASE}/settings/quick-replies`);
    await pm.getByRole("link", { name: "Respuestas rápidas" }).first().waitFor();
    ok("el miembro no ve «Tipo de negocio»", (await pm.getByRole("link", { name: "Tipo de negocio" }).count()) === 0);
    ok("la agenda no cambió", (await salud()) === true);
    ok("sin errores de JS", errores.length === 0, errores.join(" | "));
  }
} catch (err) {
  failures++;
  console.log(`  FALLA  excepción: ${err?.stack ?? err}`);
} finally {
  await browser.close();
}
console.log(failures === 0 ? "\nTodo verde." : `\n${failures} fallas.`);
process.exit(failures === 0 ? 0 : 1);
