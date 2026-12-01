import { describe, expect, it } from "vitest";
import { ATAJO_RE } from "@/lib/respuestas-rapidas";
import { rubroDe } from "@/lib/rubros";
import { DEMOS, demoParaTipo, FERRETERIA } from "@/server/seed/demo";
import { HAMBURGUESERIA } from "@/server/seed/demo-hamburgueseria";

describe("091 · demo de comida rápida (Bravazo Burger)", () => {
  it("el tipo de negocio elige la demo: comida → hamburguesería; lo demás → ferretería", () => {
    expect(demoParaTipo("comida")).toBe("hamburgueseria");
    expect(demoParaTipo("salud")).toBe("ferreteria");
    expect(demoParaTipo(null)).toBe("ferreteria");
    expect(DEMOS.hamburgueseria).toBe(HAMBURGUESERIA);
    expect(DEMOS.ferreteria).toBe(FERRETERIA);
  });

  it("usa las etapas del rubro comida y cada cliente cae en una de ellas", () => {
    const comida = rubroDe("comida")!.plantilla!;
    const todas = [...comida.etapas, comida.etapaGanada, comida.etapaPerdida];
    expect(HAMBURGUESERIA.etapas?.abiertas).toEqual(comida.etapas);
    for (const c of HAMBURGUESERIA.contactos) expect(todas).toContain(c.stage);
    // Hay pedidos en varias etapas: la demo se ve viva en el pipeline.
    expect(new Set(HAMBURGUESERIA.contactos.map((c) => c.stage)).size).toBeGreaterThanOrEqual(5);
  });

  it("todo en soles y sin datos por completar: el agente puede vender en la demo", () => {
    expect(HAMBURGUESERIA.moneda).toBe("PEN");
    const textos = [
      ...HAMBURGUESERIA.kb.map((k) => `${k.question ?? ""} ${k.answer ?? ""} ${k.content ?? ""}`),
      ...HAMBURGUESERIA.respuestas.map((r) => r.texto),
      HAMBURGUESERIA.agente.greeting,
    ].join("\n");
    expect(textos).not.toMatch(/COMPLETAR/);
    expect(textos).not.toMatch(/MXN/);
    expect(textos).toMatch(/S\/ 18/);
  });

  it("deja un hueco a propósito (vegetariano) para que el Laboratorio lo encuentre", () => {
    const kb = HAMBURGUESERIA.kb.map((k) => `${k.question} ${k.answer} ${k.content}`).join(" ");
    expect(kb).not.toMatch(/vegetarian/i);
    const rojo = HAMBURGUESERIA.laboratorio.casos.find((c) => c.veredicto === "rojo");
    expect(JSON.stringify(rojo)).toMatch(/vegetarian/i);
  });

  it("los montos de los pedidos cuadran con la carta", () => {
    const monto = (nombre: string) => HAMBURGUESERIA.contactos.find((c) => c.name === nombre)?.montoCents;
    expect(monto("Lucía Paredes")).toBe((26 + 8) * 2 * 100 + 600); // 2 combos Bravaza + delivery Surco
    expect(monto("Diego Ramírez")).toBe((18 + 8) * 100); // Clásica + chicha
    expect(monto("Carlos Torres")).toBe((79 + 6) * 100); // combo familiar + delivery Miraflores
    expect(monto("Valeria Chávez")).toBe((26 + 4) * 100); // Bravaza + tocino
  });

  it("atajos válidos y teléfonos únicos entre todas las demos", () => {
    for (const r of HAMBURGUESERIA.respuestas) expect(ATAJO_RE.test(r.atajo)).toBe(true);
    const tels = Object.values(DEMOS).flatMap((d) => d.contactos.map((c) => c.phone));
    expect(new Set(tels).size).toBe(tels.length);
    for (const c of HAMBURGUESERIA.contactos) expect(c.phone).toMatch(/^51\d{9}$/);
  });
});
