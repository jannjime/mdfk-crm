import { and, asc, count, eq, max } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { cuentaComoAnuncio, titularDeOrigen } from "@/lib/anuncios";
import { CHANNEL_LABEL, type Channel } from "@/lib/channels";
import { DEFAULT_TIMEZONE } from "@/server/agenda/settings";
import { businessTimezone } from "@/server/analytics/period";
import { effectiveSource, SOURCE_LABELS } from "@/server/contact-source";
import { crearXlsx, type Celda } from "@/lib/xlsx";

/**
 * 088 — Todos los clientes en un Excel: para estudios, promociones o llevar
 * la base a otra herramienta. Una fila por contacto (archivados incluidos,
 * marcados), con su etapa, monto, origen, anuncio, actividad y cada campo de
 * la ficha en su propia columna. Las conversaciones del Laboratorio no
 * cuentan.
 */

const PRIORIDAD: Record<string, string> = { alta: "Alta", media: "Media", baja: "Baja" };

/** Fecha y hora en la zona del negocio, legible y ordenable: 2026-12-01 15:04. */
export function fechaLocal(d: Date | null | undefined, tz = DEFAULT_TIMEZONE): string | null {
  if (!d) return null;
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(d)
      .map((x) => [x.type, x.value])
  );
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

/** Un valor de la ficha como texto de celda (listas unidas, objetos en JSON). */
export function valorDeFicha(v: unknown): Celda {
  if (v === null || v === undefined) return null;
  if (typeof v === "number") return v;
  if (typeof v === "string") return v;
  if (typeof v === "boolean") return v ? "Sí" : "No";
  if (Array.isArray(v)) return v.map((x) => (typeof x === "object" ? JSON.stringify(x) : String(x))).join(", ");
  return JSON.stringify(v);
}

export const COLUMNAS_FIJAS = [
  "Nombre",
  "Teléfono",
  "Canal",
  "Etapa",
  "Monto",
  "Moneda",
  "Prioridad",
  "Origen",
  "Anuncio de origen",
  "Mensajes del cliente",
  "Primer contacto",
  "Último mensaje del cliente",
  "Notas",
  "Sin agente",
  "Archivado",
] as const;

export async function exportarClientes(organizationId: string): Promise<{
  archivo: Uint8Array<ArrayBuffer>;
  total: number;
}> {
  const db = getDb();
  const tz = await businessTimezone(organizationId);

  const [contactos, leads, anuncios, actividad] = await Promise.all([
    db
      .select()
      .from(schema.contact)
      .where(scoped(schema.contact.organizationId, organizationId))
      .orderBy(asc(schema.contact.createdAt)),
    db
      .select({
        contactId: schema.lead.contactId,
        etapa: schema.pipelineStage.name,
        amountCents: schema.lead.amountCents,
        currency: schema.lead.currency,
        priority: schema.lead.priority,
      })
      .from(schema.lead)
      .innerJoin(schema.pipelineStage, eq(schema.pipelineStage.id, schema.lead.stageId))
      .where(scoped(schema.lead.organizationId, organizationId)),
    db
      .select({
        contactId: schema.adAttribution.contactId,
        sourceType: schema.adAttribution.sourceType,
        headline: schema.adAttribution.headline,
        createdAt: schema.adAttribution.createdAt,
      })
      .from(schema.adAttribution)
      .where(scoped(schema.adAttribution.organizationId, organizationId))
      .orderBy(asc(schema.adAttribution.createdAt), asc(schema.adAttribution.id)),
    db
      .select({
        contactId: schema.conversation.contactId,
        mensajes: count(schema.message.id),
        ultimo: max(schema.conversation.lastInboundAt),
      })
      .from(schema.conversation)
      .leftJoin(
        schema.message,
        and(
          eq(schema.message.conversationId, schema.conversation.id),
          eq(schema.message.direction, "in")
        )
      )
      .where(
        scoped(
          schema.conversation.organizationId,
          organizationId,
          eq(schema.conversation.isTest, false)
        )
      )
      .groupBy(schema.conversation.contactId),
  ]);

  const leadDe = new Map(leads.map((l) => [l.contactId, l]));
  const anuncioDe = new Map<string, (typeof anuncios)[number]>();
  for (const a of anuncios) if (a.contactId && !anuncioDe.has(a.contactId)) anuncioDe.set(a.contactId, a);
  const actividadDe = new Map(actividad.map((a) => [a.contactId, a]));

  // Cada clave de ficha en su propia columna, en el orden en que aparecen.
  const clavesFicha: string[] = [];
  const vistas = new Set<string>();
  for (const c of contactos) {
    for (const k of Object.keys((c.ficha as Record<string, unknown> | null) ?? {})) {
      if (!vistas.has(k)) {
        vistas.add(k);
        clavesFicha.push(k);
      }
    }
  }

  const filas: Celda[][] = contactos.map((c) => {
    const lead = leadDe.get(c.id);
    const anuncio = anuncioDe.get(c.id);
    const act = actividadDe.get(c.id);
    const origen = effectiveSource(c.source, cuentaComoAnuncio(anuncio ?? null));
    const ficha = (c.ficha as Record<string, unknown> | null) ?? {};
    return [
      c.name,
      c.phone ? `+${c.phone}` : null,
      CHANNEL_LABEL[c.channel as Channel] ?? c.channel,
      lead?.etapa ?? null,
      lead?.amountCents != null ? lead.amountCents / 100 : null,
      lead?.amountCents != null ? lead.currency : null,
      lead?.priority ? PRIORIDAD[lead.priority] ?? lead.priority : null,
      SOURCE_LABELS[origen.value as keyof typeof SOURCE_LABELS] ?? origen.value,
      anuncio ? titularDeOrigen(anuncio.headline, anuncio.sourceType) : null,
      act ? Number(act.mensajes) : 0,
      fechaLocal(c.createdAt, tz),
      fechaLocal(act?.ultimo ?? null, tz),
      c.notes,
      c.aiPaused ? "Sí" : "No",
      c.archivedAt ? "Sí" : "No",
      ...clavesFicha.map((k) => valorDeFicha(ficha[k])),
    ];
  });

  const archivo = crearXlsx({
    hoja: "Clientes",
    encabezados: [...COLUMNAS_FIJAS, ...clavesFicha.map((k) => `Ficha: ${k}`)],
    filas,
  });
  return { archivo, total: contactos.length };
}

/** Nombre del archivo: clientes-2026-12-01.xlsx */
export function nombreDeArchivo(ahora = new Date(), tz = DEFAULT_TIMEZONE): string {
  return `clientes-${fechaLocal(ahora, tz)!.slice(0, 10)}.xlsx`;
}

