import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import {
  claveDePregunta,
  esElMismoTelefono,
  normalizarTelefono,
  textoDelAviso,
  type PreguntaDto,
} from "@/lib/preguntas";
import type { NotaDto } from "@/lib/notas";
import { publish } from "@/server/events/bus";
import { enviarPorPuente, urlDelPuente } from "@/server/whatsapp-qr/puente";
import { sendText } from "@/server/inbox/send";

/**
 * 085 — Preguntas sin respuesta.
 *
 * El agente registra lo que no supo contestar; el dueño se entera (en el CRM
 * y, si lo pidió, en su WhatsApp personal), responde una vez y la respuesta
 * queda como pregunta frecuente y le llega a quien esperaba.
 */

export class PreguntaError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
  }
}

type Registro = {
  organizationId: string;
  conversationId: string;
  pregunta: string;
  mensajeCliente: string | null;
};

/**
 * Registra (o suma a una igual que sigue pendiente) y avisa. Devuelve si la
 * pregunta es nueva. El aviso por WhatsApp sale solo la primera vez: una
 * pregunta repetida suma clientes, no mensajes al celular del dueño.
 */
export async function registrarPregunta(input: Registro): Promise<{ id: string; nueva: boolean }> {
  const db = getDb();
  const pregunta = input.pregunta.trim().slice(0, 500);
  const clave = claveDePregunta(pregunta);
  if (!clave) throw new PreguntaError(422, "vacia", "La pregunta está vacía");

  const [conv] = await db
    .select({ id: schema.conversation.id, isTest: schema.conversation.isTest })
    .from(schema.conversation)
    .where(
      scoped(
        schema.conversation.organizationId,
        input.organizationId,
        eq(schema.conversation.id, input.conversationId)
      )
    )
    .limit(1);
  if (!conv) throw new PreguntaError(404, "not_found", "Conversación no encontrada");

  // Una por clave pendiente (índice único parcial): dos clientes a la vez no
  // abren dos filas.
  const [creada] = await db
    .insert(schema.preguntaPendiente)
    .values({
      id: newId("preguntaPendiente"),
      organizationId: input.organizationId,
      pregunta,
      clave,
    })
    .onConflictDoNothing()
    .returning({ id: schema.preguntaPendiente.id });

  let id = creada?.id ?? null;
  if (!id) {
    const [existente] = await db
      .select({ id: schema.preguntaPendiente.id })
      .from(schema.preguntaPendiente)
      .where(
        scoped(
          schema.preguntaPendiente.organizationId,
          input.organizationId,
          eq(schema.preguntaPendiente.clave, clave),
          eq(schema.preguntaPendiente.estado, "pendiente")
        )
      )
      .limit(1);
    if (!existente) throw new PreguntaError(409, "carrera", "Reintenta");
    id = existente.id;
  }

  const [enlazada] = await db
    .insert(schema.preguntaConversacion)
    .values({
      id: newId("preguntaConversacion"),
      organizationId: input.organizationId,
      preguntaId: id,
      conversationId: input.conversationId,
      mensajeCliente: input.mensajeCliente?.slice(0, 1000) ?? null,
    })
    .onConflictDoNothing()
    .returning({ id: schema.preguntaConversacion.id });

  if (!creada && enlazada) {
    await db
      .update(schema.preguntaPendiente)
      .set({ veces: sql`${schema.preguntaPendiente.veces} + 1`, updatedAt: new Date() })
      .where(eq(schema.preguntaPendiente.id, id));
  }

  // La nota en el hilo: quien mire la conversación sabe que el cliente espera.
  if (enlazada) {
    const [nota] = await db
      .insert(schema.conversationNote)
      .values({
        id: newId("conversationNote"),
        organizationId: input.organizationId,
        conversationId: input.conversationId,
        authorUserId: null,
        texto: `La IA no supo responder: «${pregunta}». Quedó en Preguntas; al responderla, le llega a este cliente.`,
      })
      .returning();
    if (nota) {
      publish(input.organizationId, {
        type: "note.new",
        data: {
          conversationId: input.conversationId,
          note: {
            id: nota.id,
            conversationId: input.conversationId,
            texto: nota.texto,
            createdAt: nota.createdAt.toISOString(),
            autor: null,
            puedeBorrar: false,
          } satisfies NotaDto,
        },
      });
    }
  }

  publish(input.organizationId, { type: "pregunta.updated", data: { preguntaId: id } });

  if (creada && !conv.isTest) {
    await avisarAlDueno(input.organizationId, input.conversationId, pregunta, input.mensajeCliente);
  }
  return { id, nueva: Boolean(creada) };
}

