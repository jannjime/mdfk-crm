/**
 * Self-test E2E — 087: eliminar a alguien del equipo (Configuración → Equipo).
 *
 * Requiere la app viva con WA_MOCK_ENABLED=true y META_GRAPH_BASE_URL → wa-mock.
 * Uso: node --env-file=<env> scripts/e2e-eliminar-miembro.mjs
 * Sale con 1 si algún check falla. Las capturas van a .tmp/.
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const BASE = process.env.APP_BASE_URL ?? "http://localhost:3000";
const OWNER = { email: process.env.E2E_EMAIL ?? "e2e-equipo@mdfk.test", password: process.env.E2E_PASSWORD ?? "password-e2e-equipo" };
const S = Date.now().toString(36);
const MIEMBRO = { name: `Giovanna ${S}`, email: `gio-${S}@mdfk.test`, password: `temporal-${S}` };
const PN = `PN-EQ-${S}`;

let failures = 0;
function ok(name, cond, extra = "") {
  if (cond) console.log(`  OK  ${name}`);
  else {
    failures++;
    console.log(`  FALLA  ${name}${extra ? ` — ${extra}` : ""}`);
  }
}
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

mkdirSync(".tmp", { recursive: true });
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const dueno = await browser.newContext({ viewport: { width: 1280, height: 860 } });
const miembro = await browser.newContext();
const api = (ctx, p, init = {}) =>
  ctx.request.fetch(`${BASE}${p}`, { ...init, headers: { origin: BASE, ...(init.headers ?? {}) } });
const login = async (ctx, c) =>
  api(ctx, "/api/auth/sign-in/email", { method: "POST", data: { email: c.email, password: c.password } });

try {
  console.log("== Preparación ==");
  let r = await api(dueno, "/api/auth/sign-up/email", { method: "POST", data: { ...OWNER, name: "Dueño" } });
  if (!r.ok()) r = await login(dueno, OWNER);
  ok("el dueño entra", r.ok());
  r = await api(dueno, "/api/settings/team", { method: "POST", data: MIEMBRO });
  ok("alta del miembro", r.status() === 201, String(r.status()));
  ok("el miembro entra", (await login(miembro, MIEMBRO)).ok());
  ok("el miembro ve la bandeja", (await api(miembro, "/api/conversations")).ok());

  // Una nota del miembro, para comprobar que se conserva.
  await api(dueno, "/api/settings/whatsapp", { method: "PUT", data: { wabaId: "WABA-EQ", phoneNumberId: PN, token: "tok-eq" } });
  await api(dueno, "/api/dev/wa-mock/inbound", { method: "POST", data: { phoneNumberId: PN, from: `51987${Math.floor(100000 + Math.random() * 899999)}`, name: `Cliente ${S}`, text: "Hola" } });
  let conv;
  for (let i = 0; i < 40 && !conv; i++) {
    conv = ((await (await api(dueno, "/api/conversations")).json()).conversations ?? []).find((c) => c.contact.name === `Cliente ${S}`);
    if (!conv) await espera(250);
  }
  ok("hay una conversación", Boolean(conv));
  r = await api(miembro, `/api/conversations/${conv.id}/notes`, { method: "POST", data: { texto: `Nota del miembro ${S}` } });
  ok("el miembro deja una nota", r.status() === 201, String(r.status()));

  console.log("\n== Permisos ==");
  const lista = (await (await api(dueno, "/api/settings/team")).json()).members;
  const yo = lista.find((m) => m.role === "owner");
  const otro = lista.find((m) => m.email === MIEMBRO.email);
  ok("el dueño no puede quitarse a sí mismo (sin botón)", yo && yo.canRemove === false);
  ok("el miembro sí se puede quitar (con botón)", otro && otro.canRemove === true);
  r = await api(miembro, `/api/settings/team/${yo.id}`, { method: "DELETE" });
  ok("un miembro no puede eliminar a nadie → 403", r.status() === 403, String(r.status()));
  r = await api(dueno, `/api/settings/team/${yo.id}`, { method: "DELETE" });
  ok("nadie elimina al propietario → 409", r.status() === 409, String(r.status()));
  r = await api(dueno, `/api/settings/team/mem_no_existe`, { method: "DELETE" });
  ok("un id que no existe → 404", r.status() === 404, String(r.status()));

  console.log("\n== Eliminar desde la pantalla ==");
  const page = await dueno.newPage();
  const errores = [];
  page.on("pageerror", (e) => errores.push(e.message));
  page.on("dialog", (d) => void d.accept());
  await page.goto(`${BASE}/settings/team`);
  await page.getByText(MIEMBRO.email).waitFor();
  ok("el dueño no tiene botón de eliminar", (await page.getByRole("button", { name: "Eliminar a Dueño" }).count()) === 0);
  await page.screenshot({ path: ".tmp/equipo-1-antes.png" });
  await page.getByRole("button", { name: `Eliminar a ${MIEMBRO.name}` }).click();
  await page.getByRole("status").filter({ hasText: "ya no tiene acceso" }).waitFor();
  ok("desaparece de la lista", (await page.getByText(MIEMBRO.email).count()) === 0);
  await page.screenshot({ path: ".tmp/equipo-2-despues.png" });

  console.log("\n== Pierde el acceso al instante ==");
  r = await api(miembro, "/api/conversations");
  ok("su sesión abierta ya no sirve → 401", r.status() === 401, String(r.status()));
  ok("no puede volver a entrar", !(await login(miembro, MIEMBRO)).ok());

  console.log("\n== Lo que hizo se conserva ==");
  const notas = (await (await api(dueno, `/api/conversations/${conv.id}/notes`)).json()).notas ?? [];
  ok("su nota sigue en la conversación", notas.some((n) => n.texto === `Nota del miembro ${S}`), JSON.stringify(notas).slice(0, 200));

  console.log("\n== El correo queda libre ==");
  r = await api(dueno, "/api/settings/team", { method: "POST", data: { ...MIEMBRO, password: `nueva-${S}` } });
  ok("se puede volver a dar de alta con el mismo correo", r.status() === 201, String(r.status()));
  ok("y entra con la contraseña nueva", (await login(miembro, { ...MIEMBRO, password: `nueva-${S}` })).ok());
  ok("sin errores de JS en la página", errores.length === 0, errores.join(" | "));
} catch (err) {
  failures++;
  console.log(`  FALLA  excepción: ${err?.stack ?? err}`);
} finally {
  await browser.close();
}
console.log(failures === 0 ? "\nTodo verde." : `\n${failures} fallas.`);
process.exit(failures === 0 ? 0 : 1);
