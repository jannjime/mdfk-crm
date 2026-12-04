import { describe, expect, it } from "vitest";
import { nombreDeLaInstancia } from "@/server/branding";

describe("102 — BRAND_NAME bautiza la instancia (CRM VENTA)", () => {
  it("usa BRAND_NAME hasta que el negocio guarde el suyo", () => {
    expect(nombreDeLaInstancia({ BRAND_NAME: "CRM VENTA" })).toBe("CRM VENTA");
    expect(nombreDeLaInstancia({ BRAND_NAME: "  " })).toBe("MDFK CRM");
    expect(nombreDeLaInstancia({})).toBe("MDFK CRM");
  });
});
