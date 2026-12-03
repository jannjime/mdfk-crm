import { logger } from "../log.ts";
import {
  contexto,
  enviar,
  ErrorCrm,
  escribiendo,
  guardarFicha,
  registrarPregunta,
  huecos,
  moverEtapa,
  reprogramar,
  reservar,
  pasarAPersona,
  pensar,
  perfil,
  registrarPedido,
  verMenu,
  type Menu,
  type Contexto,
  type LlamadaHerramienta,
  type MensajeLlm,
  type Perfil,
} from "./crm-bot.ts";
import { permitidosDe, revisarSalida } from "./guardas.ts";
import { dividirMensajes, pausaEscritura } from "./humanizar.ts";
import { anotar, recordar, type Recuerdo } from "./memoria.ts";
import { entenderAdjuntos } from "./multimedia.ts";
import { armarPrompt, subtotalesDelMenu, textoDelMenu } from "./prompt.ts";

/**
 * Un turno: el CRM despacha la ráfaga del cliente, el cerebro piensa con el
 * perfil del negocio y contesta por `/api/bot/messages`. Es el flujo del kit
 * (agrupar, filtrar, memoria, IA con herramientas, humanizar) sobre el
 * contrato del CRM en vez de sobre WhatsApp directo: así contesta igual en
 * WhatsApp (API o QR), Instagram y Messenger.
 */

export type Despacho = {
  dispatchId: string;
  conversation: { id: string; channel: string; aiEnabled: boolean; test?: boolean };
  contact?: { displayName?: string };
  messages: {
    id: string;
    type: string;
    text: string | null;
    /** 092 — Para bajar el adjunto por `/api/bot/media/{mediaId}`. */
    mediaId?: string | null;
    mimeType?: string | null;
    caption?: string | null;
    fileName?: string;
    location?: { latitude: number; longitude: number; name?: string; address?: string };
  }[];
  capabilities?: string[];
  relaunch?: number;
  humanAttention?: { messages: { from: "team" | "customer"; type: string; text: string | null }[] };
};

const RESPALDO = "Déjame confirmarte ese dato con el equipo y te escribo en un ratito 🙌";
const MAX_VUELTAS = 4;
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * 098 — Los mensajes recientes del CRM como memoria. Se saltan los de la
 * ráfaga actual (entran aparte, ya entendidos) y los vacíos.
 */
export function recuerdosDelCrm(
  recientes: NonNullable<Contexto["recentMessages"]>,
  deAhora: Set<string>
): Recuerdo[] {
  return recientes
    .filter((m) => !deAhora.has(m.id))
    .map((m) => {
      const texto = m.from === "customer" ? textoDelMensaje({ id: m.id, type: m.type, text: m.text }) : (m.text ?? "").trim();
      const rol: Recuerdo["rol"] = m.from === "customer" ? "cliente" : m.from === "agent" ? "agente" : "equipo";
      return { rol, texto, at: m.at, id: m.id };
    })
    .filter((r) => r.texto);
}

/** Lo que dijo el cliente, en texto para la memoria y el modelo. */
export function textoDelMensaje(m: Despacho["messages"][number]): string {
  const t = (m.text ?? "").trim();
  switch (m.type) {
    case "text":
    case "interactive":
    case "button":
      return t;
    case "image":
      return `[El cliente envió una foto${m.caption ? ` con el texto: «${m.caption}»` : ""}. No puedes verla: pregúntale qué necesita si hace falta.]`;
    case "audio":
      return "[El cliente envió una nota de voz. No puedes escucharla: pídele con amabilidad que te lo escriba.]";
    case "video":
      return `[El cliente envió un video${m.caption ? ` con el texto: «${m.caption}»` : ""}.]`;
    case "document":
      return `[El cliente envió un documento${m.fileName ? ` (${m.fileName})` : ""}${m.caption ? `: «${m.caption}»` : ""}.]`;
    case "sticker":
      return "[El cliente envió un sticker.]";
    case "location":
      return `[El cliente compartió una ubicación${m.location?.address ? `: ${m.location.address}` : ""}.]`;
    default:
      return t || `[El cliente envió un mensaje de tipo ${m.type}.]`;
  }
}