/** Best-effort: un aviso que no sale jamás tumba el turno del agente. */
async function avisarAlDueno(
  organizationId: string,
  conversationId: string,
  pregunta: string,
  mensajeCliente: string | null
): Promise<void> {
  try {
    const ajustes = await leerAviso(organizationId);
    const tel = normalizarTelefono(ajustes.telefono);
    if (!ajustes.enabled || !tel || !urlDelPuente()) return;

    const db = getDb();
    const [org] = await db
      .select({ name: schema.organization.name })
      .from(schema.organization)
      .where(eq(schema.organization.id, organizationId))
      .limit(1);
    const [c] = await db
      .select({ name: schema.contact.name, phone: schema.contact.phone })
      .from(schema.conversation)
      .innerJoin(schema.contact, eq(schema.contact.id, schema.conversation.contactId))
      .where(eq(schema.conversation.id, conversationId))
      .limit(1);
    const base = (process.env.APP_BASE_URL ?? "").replace(/\/+$/, "");
    const contacto = [c?.name, c?.phone ? `+${c.phone.replace(/^\+/, "")}` : null].filter(Boolean).join(" · ");
    await enviarPorPuente(
      tel,
      textoDelAviso({
        negocio: org?.name ?? "Tu negocio",
        pregunta,
        mensajeCliente,
        contacto: contacto || null,
        url: `${base}/preguntas`,
      })
    );
  } catch (err) {
    console.warn("[preguntas] no se pudo avisar al dueño:", err instanceof Error ? err.message : err);
  }
}

export async function listarPreguntas(
  organizationId: string,
  estado: "pendiente" | "respondida" | "descartada" | "todas" = "pendiente"
): Promise<PreguntaDto[]> {
  const db = getDb();
  const filas = await db
    .select()
    .from(schema.preguntaPendiente)
    .where(
      estado === "todas"
        ? scoped(schema.preguntaPendiente.organizationId, organizationId)
        : scoped(
            schema.preguntaPendiente.organizationId,
            organizationId,
            eq(schema.preguntaPendiente.estado, estado)
          )
    )
    .orderBy(desc(schema.preguntaPendiente.veces), desc(schema.preguntaPendiente.updatedAt))
    .limit(200);
  if (!filas.length) return [];

  const enlaces = await db
    .select({
      preguntaId: schema.preguntaConversacion.preguntaId,
      conversationId: schema.preguntaConversacion.conversationId,
      mensajeCliente: schema.preguntaConversacion.mensajeCliente,
      createdAt: schema.preguntaConversacion.createdAt,
      enviadaAt: schema.preguntaConversacion.enviadaAt,
      name: schema.contact.name,
      phone: schema.contact.phone,
    })
    .from(schema.preguntaConversacion)
    .innerJoin(schema.conversation, eq(schema.conversation.id, schema.preguntaConversacion.conversationId))
    .innerJoin(schema.contact, eq(schema.contact.id, schema.conversation.contactId))
    .where(
      scoped(
        schema.preguntaConversacion.organizationId,
        organizationId,
        inArray(
          schema.preguntaConversacion.preguntaId,
          filas.map((f) => f.id)
        )
      )
    )
    .orderBy(desc(schema.preguntaConversacion.createdAt));

  return filas.map((f) => ({
    id: f.id,
    pregunta: f.pregunta,
    estado: f.estado,
    respuesta: f.respuesta,
    veces: f.veces,
    createdAt: f.createdAt.toISOString(),
    updatedAt: f.updatedAt.toISOString(),
    respondidaAt: f.respondidaAt?.toISOString() ?? null,
    conversaciones: enlaces
      .filter((e) => e.preguntaId === f.id)
      .map((e) => ({
        conversationId: e.conversationId,
        contacto: e.name || (e.phone ? `+${e.phone.replace(/^\+/, "")}` : "Cliente"),
        mensajeCliente: e.mensajeCliente,
        createdAt: e.createdAt.toISOString(),
        enviadaAt: e.enviadaAt?.toISOString() ?? null,
      })),
  }));
}

export async function contarPendientes(organizationId: string): Promise<number> {
  const [r] = await getDb()
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.preguntaPendiente)
    .where(
      scoped(
        schema.preguntaPendiente.organizationId,
        organizationId,
        eq(schema.preguntaPendiente.estado, "pendiente")
      )
    );
  return r?.n ?? 0;
}

async function leerPregunta(organizationId: string, id: string) {
  const [f] = await getDb()
    .select()
    .from(schema.preguntaPendiente)
    .where(
      scoped(schema.preguntaPendiente.organizationId, organizationId, eq(schema.preguntaPendiente.id, id))
    )
    .limit(1);
  if (!f) throw new PreguntaError(404, "not_found", "Pregunta no encontrada");
  return f;
}

/**
 * Responde una vez: la pregunta frecuente se crea (o se actualiza si ya se
 * había respondido), y quienes esperaban la reciben si `enviar`. Un envío que
 * falla no deshace nada: se reporta y queda pendiente de mandar a mano.
 */
