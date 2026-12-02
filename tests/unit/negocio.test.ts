import { afterEach, describe, expect, it } from "vitest";
import { agendaElegida, agendaEnabled, fijarAgendaElegida } from "@/server/agenda/flag";
import { estadoAgenda, normalizarNegocio } from "@/server/negocio";
import { settingsSections } from "@/lib/nav";

const AGENDA_ORIGINAL = process.env.AGENDA;
afterEach(() => {
  fijarAgendaElegida(null);
  if (AGENDA_ORIGINAL === undefined) delete process.env.AGENDA;
  else process.env.AGENDA = AGENDA_ORIGINAL;
});

describe("090 · tipo de negocio", () => {
  it("sin elegir nada, manda la variable AGENDA (una instalación que actualiza no cambia)", () => {
    process.env.AGENDA = "on";
    expect(agendaElegida()).toBeNull();
    expect(agendaEnabled()).toBe(true);
    expect(estadoAgenda()).toEqual({ encendida: true, origen: "despliegue" });
    delete process.env.AGENDA;
    expect(agendaEnabled()).toBe(false);
  });

  it("lo elegido en pantalla manda sobre la variable, en los dos sentidos", () => {
    process.env.AGENDA = "on";
    fijarAgendaElegida(false);
    expect(agendaEnabled()).toBe(false);
    expect(estadoAgenda()).toEqual({ encendida: false, origen: "pantalla" });
    delete process.env.AGENDA;
    fijarAgendaElegida(true);
    expect(agendaEnabled()).toBe(true);
  });

  it("normaliza lo guardado: rubros desconocidos y basura caen a «sin elegir»", () => {
    expect(normalizarNegocio({ tipo: "comida", agenda: false, pedidos: true })).toEqual({ tipo: "comida", agenda: false, pedidos: true });
    expect(normalizarNegocio({ tipo: "nave-espacial", agenda: "si" })).toEqual({ tipo: null, agenda: null, pedidos: null });
    expect(normalizarNegocio(null)).toEqual({ tipo: null, agenda: null, pedidos: null });
  });

  it("«Tipo de negocio» solo aparece para quien configura", () => {
    const links = (configura: boolean) =>
      settingsSections({ configura }).flatMap((s) => s.links.map((l) => l.href));
    expect(links(true)).toContain("/settings/negocio");
    expect(links(false)).not.toContain("/settings/negocio");
  });
});