/**
 * 086 — Un 409 de agenda NO siempre es «ocupado». Lo más común es que el
 * modelo escriba mal el startUtc (por ejemplo, la hora local con «Z»), sobre
 * todo cuando el cliente elige en un mensaje posterior y ya no tiene a la
 * vista la lista. Decirle «ocupado» hacía que rechazara una hora libre.
 */
export function respuestaA409(err: ErrorCrm): string {
  const lista = err.slots.length
    ? `\nHorarios ofrecidos ahora (usa el startUtc EXACTO del que eligió el cliente):\n${err.slots
        .map((x) => `- ${x.label} → startUtc ${x.startUtc}`)
        .join("\n")}`
    : "";
  if (err.code === "slot_not_offered") {
    return `Ese startUtc no coincide con ningún horario ofrecido: NO significa que esté ocupado. No le digas al cliente que no hay disponibilidad.${lista || "\nLlama ver_horarios (con la fecha que pidió el cliente) y usa el startUtc exacto que devuelva."}\nSi la hora que pidió está en la lista, vuelve a llamar agendar_cita con ese startUtc.`;
  }
  return `Ese horario ya no está libre (alguien lo tomó hace un momento).${lista}\nOfrécele otros horarios de la lista o llama ver_horarios de nuevo.`;
}

/** Lo que un turno arrastra entre herramientas. */
type Estado = {
  traspaso: string | null;
  mensajeCliente: string | null;
  /** 097 — Cifras que el CRM calculó en este turno (el total de un pedido): el filtro las deja pasar. */
  datosExtra: string[];
};

