import { and, eq, or } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { normalizeMx } from "@/lib/meta/client";
import { publish } from "@/server/events/bus";
import {
  getOrCreateContactByIdentity,
  QR_IDENTITY_PREFIX,
  type ResolvedIdentity,
} from "@/server/inbox/identity";
import {
  getOrCreateConversation,
  ingestInboundMessage,
  serializeMessage,
  type MediaInput,
} from "@/server/inbox/ingest";
import { pausarIaPorRespuestaManual } from "@/server/inbox/pausa-manual";
import { estadoDeFila, guardarEstadoQr, marcarVistoQr, organizacionDeSesion } from "./conexion";
import { urlDeAdjunto } from "./puente";

/**
 * 080 — Entrada del canal de WhatsApp por QR.
 *
 * El puente manda tres clases de evento, todas con la `sesion` (la
 * organización dueña del número):
 *
 * - `mensaje`: lo que escribió un cliente. Entra por el MISMO núcleo de
 *   ingesta que los demás canales: contacto, conversación, idempotencia por
 *   id, bus de eventos y despacho al cerebro.
 * - `eco`: lo que alguien del negocio escribió desde el teléfono. Se guarda
 *   como saliente manual y pausa la IA, igual que el eco de coexistence de la
 *   API oficial: si una persona ya contestó, la IA no le pisa la respuesta.
 * - `estado`: la sesión cambió (QR nuevo, conectado, cerrada desde el teléfono).
 *
 * La normalización es pura (`normalizarEventoQr`) para poder probar sin base
 * qué se acepta y qué se descarta.
 */

export const QR_PREFIX = QR_IDENTITY_PREFIX;

const TIPOS = ["text", "image", "video", "audio", "document", "sticker"] as const;
type TipoQr = (typeof TIPOS)[number];

const adjunto = z.object({
  id: z.string().min(1).max(200),
  mime: z.string().max(200).nullish(),
  nombre: z.string().max(300).nullish(),
});

const mensaje = z.object({
  id: z.string().min(1).max(200),
  /**
   * El número del cliente (o del destinatario, en un eco), en dígitos. Null
   * solo en un eco a un `@lid` cuyo número el puente no conoce.
   */
  numero: z.string().min(5).max(32).nullish(),
  /** El `@lid` del chat (dígitos), si WhatsApp esconde el número tras uno. */
  lid: z.string().regex(/^\d{5,24}$/).nullish(),
  nombre: z.string().max(200).nullish(),
  /** Segundos desde epoch. */
  timestamp: z.union([z.number(), z.string()]),
  tipo: z.string().max(40),
  texto: z.string().max(65_536).nullish(),
  adjunto: adjunto.nullish(),
});

const evento = z.discriminatedUnion("tipo", [
  z.object({ sesion: z.string().min(1).max(200), tipo: z.literal("mensaje"), mensaje }),
  z.object({ sesion: z.string().min(1).max(200), tipo: z.literal("eco"), mensaje }),
  z.object({
    sesion: z.string().min(1).max(200),
    tipo: z.literal("estado"),
    estado: z.object({
      status: z.enum(["desconectado", "qr", "conectando", "conectado"]),
      phone: z.string().max(32).nullish(),
      name: z.string().max(200).nullish(),
    }),
  }),
]);

export type EventoQr = z.infer<typeof evento>;

/** El mensaje ya en la forma del núcleo. */
export type MensajeQr = {
  id: string;
  /** null: eco a un `@lid` sin número conocido (se resuelve por el `@lid`). */
  phone: string | null;
  lid: string | null;
  profileName: string | null;
  timestamp: string;
  type: TipoQr;
  text: string | null;
  adjunto: { id: string; mime: string | null; nombre: string | null } | null;
};

/** Pura: valida el evento. `null` = no es un evento del puente (se descarta con log). */
export function normalizarEventoQr(payload: unknown): EventoQr | null {
  const r = evento.safeParse(payload);
  return r.success ? r.data : null;
}

