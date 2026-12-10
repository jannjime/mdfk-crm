import { describe, expect, it } from "vitest";
import { claveDeEspera, hayEsperaSinOcultar } from "@/lib/esperando";

describe("105 — «Ocultar» el cintillo de clientes esperando", () => {
  const ana = { id: "cv_ana", desde: "2026-12-10T20:00:00.000Z" };
  const beto = { id: "cv_beto", desde: "2026-12-10T20:05:00.000Z" };

  it("oculto: quienes esperaban al ocultar ya no lo muestran", () => {
    expect(hayEsperaSinOcultar([ana], new Set([claveDeEspera(ana)]))).toBe(false);
  });
  it("vuelve con alguien nuevo", () => {
    expect(hayEsperaSinOcultar([ana, beto], new Set([claveDeEspera(ana)]))).toBe(true);
  });
  it("vuelve si el mismo cliente empieza otra espera", () => {
    const anaOtraVez = { ...ana, desde: "2026-12-10T22:00:00.000Z" };
    expect(hayEsperaSinOcultar([anaOtraVez], new Set([claveDeEspera(ana)]))).toBe(true);
  });
});
