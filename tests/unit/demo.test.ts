import { describe, expect, it } from "vitest";
import { ahoraEnZona, configDemo, tocaLimpiar } from "@/server/demo";
import { nombreDeLaInstancia } from "@/server/branding";

describe("102 — modo demo CRM VENTA", () => {
  it("solo se activa con correo y clave de 8+", () => {
    expect(configDemo({})).toBeNull();
    expect(configDemo({ DEMO_EMAIL: "demo@x.pe", DEMO_PASSWORD: "corta" })).toBeNull();
    expect(configDemo({ DEMO_EMAIL: "Demo@X.pe", DEMO_PASSWORD: "demo12345" })).toEqual({
      email: "demo@x.pe",
      password: "demo12345",
      hora: 4,
      zona: "America/Lima",
    });
    expect(configDemo({ DEMO_EMAIL: "d@x.pe", DEMO_PASSWORD: "demo12345", DEMO_LIMPIEZA_HORA: "99" })?.hora).toBe(4);
  });

  it("limpia una vez al día, a la hora de Lima", () => {
    const c = configDemo({ DEMO_EMAIL: "d@x.pe", DEMO_PASSWORD: "demo12345", DEMO_LIMPIEZA_HORA: "4" })!;
    const a4Lima = new Date("2026-12-04T09:10:00Z"); // 04:10 en Lima (UTC-5)
    expect(ahoraEnZona("America/Lima", a4Lima)).toEqual({ dia: "2026-12-04", hora: 4 });
    expect(tocaLimpiar(c, null, a4Lima)).toBe("2026-12-04");
    expect(tocaLimpiar(c, "2026-12-04", a4Lima)).toBeNull();
    expect(tocaLimpiar(c, null, new Date("2026-12-04T15:00:00Z"))).toBeNull();
  });

  it("BRAND_NAME bautiza la instancia", () => {
    expect(nombreDeLaInstancia({ BRAND_NAME: "CRM VENTA" })).toBe("CRM VENTA");
    expect(nombreDeLaInstancia({})).toBe("MDFK CRM");
  });
});