function herramientas(p: Perfil, ctx: Contexto | null): unknown[] {
  const tools = new Set(p.profile.tools ?? []);
  const out: unknown[] = [];
  if (tools.has("ficha")) {
    out.push({
      type: "function",
      function: {
        name: "guardar_datos_cliente",
        description: "Guarda en la ficha del cliente lo que aprendiste (nombre, qué busca, distrito, fecha, presupuesto…).",
        parameters: {
          type: "object",
          properties: {
            datos: {
              type: "object",
              description: "Clave → valor en texto corto. Ej.: {\"nombre\":\"Ana\",\"busca\":\"baño para perro mediano\"}",
              additionalProperties: { type: "string" },
            },
          },
          required: ["datos"],
        },
      },
    });
  }
  const siguientes = ctx?.lead?.nextStages ?? [];
  if (tools.has("etapa") && siguientes.length > 0) {
    out.push({
      type: "function",
      function: {
        name: "mover_etapa",
        description: `Mueve al cliente a una etapa siguiente del pipeline. Está en «${ctx?.lead?.stageName}».`,
        parameters: {
          type: "object",
          properties: { etapa: { type: "string", enum: siguientes.map((s) => s.name) } },
          required: ["etapa"],
        },
      },
    });
  }
  if (tools.has("agendar") || tools.has("reprogramar")) {
    out.push({
      type: "function",
      function: {
        name: "ver_horarios",
        description:
          "Consulta los horarios LIBRES de la agenda. Úsala SIEMPRE antes de ofrecer o confirmar una hora: nunca inventes horarios. Sin fecha trae los próximos; con fecha (AAAA-MM-DD), los de ese día.",
        parameters: {
          type: "object",
          properties: { fecha: { type: "string", description: "Opcional, AAAA-MM-DD" } },
        },
      },
    });
  }
  if (tools.has("agendar")) {
    out.push({
      type: "function",
      function: {
        name: "agendar_cita",
        description:
          "Reserva la cita en uno de los horarios que te dio ver_horarios: copia su startUtc EXACTO, nunca lo armes tú. Si el cliente eligió la hora en un mensaje posterior y no tienes la lista a la vista en este turno, llama primero ver_horarios (con la fecha que pidió) para tener el startUtc.",
        parameters: {
          type: "object",
          properties: {
            startUtc: { type: "string", description: "El startUtc exacto del horario elegido" },
            notas: { type: "string", description: "Opcional: qué servicio o detalle importante" },
          },
          required: ["startUtc"],
        },
      },
    });
  }
  if (tools.has("reprogramar") && ctx?.booking?.next) {
    out.push({
      type: "function",
      function: {
        name: "mover_cita",
        description: `Mueve la próxima cita del cliente (${ctx.booking.next.label}) a otro horario libre de ver_horarios.`,
        parameters: {
          type: "object",
          properties: { startUtc: { type: "string" } },
          required: ["startUtc"],
        },
      },
    });
  }
  // 097 — Toma de pedidos: el agente manda QUÉ se pidió; el CRM pone precios y total.
  if (p.modulos?.pedidos) {
    out.push({
      type: "function",
      function: {
        name: "registrar_pedido",
        description:
          "Registra el pedido SOLO después de que el cliente respondió que SÍ al resumen que le mostraste (productos, delivery o recojo, dirección y distrito, pago). Nunca lo registres en el mismo mensaje en que haces el resumen. El CRM calcula precios, delivery y total: dale al cliente el número de pedido y el total que te devuelve.",
        parameters: {
          type: "object",
          properties: {
            items: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  nombre: { type: "string", description: "Nombre del producto TAL CUAL está en el menú" },
                  cantidad: { type: "integer", minimum: 1 },
                  notas: { type: "string", description: "Opcional: «sin cebolla», «término medio», extras…" },
                },
                required: ["nombre", "cantidad"],
              },
            },
            entrega: { type: "string", enum: ["delivery", "recojo"] },
            direccion: { type: "string", description: "Para delivery: calle y número" },
            zona: { type: "string", description: "Para delivery: el distrito o zona de reparto" },
            referencia: { type: "string" },
            pago: { type: "string", description: "Cómo paga: Yape, Plin, efectivo, tarjeta…" },
            notas: { type: "string" },
          },
          required: ["items", "entrega"],
        },
      },
    });
  }
  // 085 — Siempre disponible: lo que no sabe, lo anota para el dueño.
  out.push({
    type: "function",
    function: {
      name: "registrar_pregunta",
      description:
        "Anota para el dueño una pregunta del cliente que NO puedes responder con tus datos y que parece importante o básica del negocio. El dueño la responde y la respuesta le llega al cliente. Tú sigues atendiendo.",
      parameters: {
        type: "object",
        properties: {
          pregunta: {
            type: "string",
            description: "La pregunta, corta y general, como pregunta frecuente. Ej.: «¿Atienden los domingos?»",
          },
        },
        required: ["pregunta"],
      },
    },
  });
  out.push({
    type: "function",
    function: {
      name: "pasar_a_persona",
      description: "Pasa la conversación a una persona del equipo (la IA deja de contestar aquí). Despídete antes en tu mensaje.",
      parameters: {
        type: "object",
        properties: { motivo: { type: "string", enum: ["cliente", "modelo", "hostilidad"] } },
        required: ["motivo"],
      },
    },
  });
  return out;
}

function historial(recuerdos: Recuerdo[]): MensajeLlm[] {
  return recuerdos.map((r) =>
    r.rol === "cliente"
      ? { role: "user" as const, content: r.texto }
      : {
          role: "assistant" as const,
          content: r.rol === "equipo" ? `(Escrito por una persona del equipo) ${r.texto}` : r.texto,
        }
  );
}

