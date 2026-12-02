/**
 * 097 — Si esta instancia toma pedidos. Como la agenda (015, 090): el código
 * viaja siempre y lo que decide si EXISTE para el usuario es una bandera. Se
 * enciende en Configuración → Tipo de negocio (`organization.metadata.negocio`)
 * o con `PEDIDOS=on` en el despliegue; lo elegido en pantalla manda.
 *
 * En `globalThis` porque Next empaqueta el arranque y las rutas por separado
 * (ver `server/agenda/flag.ts`).
 */
const ON = new Set(["on", "1", "true", "si", "sí", "yes"]);
const CLAVE = "__mdfkPedidosElegidos";

export function pedidosElegidos(): boolean | null {
  const v = (globalThis as Record<string, unknown>)[CLAVE];
  return typeof v === "boolean" ? v : null;
}

export function fijarPedidosElegidos(valor: boolean | null): void {
  (globalThis as Record<string, unknown>)[CLAVE] = valor;
}

export function pedidosEnabled(): boolean {
  return pedidosElegidos() ?? ON.has((process.env.PEDIDOS ?? "").trim().toLowerCase());
}

/** 404 y no 403: con el módulo apagado, la superficie no existe. */
export function pedidosApagados(): Response {
  return new Response(null, { status: 404 });
}
