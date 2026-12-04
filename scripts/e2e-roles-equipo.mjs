/**
 * Self-test E2E — 102: roles del equipo en un CRM VENTA.
 *
 * Propietario (tú) crea al dueño del negocio como Administrador; el
 * administrador crea Miembros pero no administradores, no elimina ni cambia
 * roles; el propietario sí. Con BRAND_NAME=CRM VENTA y una base vacía.
 * Uso: node --env-file=<env> scripts/e2e-roles-equipo.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const BASE = process.env.APP_BASE_URL ?? "http://localhost:3000";
const SHOTS = process.env.SHOTS_DIR ?? ".tmp";
const S = Date.now().toString(36);
const OWNER = { email: process.env.E2E_EMAIL ?? "e2e-roles@mdfk.test", password: process.env.E2E_PASSWORD ?? "password-e2e-roles" };
const ADMIN = { name: `Don Pepe ${S}`, email: `pepe-${S}@mdfk.test`, password: `temporal-${S}`, role: "admin" };
const MOZO = { name: `Mozo ${S}`, email: `mozo-${S}@mdfk.test`, password: `temporal-m-${S}` };

let failures = 0;
const ok = (n, c, x = "") => (c ? console.log(`  OK  ${n}`) : (failures++, console.log(`  FALLA  ${n}${x ? ` — ${x}` : ""}`)));
mkdirSync(SHOTS, { recursive: true });
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const yo = await browser.newContext({ viewport: { width: 1280, height: 860 } });
const pepe = await browser.newContext({ viewport: { width: 1280, height: 860 } });
const api = (ctx, p, i = {}) => ctx.request.fetch(`${BASE}${p}`, { ...i, headers: { origin: BASE, ...(i.headers ?? {}) } });
const login = (ctx, c) => api(ctx, "/api/auth/sign-in/email", { method: "POST", data: { email: c.email, password: c.password } });
const equipo = async (ctx) => (await (await api(ctx, "/api/settings/team")).json());

try {
  console.log("== El CRM nace como CRM VENTA y tú eres el propietario ==");
  let r = await api(yo, "/api/auth/sign-up/email", { method: "POST", data: { ...OWNER, name: "Jannick" } });
  if (!r.ok()) r = await login(yo, OWNER);
  ok("entras", r.ok(), String(r.status()));
  const marca = await (await api(yo, "/api/settings/branding")).json();
  ok("se llama CRM VENTA", marca.branding?.name === "CRM VENTA", marca.branding?.name);
  ok("eres propietario", (await equipo(yo)).viewerRole === "owner");

  console.log("\n== Creas al dueño del negocio como Administrador (pantalla) ==");
  const page = await yo.newPage();
  await page.goto(`${BASE}/settings/team`);
  await page.getByLabel("Nombre").fill(ADMIN.name);
  await page.getByLabel("Correo").fill(ADMIN.email);
  await page.getByLabel("Contraseña temporal").fill(ADMIN.password);
  await page.getByLabel("Rol").selectOption("admin");
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await page.getByText("Cuenta creada").waitFor();
  await page.getByText(ADMIN.name).waitFor();
  ok("aparece como Administrador", (await page.locator("div", { hasText: ADMIN.email }).getByText("Administrador").count()) > 0);
  await page.screenshot({ path: `${SHOTS}/roles-1-propietario.png` });

  console.log("\n== El administrador ==");
  r = await login(pepe, ADMIN);
  ok("entra", r.ok());
  const vista = await equipo(pepe);
  ok("ve el equipo como administrador", vista.viewerRole === "admin");
  ok("no ve botones de eliminar ni de rol", vista.members.every((m) => !m.canRemove && !m.canChangeRole));
  r = await api(pepe, "/api/settings/team", { method: "POST", data: MOZO });
  ok("crea un Miembro", r.status() === 201, String(r.status()));
  r = await api(pepe, "/api/settings/team", { method: "POST", data: { ...MOZO, email: `x-${MOZO.email}`, role: "admin" } });
  ok("no puede crear administradores (403)", r.status() === 403, String(r.status()));
  const mozo = (await equipo(pepe)).members.find((m) => m.email === MOZO.email);
  ok("el mozo nace Miembro", mozo?.role === "member", mozo?.role);
  r = await api(pepe, `/api/settings/team/${mozo.id}`, { method: "DELETE" });
  ok("no puede eliminar (403)", r.status() === 403, String(r.status()));
  r = await api(pepe, `/api/settings/team/${mozo.id}`, { method: "PATCH", data: { role: "admin" } });
  ok("no puede cambiar roles (403)", r.status() === 403, String(r.status()));
  ok("puede configurar (Tipo de negocio)", (await api(pepe, "/api/settings/negocio", { method: "PUT", data: { tipo: "comida", agenda: false, pedidos: true } })).ok());
  const pp = await pepe.newPage();
  await pp.goto(`${BASE}/settings/team`);
  await pp.getByText(/pídeselo al propietario/).waitFor();
  ok("la pantalla no ofrece Eliminar al administrador", (await pp.getByRole("button", { name: /Eliminar/ }).count()) === 0);
  await pp.screenshot({ path: `${SHOTS}/roles-2-administrador.png` });

  console.log("\n== Tú (propietario) ==");
  r = await api(yo, `/api/settings/team/${mozo.id}`, { method: "PATCH", data: { role: "admin" } });
  ok("cambias el rol del mozo", r.ok(), String(r.status()));
  r = await api(yo, `/api/settings/team/${mozo.id}`, { method: "DELETE" });
  ok("eliminas al mozo", r.ok(), String(r.status()));
  const dueno = (await equipo(yo)).members.find((m) => m.role === "owner");
  r = await api(yo, `/api/settings/team/${dueno.id}`, { method: "PATCH", data: { role: "member" } });
  ok("tu propio rol no se cambia (409)", r.status() === 409, String(r.status()));
} catch (err) {
  failures++;
  console.log(`  FALLA  excepción: ${err?.stack ?? err}`);
} finally {
  await browser.close();
}
console.log(failures === 0 ? "\nTodo verde." : `\n${failures} fallas.`);
process.exit(failures === 0 ? 0 : 1);