async function ejecutar(
  conversationId: string,
  llamada: LlamadaHerramienta,
  estado: Estado
): Promise<string> {
  let args: Record<string, unknown> = {};
  try {
    args = JSON.parse(llamada.function.arguments || "{}") as Record<string, unknown>;
  } catch {
    return "Error: argumentos ilegibles.";
  }
  try {
    switch (llamada.function.name) {
      case "guardar_datos_cliente": {
        const datos = args.datos && typeof args.datos === "object" ? (args.datos as Record<string, unknown>) : {};
        const limpios = Object.fromEntries(
          Object.entries(datos)
            .filter(([, v]) => typeof v === "string" && v.trim())
            .slice(0, 12)
            .map(([k, v]) => [k.slice(0, 40), String(v).slice(0, 300)])
        );
        if (Object.keys(limpios).length) await guardarFicha(conversationId, limpios);
        return "Guardado.";
      }
      case "mover_etapa": {
        const r = await moverEtapa(conversationId, String(args.etapa ?? ""));
        return r.changed ? `Listo: ahora está en «${r.lead.stageName}».` : "Ya estaba en esa etapa.";
      }
      case "ver_horarios": {
        const h = await huecos(conversationId, typeof args.fecha === "string" ? args.fecha : undefined);
        if (h === null) return "Este negocio no usa agenda: ofrece pasar con el equipo para coordinar.";
        if (h.length === 0) return "No hay horarios libres en ese rango. Ofrece otro día o pasar con el equipo.";
        return `Horarios libres (ofrece 2 o 3, con el día y la hora tal cual):\n${h.map((x) => `- ${x.label} → startUtc ${x.startUtc}`).join("\n")}`;
      }
      case "agendar_cita": {
        const c = await reservar(conversationId, String(args.startUtc ?? ""), typeof args.notas === "string" ? args.notas.slice(0, 300) : null);
        return `Cita reservada: ${c.label}${c.meetingLink ? `. Enlace: ${c.meetingLink}` : ""}. Confírmasela al cliente.`;
      }
      case "mover_cita": {
        const c = await reprogramar(conversationId, String(args.startUtc ?? ""));
        return `Cita movida a: ${c.label}. Confírmaselo al cliente.`;
      }
      case "registrar_pregunta": {
        const pregunta = String(args.pregunta ?? "").trim().slice(0, 500);
        if (!pregunta) return "Error: falta la pregunta.";
        await registrarPregunta(conversationId, pregunta, estado.mensajeCliente);
        return "Anotada: el equipo la responderá y le llegará al cliente por aquí. Dile que lo consultas y le escribes, y sigue ayudándolo con lo demás.";
      }
      case "registrar_pedido": {
        const items = Array.isArray(args.items) ? (args.items as Record<string, unknown>[]) : [];
        try {
          const r = await registrarPedido({
            conversationId,
            items: items.map((i) => ({
              nombre: String(i.nombre ?? ""),
              cantidad: Math.max(1, Math.floor(Number(i.cantidad ?? 1))),
              notas: i.notas ? String(i.notas) : null,
            })),
            entrega: args.entrega === "recojo" ? "recojo" : "delivery",
            direccion: args.direccion ? String(args.direccion) : null,
            zona: args.zona ? String(args.zona) : null,
            referencia: args.referencia ? String(args.referencia) : null,
            pago: args.pago ? String(args.pago) : null,
            notas: args.notas ? String(args.notas) : null,
          });
          const p = r.pedido;
          const detalle = p.items.map((i) => `${i.cantidad} x ${i.nombre} (${i.precio} c/u)${i.notas ? ` — ${i.notas}` : ""}`).join("; ");
          const texto = `Pedido #${p.numero} registrado: ${detalle}. Subtotal ${p.subtotal}${p.entrega === "delivery" ? `, delivery ${p.delivery}` : ""}. TOTAL ${p.total}. Confírmale al cliente el número de pedido y el total EXACTO.`;
          estado.datosExtra.push(texto);
          return texto;
        } catch (err) {
          if (err instanceof ErrorCrm) {
            const extra = err.extra as { disponibles?: string[]; zonas?: { nombre: string; costo?: string }[] };
            if (err.code === "fuera_de_zona") {
              return `No se registró: no hacemos delivery a esa zona. Zonas de reparto: ${(extra.zonas ?? []).map((z) => z.nombre).join(", ") || "ninguna"}. Ofrécele recojo o pregúntale otra dirección.`;
            }
            if (err.code === "producto_no_existe" || err.code === "agotado") {
              return `No se registró: ${err.message}. Lo disponible hoy: ${(extra.disponibles ?? []).join(", ")}. Ofrécele una alternativa del menú.`;
            }
            return `No se registró el pedido: ${err.message}`;
          }
          throw err;
        }
      }
      case "pasar_a_persona":
        // Se hace DESPUÉS de enviar la despedida (el CRM pausa la IA al traspasar).
        estado.traspaso = ["cliente", "modelo", "hostilidad"].includes(String(args.motivo)) ? String(args.motivo) : "cliente";
        return "Hecho: en cuanto te despidas, una persona del equipo sigue la conversación.";
      default:
        return "Herramienta desconocida.";
    }
  } catch (err) {
    if (err instanceof ErrorCrm && err.status === 409) {
      return respuestaA409(err);
    }
    return `No se pudo: ${err instanceof Error ? err.message : String(err)}`;
  }
}

