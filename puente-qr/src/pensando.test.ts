import { test } from "node:test";
import assert from "node:assert/strict";
import { permitidosDe, revisarSalida } from "./cerebro/guardas.ts";
import { subtotalesDelMenu, textoDelMenu } from "./cerebro/prompt.ts";
import type { Menu } from "./cerebro/crm-bot.ts";

const menu: Menu = {
  moneda: "PEN",
  productos: [
    { id: "a", nombre: "Bravaza", categoria: "Hamburguesas", descripcion: null, precio: "S/ 26.00" },
    { id: "b", nombre: "Gaseosa", categoria: "Bebidas", descripcion: null, precio: "S/ 5.50" },
  ],
  agotados: [],
  zonas: [{ nombre: "Surco", costo: "S/ 8.00" }],
};

test("099: el resumen puede decir precio × cantidad sin que lo bloquee el filtro", () => {
  const permitidos = permitidosDe([textoDelMenu(menu), subtotalesDelMenu(menu)].join("\n"));
  assert.ok(revisarSalida("2 Bravazas: S/ 52.00 y 2 gaseosas: S/ 11", permitidos).ok);
  assert.ok(revisarSalida("Delivery a Surco: S/ 8", permitidos).ok);
  // Una cifra que no sale del menú sigue bloqueada.
  assert.ok(!revisarSalida("Te lo dejo en S/ 40", permitidos).ok);
});
