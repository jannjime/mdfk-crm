import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { rubroDe, type ClaveRubro } from "@/lib/rubros";
import { agendaElegida, fijarAgendaElegida, parseAgendaFlag } from "@/server/agenda/flag";
import { fijarPedidosElegidos, pedidosElegidos, pedidosEnabled } from "@/server/pedidos/flag";

/**
 * 090 — Tipo de negocio: qué rubro es esta instancia y qué módulos usa.
 *
 * Se guarda en `organization.metadata.negocio` (el mismo JSON que la marca).
 * `agenda: null` = nunca se eligió: manda la variable `AGENDA` del despliegue,
 * así una instalación que actualiza sigue igual hasta que el dueño elija.
 */
export type Negocio = {
  tipo: ClaveRubro | null;
  agenda: boolean | null;
  /** 097 — Toma de pedidos. `null` = nunca se eligió (manda `PEDIDOS`). */
  pedidos: boolean | null;
};

const VACIO: Negocio = { tipo: null, agenda: null, pedidos: null };

function leerMetadata(raw: string | null): Record<string, unknown> {
  if (!raw) return {};
  try {
    const v = JSON.parse(raw) as unknown;
    return typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function normalizarNegocio(v: unknown): Negocio {
  if (typeof v !== "object" || v === null) return VACIO;
  const o = v as Record<string, unknown>;
  const tipo = typeof o.tipo === "string" && rubroDe(o.tipo) ? (o.tipo as ClaveRubro) : null;
  const agenda = typeof o.agenda === "boolean" ? o.agenda : null;
  const pedidos = typeof o.pedidos === "boolean" ? o.pedidos : null;
  return { tipo, agenda, pedidos };
}

async function filaDeOrganizacion(organizationId?: string | null) {
  const db = getDb();
  const q = db
    .select({ id: schema.organization.id, metadata: schema.organization.metadata })
    .from(schema.organization);
  const rows = organizationId
    ? await q.where(eq(schema.organization.id, organizationId)).limit(1)
    : await q.limit(1);
  return rows[0] ?? null;
}

export async function getNegocio(organizationId?: string | null): Promise<Negocio> {
  const fila = await filaDeOrganizacion(organizationId);
  return normalizarNegocio(leerMetadata(fila?.metadata ?? null).negocio);
}

export async function saveNegocio(organizationId: string, negocio: Negocio): Promise<void> {
  const fila = await filaDeOrganizacion(organizationId);
  if (!fila) return;
  const meta = leerMetadata(fila.metadata);
  meta.negocio = normalizarNegocio(negocio);
  await getDb()
    .update(schema.organization)
    .set({ metadata: JSON.stringify(meta) })
    .where(eq(schema.organization.id, organizationId));
  fijarAgendaElegida(negocio.agenda);
  fijarPedidosElegidos(negocio.pedidos);
}

/** Al arrancar: la agenda elegida en pantalla, si la hay. Nunca tumba el arranque. */
export async function cargarNegocioAlArrancar(): Promise<void> {
  try {
    const n = await getNegocio();
    fijarAgendaElegida(n.agenda);
    fijarPedidosElegidos(n.pedidos);
  } catch (err) {
    console.error("[boot] no se pudo leer el tipo de negocio:", err instanceof Error ? err.message : err);
  }
}

/** Para la pantalla: qué está encendido ahora y de dónde sale. */
export function estadoAgenda(): { encendida: boolean; origen: "pantalla" | "despliegue" } {
  const elegida = agendaElegida();
  return elegida === null
    ? { encendida: parseAgendaFlag(process.env.AGENDA), origen: "despliegue" }
    : { encendida: elegida, origen: "pantalla" };
}

/** 097 — Para la pantalla: ¿toma pedidos? y de dónde sale. */
export function estadoPedidos(): { encendida: boolean; origen: "pantalla" | "despliegue" } {
  return { encendida: pedidosEnabled(), origen: pedidosElegidos() === null ? "despliegue" : "pantalla" };
}
