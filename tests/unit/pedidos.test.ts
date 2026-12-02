import { describe, expect, it } from "vitest";
import {
  avisoDeEstado,
  calcularTotales,
  normalizar,
  siguienteEstado,
  transicionValida,
} from "@/lib/pedidos";
import { costoDeZona, encontrarProducto, type ProductoDto } from "@/server/pedidos";
import { HAMBURGUESERIA } from "@/server/seed/demo-hamburgueseria";

const menu: ProductoDto[] = [
  { id: "mi_1", nombre: "Clásica", descripcion: null, categoria: "Hamburguesas", precioCents: 1800, disponible: true, orden: 0 },
  { id: "mi_2", nombre: "Bravaza", descripcion: null, categoria: "Hamburguesas", precioCents: 2600, disponible: true, orden: 1 },
  { id: "mi_3", nombre: "Chicha morada 500 ml", descripcion: null, categoria: "Bebidas", precioCents: 800, disponible: true, orden: 2 },
];

describe("097 · toma de pedidos", () => {
  it("flujo: delivery sale «en camino», recojo queda «listo»", () => {
    expect(siguienteEstado("nuevo", "delivery")).toBe("confirmado");
    expect(siguienteEstado("en_preparacion", "delivery")).toBe("en_camino");
    expect(siguienteEstado("en_preparacion", "recojo")).toBe("listo");
    expect(siguienteEstado("en_camino", "delivery")).toBe("entregado");
    expect(siguienteEstado("entregado", "recojo")).toBeNull();
  });

  it("transiciones: solo hacia adelante; cancelar mientras siga abierto", () => {
    expect(transicionValida("nuevo", "en_preparacion", "recojo")).toBe(true); // puede saltar pasos
    expect(transicionValida("en_preparacion", "confirmado", "recojo")).toBe(false); // no hacia atrás
    expect(transicionValida("confirmado", "en_camino", "recojo")).toBe(false); // un recojo no sale en moto
    expect(transicionValida("confirmado", "listo", "delivery")).toBe(false);
    expect(transicionValida("en_camino", "cancelado", "delivery")).toBe(true);
    expect(transicionValida("entregado", "cancelado", "delivery")).toBe(false);
    expect(transicionValida("cancelado", "confirmado", "delivery")).toBe(false);
  });

  it("totales en centavos enteros", () => {
    expect(calcularTotales([{ precioUnitCents: 2600, cantidad: 2 }, { precioUnitCents: 800, cantidad: 2 }], 600)).toEqual({
      subtotalCents: 6800,
      deliveryCents: 600,
      totalCents: 7400,
    });
  });

  it("encuentra productos por nombre sin importar tildes ni mayúsculas", () => {
    expect(encontrarProducto(menu, { nombre: "clasica" })?.id).toBe("mi_1");
    expect(encontrarProducto(menu, { nombre: "BRAVAZA" })?.id).toBe("mi_2");
    expect(encontrarProducto(menu, { nombre: "chicha morada" })?.id).toBe("mi_3"); // «contiene»
    expect(encontrarProducto(menu, { nombre: "pizza" })).toBeNull();
    expect(encontrarProducto(menu, { productoId: "mi_2" })?.nombre).toBe("Bravaza");
  });

  it("zonas: sin zonas no cobra; con zonas, solo las que existen", () => {
    expect(costoDeZona([], "Ate")).toEqual({ ok: true, costoCents: 0, nombre: "Ate" });
    const zonas = [{ id: "z1", nombre: "Santiago de Surco", costoCents: 600 }, { id: "z2", nombre: "La Molina", costoCents: 900 }];
    expect(costoDeZona(zonas, "surco")).toEqual({ ok: true, costoCents: 600, nombre: "Santiago de Surco" });
    expect(costoDeZona(zonas, "la molina")).toEqual({ ok: true, costoCents: 900, nombre: "La Molina" });
    expect(costoDeZona(zonas, "Ate")).toEqual({ ok: false });
  });

  it("avisos al cliente con su nombre y el número de pedido", () => {
    expect(avisoDeEstado("en_camino", { numero: 12, nombre: "Lucía Paredes" })).toBe(
      "¡Lucía, tu pedido #12 ya está en camino 🛵 Llega en unos minutos."
    );
    expect(avisoDeEstado("listo", { numero: 3, nombre: null })).toMatch(/^¡Hola, tu pedido #3 ya está listo/);
    expect(avisoDeEstado("en_preparacion", { numero: 1, nombre: "x" })).toBeNull();
    expect(normalizar("  Santiago   de SURCO ")).toBe("santiago de surco");
  });

  it("la demo Bravazo trae un menú cuyos pedidos cuadran con los montos de los clientes", () => {
    const p = HAMBURGUESERIA.pedidos!;
    const precio = new Map(p.menu.map((m) => [m.nombre, m.precioCents]));
    const zona = new Map(p.zonas.map((z) => [z.nombre, z.costoCents]));
    for (const e of p.ejemplos) {
      const sub = e.items.reduce((s, i) => s + precio.get(i.nombre)! * i.cantidad, 0);
      const total = sub + (e.entrega === "delivery" ? zona.get(e.zona!)! : 0);
      const contacto = HAMBURGUESERIA.contactos.find((c) => c.phone === e.phone)!;
      expect(total, contacto.name).toBe(contacto.montoCents);
    }
  });
});
