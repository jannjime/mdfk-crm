/**
 * Self-test E2E — 097: toma de pedidos.
 *
 * Requiere la app viva con WA_MOCK_ENABLED=true, META_GRAPH_BASE_URL → wa-mock
 * y BOT_API_KEY en el entorno (la API del agente).
 * Uso: node --env-file=<env> scripts/e2e-pedidos.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const BASE = process.env.APP_BASE_URL ?? "http://localhost:3000";
const BOT = process.env.BOT_API_KEY ?? "";
const OWNER = { email: process.env.E2E_EMAIL ?? "e2e-pedidos@mdfk.test", password: process.env.E2E_PASSWORD ?? "password-e2e-pedidos" };
const S = Date.now().toString(36);
const PN = `PN-PED-${S}`;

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
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const api = (c, p, init = {}) => c.request.fetch(`${BASE}${p}`, { ...init, headers: { origin: BASE, ...(init.headers ?? {}) } });
const bot = (p, init = {}) => ctx.request.fetch(`${BASE}${p}`, { ...init, headers: { "x-api-key": BOT, ...(init.headers ?? {}) } });

try {
  console.log("== Preparación ==");
  let r = await api(ctx, "/api/auth/sign-up/email", { method: "POST", data: { ...OWNER, name: "Dueño" } });
  if (!r.ok()) r = await api(ctx, "/api/auth/sign-in/email", { method: "POST", data: OWNER });
  ok("el dueño entra", r.ok());

  r = await api(ctx, "/api/pedidos");
  ok("con el módulo apagado, la API no existe (404)", r.status() === 404, String(r.status()));
  r = await bot("/api/bot/menu");
  ok("…ni la del agente (404)", r.status() === 404, String(r.status()));

  r = await api(ctx, "/api/settings/negocio", { method: "PUT", data: { tipo: "comida", agenda: false, pedidos: true } });
  ok("encender la toma de pedidos", r.ok() && (await r.json()).pedidos?.encendida === true);

  const page = await ctx.newPage();
  const errores = [];
  page.on("pageerror", (e) => errores.push(e.message));
  page.on("dialog", (d) => void d.accept());
  await page.goto(`${BASE}/inbox`);
  await page.getByRole("link", { name: "Pedidos" }).first().waitFor();
  ok("«Pedidos» aparece en el menú", true);

  console.log("\n== Menú y zonas desde la pantalla ==");
  await page.goto(`${BASE}/pedidos`);
  await page.getByRole("tab", { name: "Menú y delivery" }).click();
  for (const [nombre, cat, precio] of [
    ["Bravaza", "Hamburguesas", "26"],
    ["Clásica", "Hamburguesas", "18"],
    ["Chicha morada", "Bebidas", "8"],
    ["Brownie", "Postres", "9"],
  ]) {
    await page.getByLabel("Nombre del producto").fill(nombre);
    await page.getByLabel("Categoría").fill(cat);
    await page.getByLabel("Precio").fill(precio);
    await page.getByRole("button", { name: "Agregar", exact: true }).click();
    await page.getByTestId(`producto-${nombre}`).waitFor();
  }
  ok("4 productos en el menú", (await (await api(ctx, "/api/menu")).json()).productos.length === 4);
  await page.getByRole("switch", { name: "Brownie disponible" }).click();
  await page.getByTestId("producto-Brownie").getByText("Agotado").waitFor();
  ok("«Agotado hoy» con un clic", true);
  await page.getByRole("button", { name: "Agregar zona" }).click();
  await page.getByLabel("Nombre de la zona 1").fill("Santiago de Surco");
  await page.getByLabel("Costo de la zona 1").fill("6");
  await page.getByLabel("Costo de la zona 1").blur();
  await page.getByRole("button", { name: "Guardar zonas" }).click();
  await page.getByRole("status").filter({ hasText: "Zonas guardadas" }).waitFor();
  const zonas = (await (await api(ctx, "/api/menu")).json()).zonas;
  ok("zona Surco a S/ 6.00", zonas.length === 1 && zonas[0].costoCents === 600, JSON.stringify(zonas));
  await page.screenshot({ path: ".tmp/pedidos-1-menu.png" });

  console.log("\n== El agente consulta el menú y registra pedidos (API del agente) ==");
  const menu = await (await bot("/api/bot/menu")).json();
  ok("el agente ve solo lo disponible, con precio", menu.productos.length === 3 && menu.productos.some((p) => p.precio.includes("26.00")) && menu.agotados.includes("Brownie"), JSON.stringify(menu).slice(0, 300));
  await api(ctx, "/api/settings/whatsapp", { method: "PUT", data: { wabaId: "WABA-PED", phoneNumberId: PN, token: "tok-ped" } });
  const tel = `51987${Math.floor(100000 + Math.random() * 899999)}`;
  await api(ctx, "/api/dev/wa-mock/inbound", { method: "POST", data: { phoneNumberId: PN, from: tel, name: `Lucía ${S}`, text: "Quiero dos Bravazas" } });
  let conv;
  for (let i = 0; i < 40 && !conv; i++) {
    conv = ((await (await api(ctx, "/api/conversations")).json()).conversations ?? []).find((c) => c.contact.name === `Lucía ${S}`);
    if (!conv) await espera(250);
  }
  ok("hay conversación del cliente", Boolean(conv));

  r = await bot("/api/bot/pedidos", { method: "POST", data: { conversationId: conv.id, items: [{ nombre: "bravaza", cantidad: 2, notas: "una sin cebolla" }, { nombre: "Chicha morada", cantidad: 1 }], entrega: "delivery", direccion: "Los Álamos 345", zona: "surco", pago: "Yape" } });
  const reg = await r.json();
  ok("pedido registrado (201)", r.status() === 201, JSON.stringify(reg));
  ok("el CRM calcula el total: 2×26 + 8 + 6 = S/ 66.00", reg.pedido?.total?.includes("66.00") && reg.pedido?.delivery?.includes("6.00"), JSON.stringify(reg.pedido));
  r = await bot("/api/bot/pedidos", { method: "POST", data: { conversationId: conv.id, items: [{ nombre: "Clásica", cantidad: 1 }], entrega: "delivery", direccion: "Av. X 1", zona: "Ate", pago: "Yape" } });
  const fuera = await r.json();
  ok("fuera de zona → 422 con las zonas", r.status() === 422 && fuera.error?.code === "fuera_de_zona" && fuera.zonas?.[0]?.nombre === "Santiago de Surco", JSON.stringify(fuera));
  r = await bot("/api/bot/pedidos", { method: "POST", data: { conversationId: conv.id, items: [{ nombre: "Brownie", cantidad: 1 }], entrega: "recojo" } });
  ok("producto agotado → 409", r.status() === 409 && (await r.json()).error?.code === "agotado");
  r = await bot("/api/bot/pedidos", { method: "POST", data: { conversationId: conv.id, items: [{ nombre: "Pizza", cantidad: 1 }], entrega: "recojo" } });
  ok("producto que no existe → 422 con lo disponible", r.status() === 422 && (await r.json()).disponibles?.length === 3);
  r = await bot("/api/bot/pedidos", { method: "POST", data: { conversationId: conv.id, items: [{ nombre: "Clásica", cantidad: 1 }], entrega: "recojo", pago: "Efectivo" } });
  ok("un recojo no cobra delivery (S/ 18.00)", r.status() === 201 && (await r.json()).pedido.total.includes("18.00"));
  r = await ctx.request.fetch(`${BASE}/api/bot/pedidos`, { method: "POST", data: { conversationId: conv.id, items: [{ nombre: "Clásica", cantidad: 1 }], entrega: "recojo" } });
  ok("sin llave del agente → 401", r.status() === 401, String(r.status()));

  console.log("\n== El tablero ==");
  await page.goto(`${BASE}/pedidos`);
  await page.getByTestId("pedido-1").waitFor();
  ok("el pedido #1 aparece en «Nuevos»", (await page.getByRole("region", { name: "Nuevos" }).getByTestId("pedido-1").count()) === 1);
  const resumen = await page.getByTestId("resumen-dia").innerText();
  ok("resumen del día: 2 pedidos y S/ 84.00 en ventas", /2/.test(resumen) && /84\.00/.test(resumen), resumen.replace(/\s+/g, " "));
  const outboxAntes = ((await (await api(ctx, "/api/dev/wa-mock/outbox")).json()).outbox ?? []).length;
  await page.getByTestId("pedido-1").getByRole("button", { name: "Confirmado" }).click();
  await page.getByRole("status").filter({ hasText: "se le avisó al cliente" }).waitFor({ timeout: 15000 });
  ok("pasa a «Confirmados» y avisa por WhatsApp", (await page.getByRole("region", { name: "Confirmados" }).getByTestId("pedido-1").count()) === 1);
  const outbox = (await (await api(ctx, "/api/dev/wa-mock/outbox")).json()).outbox ?? [];
  ok("el cliente recibió «tu pedido #1 quedó confirmado»", outbox.length === outboxAntes + 1 && JSON.stringify(outbox.at(-1)).includes("pedido #1 qued"), JSON.stringify(outbox.at(-1)).slice(0, 200));
  await page.getByTestId("pedido-1").getByRole("button", { name: "En preparación" }).click();
  await page.getByRole("region", { name: "En preparación" }).getByTestId("pedido-1").waitFor();
  await page.getByTestId("pedido-1").getByRole("button", { name: "En camino" }).click();
  await page.getByRole("region", { name: "En camino / Listos" }).getByTestId("pedido-1").waitFor();
  ok("delivery: En preparación → En camino", true);
  await page.getByTestId("pedido-2").getByRole("button", { name: "Confirmado" }).click();
  await page.getByRole("region", { name: "Confirmados" }).getByTestId("pedido-2").waitFor();
  await page.getByTestId("pedido-2").getByRole("button", { name: "En preparación" }).click();
  await page.getByRole("region", { name: "En preparación" }).getByTestId("pedido-2").waitFor();
  ok("recojo: el siguiente paso es «Listo para recoger»", (await page.getByTestId("pedido-2").getByRole("button", { name: "Listo para recoger" }).count()) === 1);
  await page.getByTestId("pedido-1").getByRole("button", { name: "Marcar pagado" }).click();
  await page.getByTestId("pedido-1").getByText("Pagado ✓").waitFor();
  ok("marcar pagado", true);
  await page.screenshot({ path: ".tmp/pedidos-2-tablero.png" });
  r = await api(ctx, `/api/pedidos/${(await (await api(ctx, "/api/pedidos")).json()).pedidos.find((p) => p.numero === 1).id}`, { method: "PATCH", data: { estado: "confirmado" } });
  ok("no se puede volver atrás (409)", r.status() === 409, String(r.status()));

  console.log("\n== Permisos ==");
  const M = { name: `Cocina ${S}`, email: `cocina-${S}@mdfk.test`, password: `temporal-${S}` };
  await api(ctx, "/api/settings/team", { method: "POST", data: M });
  const m = await browser.newContext();
  await api(m, "/api/auth/sign-in/email", { method: "POST", data: M });
  ok("un miembro ve el tablero", (await api(m, "/api/pedidos")).ok());
  const brownie = (await (await api(ctx, "/api/menu")).json()).productos.find((p) => p.nombre === "Brownie");
  r = await api(m, `/api/menu/${brownie.id}`, { method: "PATCH", data: { disponible: true } });
  ok("un miembro puede marcar disponible/agotado", r.ok(), String(r.status()));
  r = await api(m, `/api/menu/${brownie.id}`, { method: "PATCH", data: { precioCents: 100 } });
  ok("…pero no cambiar precios (403)", r.status() === 403, String(r.status()));
  r = await api(m, "/api/menu", { method: "POST", data: { nombre: "X", precioCents: 100 } });
  ok("…ni agregar productos (403)", r.status() === 403, String(r.status()));

  console.log("\n== Apagar el módulo ==");
  r = await api(ctx, "/api/settings/negocio", { method: "PUT", data: { tipo: "comida", agenda: false, pedidos: false } });
  ok("apagado", r.ok());
  ok("la API vuelve a no existir (404)", (await api(ctx, "/api/pedidos")).status() === 404);
  const p404 = await ctx.newPage();
  const resp = await p404.goto(`${BASE}/pedidos`);
  ok("la pantalla tampoco (404)", resp?.status() === 404, String(resp?.status()));
  await api(ctx, "/api/settings/negocio", { method: "PUT", data: { tipo: "comida", agenda: false, pedidos: true } });
  ok("los pedidos siguen ahí al volver a encender", (await (await api(ctx, "/api/pedidos")).json()).pedidos.length === 2);
  ok("sin errores de JS", errores.length === 0, errores.join(" | "));
} catch (err) {
  failures++;
  console.log(`  FALLA  excepción: ${err?.stack ?? err}`);
} finally {
  await browser.close();
}
console.log(failures === 0 ? "\nTodo verde." : `\n${failures} fallas.`);
process.exit(failures === 0 ? 0 : 1);