/** Pura: el mensaje del puente en la forma del núcleo; null si no tiene nada que guardar. */
export function normalizarMensajeQr(m: EventoQr & { tipo: "mensaje" | "eco" }): MensajeQr | null {
  const digitos = (m.mensaje.numero ?? "").replace(/\D/g, "");
  const lid = m.mensaje.lid ?? null;
  if (digitos.length < 5 && !lid) return null;
  // Un mensaje del cliente siempre trae a quién: sin número, su `@lid`.
  if (digitos.length < 5 && m.tipo === "mensaje") return null;
  const tipo: TipoQr = (TIPOS as readonly string[]).includes(m.mensaje.tipo)
    ? (m.mensaje.tipo as TipoQr)
    : "text";
  const texto = m.mensaje.texto?.trim() ? m.mensaje.texto : null;
  const adj = tipo !== "text" && m.mensaje.adjunto ? m.mensaje.adjunto : null;
  // Un texto vacío sin adjunto no le dice nada al equipo: se descarta.
  if (!texto && !adj) return null;
  const ts = Number(m.mensaje.timestamp);
  return {
    id: m.mensaje.id,
    phone: digitos.length >= 5 ? normalizeMx(digitos) : null,
    lid,
    profileName: m.mensaje.nombre?.trim() || null,
    timestamp: String(Number.isFinite(ts) && ts > 0 ? Math.floor(ts) : Math.floor(Date.now() / 1000)),
    // Un adjunto que no llegó se guarda como el texto que lo acompañaba.
    type: adj ? tipo : "text",
    text: texto,
    adjunto: adj
      ? { id: adj.id, mime: adj.mime ?? null, nombre: adj.nombre ?? null }
      : null,
  };
}

/**
 * La identidad del contacto: su número, en el espacio del canal QR. El
 * `@lid` va en `waUserId`: es lo que permite asignarle los ecos que el
 * teléfono manda solo con el `@lid`. Null si no hay número (eco sin resolver).
 */
export function identidadQr(m: MensajeQr): ResolvedIdentity | null {
  if (!m.phone) return null;
  return {
    identity: `${QR_PREFIX}${m.phone}`,
    channel: "whatsapp_qr",
    phone: m.phone,
    waUserId: m.lid ? `${LID_PREFIX}${m.lid}` : null,
    profileName: m.profileName,
  };
}

/** Cómo se guarda el `@lid` en `contact.wa_user_id`. */
export const LID_PREFIX = "lid:";

/** El adjunto, pendiente de bajar del puente (en segundo plano, como los demás). */
function mediaDelPuente(m: MensajeQr): MediaInput | null {
  if (!m.adjunto || m.type === "text") return null;
  const url = urlDeAdjunto(m.adjunto.id);
  if (!url) return null;
  return {
    kind: m.type,
    waMediaId: null,
    mimeType: m.adjunto.mime,
    fileName: m.adjunto.nombre,
    caption: m.text,
    payload: { sourceUrl: url, origen: "qr" },
    fetchStatus: "pending",
  };
}

/** El procesador de la fuente `whatsapp_qr` (lo llaman la ruta y el barrido). */
export async function processQrPayload(payload: unknown): Promise<void> {
  const evt = normalizarEventoQr(payload);
  if (!evt) {
    console.warn("[qr] evento del puente con forma desconocida: descartado");
    return;
  }
  const organizationId = evt.sesion;
  // La fila la crea el CRM al pedir el QR: sin ella, la sesión no es de nadie
  // aquí (un puente apuntado al CRM equivocado) y no se inventa organización.
  if (!(await organizacionDeSesion(organizationId))) {
    console.warn("[qr] evento de una sesión que esta instancia no conoce: descartado");
    return;
  }

  if (evt.tipo === "estado") {
    await guardarEstadoQr(organizationId, {
      status: estadoDeFila(evt.estado.status),
      phone: evt.estado.phone?.replace(/\D/g, "") || null,
      profileName: evt.estado.name ?? null,
    });
    return;
  }

  const m = normalizarMensajeQr(evt);
  if (!m) {
    console.warn(`[qr] mensaje ${evt.mensaje.id} sin contenido utilizable: descartado`);
    return;
  }
  await marcarVistoQr(organizationId);

  if (evt.tipo === "mensaje") {
    const identity = identidadQr(m);
    if (!identity) return; // normalizar ya lo impide; el tipo no lo sabe
    await ingestInboundMessage({
      organizationId,
      identity,
      waMessageId: `${QR_PREFIX}${m.id}`,
      type: m.type,
      text: m.adjunto ? null : m.text,
      timestamp: m.timestamp,
      media: mediaDelPuente(m),
      // 106 — Lo que llega atrasado (el puente estuvo desconectado y WhatsApp
      // lo entrega al volver) se guarda en la Bandeja sin despertar al agente:
      // quizá ya se contestó desde el celular, y una respuesta tardía a algo
      // viejo confunde más que ayuda. Lo atiende una persona.
      despertar: !esAtrasadoQr(m.timestamp),
    });
    return;
  }

  await ingestEcoQr(organizationId, m);
}