/** Piensa la respuesta, con herramientas, hasta tener texto. */
async function pensarRespuesta(
  p: Perfil,
  ctx: Contexto | null,
  conversationId: string,
  mensajes: MensajeLlm[],
  estado: Estado
): Promise<string> {
  const llm = p.llm!;
  const tools = herramientas(p, ctx);
  // Lo que el modelo escribió junto con una herramienta: si después no agrega
  // nada, esa era su respuesta.
  let escrito = "";
  for (let vuelta = 0; vuelta < MAX_VUELTAS; vuelta++) {
    // 099 — «Sigo pensando»: renueva el «escribiendo…» y le avisa al CRM que el turno sigue vivo.
    if (vuelta > 0) void escribiendo(conversationId);
    const r = await pensar(llm.path, {
      model: llm.model,
      messages: mensajes,
      tools,
      temperature: 0.6,
      max_tokens: 700,
    });
    if (r.tool_calls.length === 0) return (r.content ?? "").trim() || escrito;
    if (r.content?.trim()) escrito = r.content.trim();
    mensajes.push({ role: "assistant", content: r.content ?? null, tool_calls: r.tool_calls });
    for (const t of r.tool_calls) {
      mensajes.push({ role: "tool", tool_call_id: t.id, content: await ejecutar(conversationId, t, estado) });
    }
  }
  if (escrito) return escrito;
  // Se quedó sin texto tras las herramientas (pasaba en el kit): forzar la respuesta.
  void escribiendo(conversationId);
  const r = await pensar(llm.path, {
    model: llm.model,
    messages: [...mensajes, { role: "system", content: "Ahora escribe tu mensaje al cliente. Solo el texto." }],
    temperature: 0.6,
    max_tokens: 500,
  });
  return (r.content ?? "").trim();
}

