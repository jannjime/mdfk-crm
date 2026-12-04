/**
 * Self-test E2E — 102: modo demo «CRM VENTA».
 *
 * Con una base vacía y BRAND_NAME="CRM VENTA", DEMO_EMAIL, DEMO_PASSWORD: la
 * entrada enseña el usuario demo, se entra con un clic, se personaliza, y
 * «Dejar limpia ahora» devuelve la instancia a cero. Si hay un dueño que no
 * es el demo, la limpieza se niega.
 * Uso: APP_BASE_URL=http://localhost:3100 node --env-file=<env> scripts/e2e-demo-venta.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import postgres from "postgres";

const BASE = process.env.APP_BASE_URL ?? "http://localhost:3000";
const sql = postgres(process.env.DEMO_DATABASE_URL ?? process.env.DATABASE_URL);
let failures = 0;
const ok = (n, c, x = "") => (c ? console.log(`  OK  ${n}`) : (failures++, console.log(`  FALLA  ${n}${x ? ` — ${x}` : ""}`)));
const SHOTS = process.env.SHOTS_DIR ?? ".tmp";
mkdirSync(SHOTS, { recursive: true });

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 } });
  const api = (p, i = {}) => ctx.request.fetch(`${BASE}${p}`, { ...i, headers: { origin: BASE, ...(i.headers ?? {}) } });
  const page = await ctx.newPage();
  const errores = [];
  page.on("pageerror", (e) => errores.push(e.message));

  console.log("== Entrada ==");
  await page.goto(`${BASE}/login`);
  await page.getByTestId("demo-acceso").waitFor();
  ok("la entrada enseña el usuario demo", (await page.getByText("demo@crmventa.pe").count()) > 0);
  await page.screenshot({ path: `${SHOTS}/venta-1-login.png` });
  await page.getByRole("button", { name: "Entrar a la demo" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 30000 });
  ok("entra con un clic", true);
  await page.getByTestId("demo-banner").waitFor({ timeout: 30000 });
  ok("cintillo de demo visible", true);
  ok("se llama CRM VENTA", (await page.getByText("CRM VENTA").count()) > 0 || (await page.title()).includes("CRM VENTA"), await page.title());
  await page.screenshot({ path: `${SHOTS}/venta-2-dentro.png` });

  console.log("\n== Personalizar ==");
  let r = await api("/api/settings/negocio", { method: "PUT", data: { tipo: "comida", agenda: false, pedidos: true } });
  ok("elige tipo de negocio", r.ok(), String(r.status()));
  const marca = await (await api("/api/settings/branding")).json();
  ok("la marca por defecto es CRM VENTA", (marca.branding?.name ?? marca.name) === "CRM VENTA", JSON.stringify(marca).slice(0, 120));
  r = await api("/api/settings/branding", { method: "PUT", data: { name: "Pollería Don Pepe", accent: marca.branding.accent, currency: marca.branding.currency } });
  ok("se pone su propio nombre", r.ok(), String(r.status()));
  await page.goto(`${BASE}/pedidos`);
  await page.getByTestId("pedidos-resumen").or(page.getByRole("tab").first()).first().waitFor({ timeout: 20000 });
  ok("el CRM ya es suyo (nombre y Pedidos)", (await page.getByText("Pollería Don Pepe").count()) > 0 && (await page.title()).includes("Pollería Don Pepe"), await page.title());
  await page.screenshot({ path: `${SHOTS}/venta-3-personalizado.png` });

  console.log("\n== Dejar limpia ahora ==");
  page.once("dialog", (d) => void d.accept());
  await page.getByRole("button", { name: "Dejar limpia ahora" }).click();
  await page.waitForURL(/\/login/, { timeout: 30000 });
  ok("vuelve a la entrada", true);
  const [{ n: orgs }] = await sql`select count(*)::int as n from organization`;
  const usuarios = await sql`select email from "user"`;
  ok("queda un solo negocio nuevo y solo el usuario demo", orgs === 1 && usuarios.length === 1 && usuarios[0].email === "demo@crmventa.pe", `${orgs} / ${usuarios.map((u) => u.email)}`);
  await page.getByRole("button", { name: "Entrar a la demo" }).click();
  await page.getByTestId("demo-banner").waitFor({ timeout: 30000 });
  const m2 = await (await api("/api/settings/branding")).json();
  ok("vuelve a llamarse CRM VENTA", (m2.branding?.name ?? m2.name) === "CRM VENTA", JSON.stringify(m2).slice(0, 120));
  ok("Pedidos se apagó (tipo de negocio sin elegir)", (await api("/api/pedidos")).status() === 404);

  console.log("\n== Seguro: no borra un CRM real ==");
  const [{ id: org }] = await sql`select id from organization limit 1`;
  await sql`insert into "user" (id, name, email, email_verified, created_at, updated_at) values ('u_real', 'Dueña real', 'real@negocio.pe', false, now(), now())`;
  await sql`insert into member (id, organization_id, user_id, role, created_at) values ('m_real', ${org}, 'u_real', 'owner', now())`;
  r = await api("/api/demo/limpiar", { method: "POST" });
  const [{ n: sigue }] = await sql`select count(*)::int as n from "user" where email = 'real@negocio.pe'`;
  ok("con otro dueño, la limpieza no borra nada", sigue === 1, String(r.status()));
  await sql`delete from member where id = 'm_real'`;
  await sql`delete from "user" where id = 'u_real'`;
  ok("sin errores de JS", errores.length === 0, errores.join(" | "));
} catch (err) {
  failures++;
  console.log(`  FALLA  excepción: ${err?.stack ?? err}`);
} finally {
  await browser.close();
  await sql.end();
}
console.log(failures === 0 ? "\nTodo verde." : `\n${failures} fallas.`);
process.exit(failures === 0 ? 0 : 1);
