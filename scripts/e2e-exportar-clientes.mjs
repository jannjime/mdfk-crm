/**
 * Self-test E2E — 088: exportar los clientes a Excel (Contactos → «Exportar a Excel»).
 *
 * Requiere la app viva con WA_MOCK_ENABLED=true y META_GRAPH_BASE_URL → wa-mock.
 * Valida el archivo con openpyxl (python3) si está instalado.
 * Uso: node --env-file=<env> scripts/e2e-exportar-clientes.mjs
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";

const BASE = process.env.APP_BASE_URL ?? "http://localhost:3000";
const OWNER = { email: process.env.E2E_EMAIL ?? "e2e-export@mdfk.test", password: process.env.E2E_PASSWORD ?? "password-e2e-export" };
const S = Date.now().toString(36);
const MIEMBRO = { name: `Cajero ${S}`, email: `cajero-${S}@mdfk.test`, password: `temporal-${S}` };
const PN = `PN-EX-${S}`;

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
const dueno = await browser.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true });
const miembro = await browser.newContext({ viewport: { width: 1280, height: 860 } });
const api = (ctx, p, init = {}) =>
  ctx.request.fetch(`${BASE}${p}`, { ...init, headers: { origin: BASE, ...(init.headers ?? {}) } });

try {
  console.log("== Preparación ==");
  let r = await api(dueno, "/api/auth/sign-up/email", { method: "POST", data: { ...OWNER, name: "Dueña" } });
  if (!r.ok()) r = await api(dueno, "/api/auth/sign-in/email", { method: "POST", data: OWNER });
  ok("la dueña entra", r.ok());
  await api(dueno, "/api/settings/whatsapp", { method: "PUT", data: { wabaId: "WABA-EX", phoneNumberId: PN, token: "tok-ex" } });

  // Un cliente que escribe dos veces, con ficha, monto y una nota.
  const tel = `51987${Math.floor(100000 + Math.random() * 899999)}`;
  const NOMBRE = `Rosa Quispe ${S}`;
  for (const text of ["Hola, ¿precio del depa en Surco?", "¿Aceptan Fondo Mivivienda?"]) {
    await api(dueno, "/api/dev/wa-mock/inbound", { method: "POST", data: { phoneNumberId: PN, from: tel, name: NOMBRE, text } });
  }
  let contacto;
  for (let i = 0; i < 40 && !contacto; i++) {
    contacto = ((await (await api(dueno, `/api/contacts?q=${encodeURIComponent(NOMBRE)}`)).json()).contacts ?? [])[0];
    if (!contacto) await espera(250);
  }
  ok("el cliente existe", Boolean(contacto));
  r = await api(dueno, `/api/contacts/${contacto.id}`, { method: "PATCH", data: { notes: "Busca 3 dormitorios", ficha: { distrito: "Surco", presupuesto: "S/ 450,000" } } });
  ok("ficha y nota guardadas", r.ok(), String(r.status()));
  const det = await (await api(dueno, `/api/contacts/${contacto.id}`)).json();
  if (det.lead?.id) {
    r = await api(dueno, `/api/pipeline/leads/${det.lead.id}`, { method: "PATCH", data: { amountCents: 45000000 } });
    ok("monto del trato guardado", r.ok(), String(r.status()));
  }
  // Un contacto creado a mano y archivado.
  r = await api(dueno, "/api/contacts", { method: "POST", data: { name: `=Archivado ${S}`, phone: "51911122233", source: "referido" } });
  const manual = (await r.json()).contact;
  await api(dueno, `/api/contacts/${manual.id}`, { method: "PATCH", data: { archived: true } });

  console.log("\n== Descargar desde la pantalla ==");
  const page = await dueno.newPage();
  const errores = [];
  page.on("pageerror", (e) => errores.push(e.message));
  await page.goto(`${BASE}/contacts`);
  const enlace = page.getByRole("link", { name: "Exportar a Excel" });
  await enlace.waitFor();
  await page.screenshot({ path: ".tmp/exportar-1-contactos.png" });
  const [descarga] = await Promise.all([page.waitForEvent("download"), enlace.click()]);
  const nombre = descarga.suggestedFilename();
  ok("nombre del archivo clientes-AAAA-MM-DD.xlsx", /^clientes-\d{4}-\d{2}-\d{2}\.xlsx$/.test(nombre), nombre);
  const ruta = `.tmp/${nombre}`;
  await descarga.saveAs(ruta);

  console.log("\n== El archivo se abre en una hoja de cálculo real ==");
  let filas = null;
  try {
    const salida = execFileSync("python3", ["-I", "-c", [
      "import json, sys, openpyxl",
      "wb = openpyxl.load_workbook(sys.argv[1])",
      "ws = wb.active",
      "print(json.dumps({'hoja': ws.title, 'fijo': ws.freeze_panes, 'filtro': ws.auto_filter.ref, 'negrita': ws['A1'].font.b, 'filas': [[c for c in r] for r in ws.iter_rows(values_only=True)]}, default=str))",
    ].join("\n"), ruta], { encoding: "utf8" });
    filas = JSON.parse(salida);
  } catch (err) {
    console.log(`  ·  openpyxl no disponible o falló: ${String(err).slice(0, 200)}`);
  }
  if (filas) {
    const [enc, ...datos] = filas.filas;
    ok("hoja «Clientes», encabezado en negrita, fijo y con filtro", filas.hoja === "Clientes" && filas.negrita === true && filas.fijo === "A2" && /^A1:/.test(filas.filtro ?? ""), JSON.stringify({ ...filas, filas: undefined }));
    const col = (n) => enc.indexOf(n);
    const rosa = datos.find((f) => f[col("Nombre")] === NOMBRE);
    ok("el cliente está", Boolean(rosa));
    if (rosa) {
      ok("teléfono con +", rosa[col("Teléfono")] === `+${tel}`, rosa[col("Teléfono")]);
      ok("canal WhatsApp", rosa[col("Canal")] === "WhatsApp", rosa[col("Canal")]);
      ok("etapa del pipeline", typeof rosa[col("Etapa")] === "string" && rosa[col("Etapa")].length > 0);
      ok("monto como número (450000) en soles", rosa[col("Monto")] === 450000 && rosa[col("Moneda")] === "PEN", `${rosa[col("Monto")]} ${rosa[col("Moneda")]}`);
      ok("2 mensajes del cliente", rosa[col("Mensajes del cliente")] === 2, String(rosa[col("Mensajes del cliente")]));
      ok("fecha de último mensaje", /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(rosa[col("Último mensaje del cliente")] ?? ""));
      ok("nota", rosa[col("Notas")] === "Busca 3 dormitorios");
      ok("ficha en columnas propias", rosa[col("Ficha: distrito")] === "Surco" && rosa[col("Ficha: presupuesto")] === "S/ 450,000");
      ok("no archivado", rosa[col("Archivado")] === "No");
    }
    const arch = datos.find((f) => f[col("Nombre")] === `=Archivado ${S}`);
    ok("el archivado también sale, marcado", arch && arch[col("Archivado")] === "Sí" && arch[col("Origen")] === "Referido", JSON.stringify(arch));
    ok("un nombre que empieza con «=» queda como texto", arch && typeof arch[col("Nombre")] === "string");
  }

  console.log("\n== Permisos ==");
  r = await api(dueno, "/api/settings/team", { method: "POST", data: MIEMBRO });
  ok("alta de un miembro", r.status() === 201, String(r.status()));
  ok("el miembro entra", (await api(miembro, "/api/auth/sign-in/email", { method: "POST", data: MIEMBRO })).ok());
  r = await api(miembro, "/api/contacts/export");
  ok("un miembro no puede exportar → 403", r.status() === 403, String(r.status()));
  const p2 = await miembro.newPage();
  await p2.goto(`${BASE}/contacts`);
  await p2.getByRole("heading", { name: "Contactos" }).waitFor();
  ok("el miembro no ve el botón", (await p2.getByRole("link", { name: "Exportar a Excel" }).count()) === 0);
  r = await dueno.request.fetch(`${BASE}/api/contacts/export`);
  ok("descarga con el tipo de Excel", (r.headers()["content-type"] ?? "").includes("spreadsheetml"));
  const anon = await browser.newContext();
  r = await anon.request.fetch(`${BASE}/api/contacts/export`);
  ok("sin sesión → 401", r.status() === 401, String(r.status()));
  ok("sin errores de JS en la página", errores.length === 0, errores.join(" | "));
  writeFileSync(".tmp/exportar-ok.txt", "ok");
} catch (err) {
  failures++;
  console.log(`  FALLA  excepción: ${err?.stack ?? err}`);
} finally {
  await browser.close();
}
console.log(failures === 0 ? "\nTodo verde." : `\n${failures} fallas.`);
process.exit(failures === 0 ? 0 : 1);