export async function atenderTurno(d: Despacho): Promise<void> {
  const convId = d.conversation.id;
  if (!d.conversation.aiEnabled) return;

  const p = await perfil();
  if (!p.llm) {
    logger.warn("[cerebro] sin proveedor de IA en el CRM (Ajustes → IA): no contesto");
    return;
  }
  const ctx = await contexto(convId).catch(() => null);
  if (ctx && (!ctx.conversation.aiEnabled || ctx.conversation.handoffAt)) return;
  void escribiendo(convId);

  // 098 — Sin memoria de esta conversación (el puente se reinició, o es una
  // prueba con historial): se reconstruye con lo último que guardó el CRM.
  if (recordar(convId).length === 0 && ctx?.recentMessages?.length) {
    const deAhora = new Set(d.messages.map((m) => m.id));
    anotar(convId, recuerdosDelCrm(ctx.recentMessages, deAhora));
  }

  // Memoria: lo que el equipo dijo mientras la IA estaba en pausa, y la ráfaga del cliente.
  const ahora = new Date().toISOString();
  const nuevos: Recuerdo[] = [];
  for (const m of d.humanAttention?.messages ?? []) {
    if (m.from === "team" && m.text) nuevos.push({ rol: "equipo", texto: m.text, at: ahora });
  }
  // 092 — Audios y fotos: transcritos y descritos antes de pensar.
  const entendidos = await entenderAdjuntos(d.messages, p.llm).catch(() => new Map<string, string>());
  for (const m of d.messages) {
    const t = entendidos.get(m.id) ?? textoDelMensaje(m);
    if (t) nuevos.push({ rol: "cliente", texto: t, at: ahora, id: m.id });
  }
  anotar(convId, nuevos);

  // 097 — Con toma de pedidos, el menú del día va en las instrucciones.
  const menu: Menu | null = p.modulos?.pedidos ? await verMenu().catch(() => null) : null;

  const mensajes: MensajeLlm[] = [
    { role: "system", content: armarPrompt(p, ctx, menu) },
    ...historial(recordar(convId)),
  ];
  const ultimo = [...nuevos].reverse().find((n) => n.rol === "cliente");
  const estado: Estado = { traspaso: null, mensajeCliente: ultimo?.texto ?? null, datosExtra: [] };

  let texto = await pensarRespuesta(p, ctx, convId, [...mensajes], estado);

  // Filtros de salida (no en el Laboratorio: ahí se evalúa al modelo tal cual).
  if (!d.conversation.test && texto) {
    const permitidos = permitidosDe(
      [
        p.profile.instructions,
        p.profile.greeting,
        p.profile.tone,
        p.kb,
        ...(p.resources ?? []).map((r) => r.url),
        // 097 — Los precios del menú y el total que calculó el CRM también son datos del negocio.
        menu ? textoDelMenu(menu) : "",
        // 099 — En el resumen, «2 Bravazas: S/ 52» es precio × cantidad: también vale.
        menu ? subtotalesDelMenu(menu) : "",
        ...estado.datosExtra,
      ]
        .filter(Boolean)
        .join("\n")
    );
    let rev = revisarSalida(texto, permitidos);
    if (!rev.ok) {
      logger.warn(`[cerebro] respuesta bloqueada (${rev.motivo}); se reescribe`);
      void escribiendo(convId);
      texto = await pensarRespuesta(p, ctx, convId, [
        ...mensajes,
        { role: "assistant", content: texto },
        {
          role: "system",
          content: `Tu respuesta anterior se bloqueó (${rev.motivo}). Reescríbela usando SOLO cifras y enlaces que aparecen en tus datos. Si no tienes ese dato, di que lo confirmas con el equipo.`,
        },
      ], estado);
      rev = revisarSalida(texto, permitidos);
      if (!rev.ok) {
        logger.warn(`[cerebro] bloqueada otra vez (${rev.motivo}); respuesta de respaldo y pasa a una persona`);
        texto = RESPALDO;
        estado.traspaso = estado.traspaso ?? "modelo";
      }
    }
  }

  if (!texto) {
    logger.warn(`[cerebro] el modelo no escribió nada en ${convId}`);
    return; // la red de seguridad del CRM lo relanza
  }

  const partes = dividirMensajes(texto);
  const superable = d.capabilities?.includes("dispatch_superado") ?? false;
  const enviados: string[] = [];
  for (const [i, parte] of partes.entries()) {
    if (i > 0) {
      void escribiendo(convId);
      await esperar(pausaEscritura(parte));
    }
    try {
      await enviar({
        conversationId: convId,
        text: parte,
        ...(superable ? { dispatchId: d.dispatchId, dropIfSuperseded: true } : {}),
      });
      enviados.push(parte);
    } catch (err) {
      if (err instanceof ErrorCrm && (err.code === "dispatch_superado" || err.code === "ai_paused")) {
        // El cliente volvió a escribir (llega otro despacho) o una persona tomó el chat: callar.
        break;
      }
      throw err;
    }
  }
  if (enviados.length) anotar(convId, [{ rol: "agente", texto: enviados.join("\n"), at: new Date().toISOString() }]);
  if (estado.traspaso && enviados.length) {
    await pasarAPersona(convId, estado.traspaso).catch((err) =>
      logger.warn({ err: String(err) }, "[cerebro] no se pudo pasar a una persona")
    );
  }
}
