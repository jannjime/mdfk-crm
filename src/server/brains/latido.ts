/**
 * 099 — «Sigo pensando»: el cerebro llama `/api/bot/typing` en cada vuelta
 * con la IA. En WhatsApp eso renueva el «escribiendo…»; aquí además se anota
 * la hora, en memoria del proceso, para que el Laboratorio y «Probar el
 * agente» no lean como silencio un turno largo (pedido con varias
 * herramientas) que sigue trabajando.
 */
const g = globalThis as typeof globalThis & { __mdfkLatidos?: Map<string, number> };
const latidos = (g.__mdfkLatidos ??= new Map());

export function anotarLatido(conversationId: string, ahora = Date.now()): void {
  latidos.set(conversationId, ahora);
  if (latidos.size > 5_000) {
    // Tope: se descartan los más viejos (un Map recorre en orden de inserción).
    for (const k of [...latidos.keys()].slice(0, 1_000)) latidos.delete(k);
  }
}

export function ultimoLatido(conversationId: string): number | null {
  return latidos.get(conversationId) ?? null;
}
