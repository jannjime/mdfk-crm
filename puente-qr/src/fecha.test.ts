import { test } from "node:test";
import assert from "node:assert/strict";
import { bloqueDeFecha } from "./cerebro/prompt.ts";

test("103: el agente sabe que hoy es sábado de noche y que mañana es domingo", () => {
  // Sábado 5 de diciembre de 2026, 22:38 en Lima (03:38 UTC del domingo).
  const b = bloqueDeFecha("America/Lima", new Date("2026-12-06T03:38:00Z"));
  assert.match(b, /Hoy es sábado, 5 de diciembre de 2026, son las 22:38/);
  assert.match(b, /domingo, 6 de diciembre de 2026 = 2026-12-06 \(mañana\)/);
  assert.match(b, /sábado, 12 de diciembre de 2026 = 2026-12-12/);
});

test("103: una zona inválida no rompe el turno", () => {
  assert.match(bloqueDeFecha("Mars/Base", new Date("2026-12-06T03:38:00Z")), /America\/Lima/);
});
