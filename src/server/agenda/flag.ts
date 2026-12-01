/**
 * 015 — Si esta instancia tiene agenda o no.
 *
 * Misma decisión que los canales opcionales (ADR-001): el código del motor
 * viaja siempre en main, y lo que decide si EXISTE para el usuario es una
 * variable de despliegue. Una instancia normal (sin `AGENDA`) no ve la agenda
 * por ningún lado: ni pantalla de Citas, ni pestaña de Ajustes, ni rutas, ni
 * instrucciones de agendar en el prompt del agente — ni se le piden
 * credenciales de nadie.
 *
 * Se hace así, y no con una rama, porque una rama tiene que mantenerse
 * compatible con main Y con las demás features opcionales, y su cadena de
 * migraciones diverge sin arreglo posible. La prueba está en el repo: la rama
 * `004-motor-agenda` quedó irrescatable en 26 días.
 *
 * La migración se aplica siempre: unas tablas vacías son inertes, y a cambio
 * todas las instancias comparten la misma estructura.
 *
 * No se llama `CHANNELS` porque agendar no es un canal: mezclar las dos
 * taxonomías haría que el contrato de capacidades por canal dejara de
 * significar lo que dice.
 */

/** Valores que cuentan como "encendida". Cualquier otra cosa, apagada. */
const ON_VALUES = new Set(["on", "1", "true", "si", "sí", "yes"]);

export function parseAgendaFlag(raw: string | undefined): boolean {
  return ON_VALUES.has((raw ?? "").trim().toLowerCase());
}

/**
 * Se lee de `process.env` directo, no por `getEnv()`, igual que
 * `isMockEnabled()` e `isAiConfiguredByEnv()`: preguntar si una feature existe no
 * puede depender de que TODO el entorno valide. Con `getEnv()`, un turno del
 * agente reventaba —en vez de degradar— solo por consultar la bandera.
 *
 * `AGENDA` sí está declarada en el esquema de `lib/env.ts`: ahí vive su
 * documentación y su tipo. Lo que no pasa por el validador es esta consulta.
 */
export function agendaEnabled(): boolean {
  const elegido = agendaElegida();
  return elegido ?? parseAgendaFlag(process.env.AGENDA);
}

/**
 * 090 — «Tipo de negocio»: el dueño enciende o apaga la agenda desde
 * Configuración, sin tocar el despliegue. Lo elegido se guarda en
 * `organization.metadata.negocio` y manda sobre `AGENDA`; si nunca se eligió
 * (`null`), sigue mandando la variable, así una instalación que actualiza no
 * cambia de comportamiento.
 *
 * Vive en `globalThis` y no en una variable del módulo: Next empaqueta el
 * arranque (`instrumentation`) y las rutas por separado, y cada paquete
 * tendría su propia copia. Una instancia es un negocio, así que hay un solo
 * valor por proceso. Lo carga el arranque y lo refresca quien lo guarda.
 */
const CLAVE_GLOBAL = "__mdfkAgendaElegida";

export function agendaElegida(): boolean | null {
  const v = (globalThis as Record<string, unknown>)[CLAVE_GLOBAL];
  return typeof v === "boolean" ? v : null;
}

export function fijarAgendaElegida(valor: boolean | null): void {
  (globalThis as Record<string, unknown>)[CLAVE_GLOBAL] = valor;
}

/**
 * Respuesta para una superficie de agenda apagada. 404 y no 403 a propósito:
 * si la agenda no está encendida, ese endpoint no existe en esta instancia —
 * no hay nada que revelar sobre él.
 */
export function agendaDisabledResponse(): Response {
  return new Response(null, { status: 404 });
}