export async function responderPregunta(
  organizationId: string,
  id: string,
  input: { respuesta: string; enviar: boolean; pregunta?: string }
): Promise<{ enviadas: number; fallidas: { conversationId: string; motivo: string }[] }> {
  const db = getDb();
  const f = await leerPregunta(organizationId, id);
  if (f.estado === "descartada") throw new PreguntaError(409, "descartada", "Esta pregunta se descartó");
  const pregunta = input.pregunta?.trim() || f.pregunta;

  let kbEntryId = f.kbEntryId;
  if (kbEntryId) {
    await db
      .update(schema.kbEntry)
      .set({ question: pregunta, answer: input.respuesta, updatedAt: new Date() })
      .where(scoped(schema.kbEntry.organizationId, organizationId, eq(schema.kbEntry.id, kbEntryId)));
  } else {
    const [kb] = await db
      .insert(schema.kbEntry)
      .values({
        id: newId("kbEntry"),
        organizationId,
        kind: "qa",
        question: pregunta,
        answer: input.respuesta,
      })
      .returning({ id: schema.kbEntry.id });
    kbEntryId = kb?.id ?? null;
  }

  await db
    .update(schema.preguntaPendiente)
    .set({
      pregunta,
      estado: "respondida",
      respuesta: input.respuesta,
      kbEntryId,
      respondidaAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(schema.preguntaPendiente.id, id));

  let enviadas = 0;
  const fallidas: { conversationId: string; motivo: string }[] = [];
  if (input.enviar) {
    const esperando = await db
      .select({ id: schema.preguntaConversacion.id, conversationId: schema.preguntaConversacion.conversationId })
      .from(schema.preguntaConversacion)
      .where(
        scoped(
          schema.preguntaConversacion.organizationId,
          organizationId,
          eq(schema.preguntaConversacion.preguntaId, id),
          isNull(schema.preguntaConversacion.enviadaAt)
        )
      );
    for (const e of esperando) {
      try {
        await sendText({ conversationId: e.conversationId, organizationId, text: input.respuesta });
        await db
          .update(schema.preguntaConversacion)
          .set({ enviadaAt: new Date() })
          .where(eq(schema.preguntaConversacion.id, e.id));
        enviadas++;
      } catch (err) {
        fallidas.push({
          conversationId: e.conversationId,
          motivo: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  publish(organizationId, { type: "pregunta.updated", data: { preguntaId: id } });
  return { enviadas, fallidas };
}

export async function descartarPregunta(organizationId: string, id: string): Promise<void> {
  await leerPregunta(organizationId, id);
  await getDb()
    .update(schema.preguntaPendiente)
    .set({ estado: "descartada", updatedAt: new Date() })
    .where(and(eq(schema.preguntaPendiente.id, id), eq(schema.preguntaPendiente.organizationId, organizationId)));
  publish(organizationId, { type: "pregunta.updated", data: { preguntaId: id } });
}

export async function leerAviso(organizationId: string): Promise<{ telefono: string | null; enabled: boolean }> {
  const [f] = await getDb()
    .select()
    .from(schema.avisoPreguntas)
    .where(eq(schema.avisoPreguntas.organizationId, organizationId))
    .limit(1);
  return { telefono: f?.telefono ?? null, enabled: f?.enabled ?? true };
}

export async function guardarAviso(
  organizationId: string,
  input: { telefono: string | null; enabled: boolean }
): Promise<{ telefono: string | null; enabled: boolean }> {
  const telefono = input.telefono?.trim() ? normalizarTelefono(input.telefono) : null;
  if (input.telefono?.trim() && !telefono) {
    throw new PreguntaError(422, "telefono", "Ese número no parece válido. Escríbelo con código de país, por ejemplo 51 987 654 321.");
  }
  await getDb()
    .insert(schema.avisoPreguntas)
    .values({ organizationId, telefono, enabled: input.enabled })
    .onConflictDoUpdate({
      target: schema.avisoPreguntas.organizationId,
      set: { telefono, enabled: input.enabled, updatedAt: new Date() },
    });
  return { telefono, enabled: input.enabled };
}

/**
 * ¿Esta conversación es la del dueño? Si le escribe al número del negocio
 * (por ejemplo, contestando un aviso), la IA no le responde como a un cliente.
 */
export async function esConversacionDelDueno(organizationId: string, conversationId: string): Promise<boolean> {
  try {
    return await esDelDueno(organizationId, conversationId);
  } catch {
    // Ante la duda, es un cliente: mejor contestarle de más que dejarlo sin respuesta.
    return false;
  }
}

async function esDelDueno(organizationId: string, conversationId: string): Promise<boolean> {
  const ajustes = await leerAviso(organizationId);
  if (!ajustes.telefono) return false;
  const [c] = await getDb()
    .select({ phone: schema.contact.phone, wa: schema.contact.waIdentity })
    .from(schema.conversation)
    .innerJoin(schema.contact, eq(schema.contact.id, schema.conversation.contactId))
    .where(
      and(eq(schema.conversation.id, conversationId), eq(schema.conversation.organizationId, organizationId))
    )
    .limit(1);
  if (!c) return false;
  return esElMismoTelefono(c.phone, ajustes.telefono) || esElMismoTelefono(c.wa, ajustes.telefono);
}
