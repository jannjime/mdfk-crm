import { test } from "node:test";
import assert from "node:assert/strict";
import { aceptarEntrada, esIlegible, extraerContenido } from "./mensajes.ts";

const ahora = Date.parse("2026-12-11T16:00:00Z");
const hace = (min: number) => (ahora - min * 60_000) / 1000;

test("106: lo que llegó con el puente desconectado (append) entra si es reciente", () => {
  assert.equal(aceptarEntrada("notify", false, hace(0), ahora), true);
  assert.equal(aceptarEntrada("append", false, hace(5), ahora), true, "llegó durante un reinicio");
  assert.equal(aceptarEntrada("append", false, hace(23 * 60), ahora), true);
  assert.equal(aceptarEntrada("append", false, hace(25 * 60), ahora), false, "historial viejo: fuera");
  assert.equal(aceptarEntrada("append", true, hace(60 * 24 * 7), ahora), true, "lo escrito desde el teléfono, como siempre");
  assert.equal(aceptarEntrada("otro", false, hace(0), ahora), false);
});

test("106: un mensaje que WhatsApp no dejó descifrar se reconoce (y no se confunde con nada)", () => {
  assert.equal(esIlegible({ message: null, messageStubType: 2 }), true);
  assert.equal(esIlegible({ message: { conversation: "hola" }, messageStubType: null }), false);
  assert.equal(esIlegible({ message: null, messageStubType: null }), false);
  assert.equal(extraerContenido(null), null, "sin esto se perdía en silencio");
});
