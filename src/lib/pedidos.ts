/**
 * 097 — Toma de pedidos: lo puro (estados, flujo, totales, avisos). Lo usan
 * la API, la pantalla Pedidos y las pruebas.
 */

export const ESTADOS_PEDIDO = [
  "nuevo",
  "confirmado",
  "en_preparacion",
  "en_camino",
  "listo",
  "entregado",
  "cancelado",
] as const;
export type EstadoPedido = (typeof ESTADOS_PEDIDO)[number];
export type Entrega = "delivery" | "recojo";

export const ETIQUETA_ESTADO: Record<EstadoPedido, string> = {
  nuevo: "Nuevo",
  confirmado: "Confirmado",
  en_preparacion: "En preparación",
  en_camino: "En camino",
  listo: "Listo para recoger",
  entregado: "Entregado",
  cancelado: "Cancelado",
};

/** Columnas del tablero, en orden. «En camino» y «Listo» comparten lugar. */
export const COLUMNAS_TABLERO: { clave: string; titulo: string; estados: EstadoPedido[] }[] = [
  { clave: "nuevo", titulo: "Nuevos", estados: ["nuevo"] },
  { clave: "confirmado", titulo: "Confirmados", estados: ["confirmado"] },
  { clave: "en_preparacion", titulo: "En preparación", estados: ["en_preparacion"] },
  { clave: "salida", titulo: "En camino / Listos", estados: ["en_camino", "listo"] },
  { clave: "entregado", titulo: "Entregados", estados: ["entregado"] },
];

/**
 * El siguiente paso de un pedido. Después de prepararse, un delivery sale
 * «en camino» y un recojo queda «listo para recoger».
 */
export function siguienteEstado(estado: EstadoPedido, entrega: Entrega): EstadoPedido | null {
  switch (estado) {
    case "nuevo":
      return "confirmado";
    case "confirmado":
      return "en_preparacion";
    case "en_preparacion":
      return entrega === "delivery" ? "en_camino" : "listo";
    case "en_camino":
    case "listo":
      return "entregado";
    default:
      return null;
  }
}

/** A qué estados se puede pasar a mano (avanzar, o cancelar si sigue abierto). */
export function transicionValida(desde: EstadoPedido, hacia: EstadoPedido, entrega: Entrega): boolean {
  if (desde === hacia) return false;
  if (hacia === "cancelado") return desde !== "entregado" && desde !== "cancelado";
  if (desde === "entregado" || desde === "cancelado") return false;
  if (hacia === "en_camino" && entrega !== "delivery") return false;
  if (hacia === "listo" && entrega !== "recojo") return false;
  const orden = (e: EstadoPedido) =>
    e === "en_camino" || e === "listo" ? 3 : ESTADOS_PEDIDO.indexOf(e);
  // Solo hacia adelante (se puede saltar pasos: un pedido simple va directo).
  return orden(hacia) > orden(desde);
}

export type LineaParaTotal = { precioUnitCents: number; cantidad: number };

export function calcularTotales(
  lineas: LineaParaTotal[],
  deliveryCents: number
): { subtotalCents: number; deliveryCents: number; totalCents: number } {
  const subtotalCents = lineas.reduce((s, l) => s + l.precioUnitCents * l.cantidad, 0);
  return { subtotalCents, deliveryCents, totalCents: subtotalCents + deliveryCents };
}

/** Para comparar nombres de zonas y productos: sin tildes, mayúsculas ni espacios de más. */
export function normalizar(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9ñ ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * El mensaje que recibe el cliente cuando el pedido cambia a ciertos estados.
 * `null` = ese cambio no avisa (el equipo ya está conversando o no hace falta).
 */
export function avisoDeEstado(
  estado: EstadoPedido,
  datos: { numero: number; nombre: string | null }
): string | null {
  const hola = datos.nombre?.trim() ? `¡${datos.nombre.trim().split(/\s+/)[0]}` : "¡Hola";
  switch (estado) {
    case "confirmado":
      return `${hola}, tu pedido #${datos.numero} quedó confirmado ✅ Ya lo estamos preparando.`;
    case "en_camino":
      return `${hola}, tu pedido #${datos.numero} ya está en camino 🛵 Llega en unos minutos.`;
    case "listo":
      return `${hola}, tu pedido #${datos.numero} ya está listo para recoger 🙌`;
    case "entregado":
      return `¡Gracias por tu pedido #${datos.numero}! Que lo disfrutes 😋`;
    default:
      return null;
  }
}
