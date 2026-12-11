import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { escribirCandado, leerCandado, ocupadoPorOtro, soltarCandado, tomarCandado, VENCE_MS, yo } from "./candado.ts";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "candado-"));
const ruta = path.join(dir, "puente.lock");

test("107: el puente nuevo espera a que el viejo suelte la sesión", async () => {
  escribirCandado(ruta, "puente-viejo");
  assert.equal(ocupadoPorOtro(leerCandado(ruta), yo()), true);
  const avisos: string[] = [];
  let vueltas = 0;
  // El viejo recibe SIGTERM y suelta el candado a la 3.ª vuelta.
  const espero = await tomarCandado(ruta, (m) => avisos.push(m), async () => {
    vueltas++;
    if (vueltas === 3) soltarCandado(ruta, "puente-viejo");
  });
  assert.equal(espero, true);
  assert.equal(leerCandado(ruta)?.host, yo(), "ahora la sesión es del nuevo");
  assert.match(avisos[0] ?? "", /otro puente tiene la sesión/);
});

test("107: un candado sin latido (el viejo se cayó) no bloquea", async () => {
  fs.writeFileSync(ruta, JSON.stringify({ host: "puente-caido", t: Date.now() - VENCE_MS - 1 }));
  const espero = await tomarCandado(ruta, () => {}, async () => assert.fail("no debía esperar"));
  assert.equal(espero, false);
});

test("107: el mismo host no se espera a sí mismo, y solo suelta lo suyo", () => {
  escribirCandado(ruta, yo());
  assert.equal(ocupadoPorOtro(leerCandado(ruta), yo()), false);
  soltarCandado(ruta, "otro-host");
  assert.notEqual(leerCandado(ruta), null);
  soltarCandado(ruta);
  assert.equal(leerCandado(ruta), null);
});
