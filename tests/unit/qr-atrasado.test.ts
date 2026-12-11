import { describe, expect, it } from "vitest";
import { esAtrasadoQr } from "@/server/whatsapp-qr/ingest";

describe("106 — mensajes por QR que llegan atrasados", () => {
  const ahora = Date.parse("2026-12-11T16:00:00Z");
  const hace = (min: number) => String((ahora - min * 60_000) / 1000);
  it("lo reciente despierta al agente", () => {
    expect(esAtrasadoQr(hace(0), ahora)).toBe(false);
    expect(esAtrasadoQr(hace(29), ahora)).toBe(false);
  });
  it("lo que llega con más de 30 min de atraso va a la Bandeja sin el agente", () => {
    expect(esAtrasadoQr(hace(31), ahora)).toBe(true);
    expect(esAtrasadoQr(hace(60 * 5), ahora)).toBe(true);
  });
  it("una hora rara no frena al agente", () => {
    expect(esAtrasadoQr("abc", ahora)).toBe(false);
  });
});