/**
 * Lo que el negocio escribió desde el teléfono: saliente manual que pausa la
 * IA. Idempotente por id, como todo lo demás. El puente NO manda como eco lo
 * que envió el CRM; y si llegara, el id repetido lo descarta.
 */
async function ingestEcoQr(organizationId: string, m: MensajeQr): Promise<void> {
  const db = getDb();
  const contact = await contactoDelEco(organizationId, m);
  if (!contact) {
    // Un eco a alguien que nunca escribió y cuyo número no se conoce: no se
    // inventa un contacto con el `@lid` por nombre (era el error de 080).
    console.warn(`[qr] eco ${m.id} a un @lid sin contacto conocido: descartado`);
    return;
  }
  const conversation = await getOrCreateConversation(organizationId, contact.id, {
    channel: "whatsapp_qr",
  });
  const at = new Date(Number(m.timestamp) * 1000);

  const inserted = await db
    .insert(schema.message)
    .values({
      id: newId("message"),
      organizationId,
      conversationId: conversation.id,
      waMessageId: `${QR_PREFIX}${m.id}`,
      direction: "out",
      type: m.adjunto ? m.type : "text",
      text: m.text ?? (m.adjunto ? null : ""),
      status: "sent",
      origin: "manual",
      waTimestamp: at,
    })
    .onConflictDoNothing({ target: [schema.message.waMessageId] })
    .returning();
  const message = inserted[0];
  if (!message) return; // duplicado

  await db
    .update(schema.conversation)
    .set({ lastMessageAt: at, updatedAt: new Date() })
    .where(eq(schema.conversation.id, conversation.id));

  await pausarIaPorRespuestaManual(organizationId, conversation.id, at);

  publish(organizationId, {
    type: "message.new",
    data: { conversationId: conversation.id, message: serializeMessage(message, null, null) },
  });
  publish(organizationId, {
    type: "conversation.updated",
    data: { conversation: { id: conversation.id } },
  });
}

/**
 * El contacto de un eco. Con número, el de siempre (o uno nuevo: el negocio
 * le escribió primero desde el teléfono). Sin número, el que ya escribió por
 * ese `@lid`.
 */
async function contactoDelEco(organizationId: string, m: MensajeQr) {
  const identity = identidadQr(m);
  if (identity) {
    const { contact } = await getOrCreateContactByIdentity(organizationId, {
      ...identity,
      // El nombre del eco es el del negocio, no el del cliente.
      profileName: null,
    });
    return contact;
  }
  if (!m.lid) return null;
  const rows = await getDb()
    .select()
    .from(schema.contact)
    .where(
      and(
        eq(schema.contact.organizationId, organizationId),
        eq(schema.contact.channel, "whatsapp_qr"),
        or(
          eq(schema.contact.waUserId, `${LID_PREFIX}${m.lid}`),
          eq(schema.contact.waIdentity, `${QR_PREFIX}${m.lid}`)
        )
      )
    )
    .limit(1);
  return rows[0] ?? null;
}

/** 106 — Cuánto atraso aguanta un mensaje por QR para que el agente lo conteste solo. */
export const ATRASO_MAXIMO_QR_MS = 30 * 60 * 1000;

export function esAtrasadoQr(timestamp: string, ahoraMs = Date.now()): boolean {
  const ts = Number(timestamp) * 1000;
  return Number.isFinite(ts) && ts > 0 && ahoraMs - ts > ATRASO_MAXIMO_QR_MS;
}
