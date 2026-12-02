/**
 * El cliente de `/api/bot/*` del CRM (contrato en docs/openapi.json del CRM).
 * Todo con la misma `BOT_API_KEY`. La llave de IA nunca sale del CRM: el
 * cerebro piensa por `/api/bot/llm`.
 */

export class ErrorCrm extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string | null,
    message: string,
    /** 086 — Los horarios ofrecidos que el CRM devuelve junto a un 409 de agenda. */
    public readonly slots: { startUtc: string; label: string }[] = [],
    /** 097 — El resto del cuerpo del error (productos disponibles, zonas…). */
    public readonly extra: Record<string, unknown> = {}
  ) {
    super(message);
  }
}

function base(): string {
  return (process.env.CRM_URL ?? "").replace(/\/+$/, "");
}

async function llamar<T>(
  ruta: string,
  init: { method?: "GET" | "POST" | "PUT" | "PATCH"; body?: unknown; timeoutMs?: number } = {}
): Promise<T> {
  const res = await fetch(`${base()}${ruta}`, {
    method: init.method ?? "GET",
    headers: {
      "x-api-key": process.env.BOT_API_KEY ?? "",
      "content-type": "application/json",
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: AbortSignal.timeout(init.timeoutMs ?? 20_000),
  });
  if (!res.ok) {
    let code: string | null = null;
    let msg = `CRM ${res.status} en ${ruta}`;
    let slots: { startUtc: string; label: string }[] = [];
    let extra: Record<string, unknown> = {};
    try {
      const b = (await res.json()) as Record<string, unknown> & {
        error?: { code?: string; message?: string };
        slots?: { startUtc?: unknown; label?: unknown }[];
      };
      code = b.error?.code ?? null;
      extra = b;
      if (b.error?.message) msg = `${msg}: ${b.error.message}`;
      slots = (b.slots ?? [])
        .filter((x) => typeof x.startUtc === "string" && typeof x.label === "string")
        .map((x) => ({ startUtc: x.startUtc as string, label: x.label as string }));
    } catch {
      // sin cuerpo
    }
    throw new ErrorCrm(res.status, code, msg, slots, extra);
  }
  return (await res.json().catch(() => ({}))) as T;
}

export type Perfil = {
  profile: {
    name: string;
    tone: string | null;
    instructions: string | null;
    escalationRules: string | null;
    greeting: string | null;
    role: string;
    tools: string[];
  };
  kb: string;
  resources?: { label: string; url: string }[];
  /** 097 — Módulos encendidos en el CRM (toma de pedidos…). */
  modulos?: { pedidos?: boolean };
  /** 092 — `provider`: con OpenRouter se puede pedir un modelo multimodal. */
  llm: { path: string; model: string; provider?: "openrouter" | "openai_compatible" } | null;
};

export type Contexto = {
  contact: { id: string; name: string | null; phone: string | null; ficha?: Record<string, unknown> };
  conversation: { id: string; aiEnabled: boolean; handoffAt: string | null; windowOpen: boolean };
  lead: { id: string; stageName: string; nextStages: { id: string; name: string }[] } | null;
  adOrigen: { headline: string | null; body: string | null } | null;
  /** 086 — Horarios ya ofrecidos a este cliente, vigentes. */
  offeredSlots?: { startUtc: string; label: string }[];
  /** 098 — Lo último de la conversación (del más viejo al más nuevo). */
  recentMessages?: { id: string; from: "customer" | "agent" | "team"; type: string; text: string | null; at: string }[];
  /** Solo con la agenda encendida. */
  booking?: {
    timezone: string;
    next: { label: string; startUtc: string } | null;
    unresolved: { label: string } | null;
    lastClosed: { label: string; status: string } | null;
  } | null;
};

export type Hueco = { startUtc: string; label: string; dayLabel?: string; time?: string };

/** Huecos libres (quedan registrados como ofrecidos a esa conversación). null = sin agenda. */
export async function huecos(conversationId: string, fecha?: string): Promise<Hueco[] | null> {
  const q = new URLSearchParams({ conversationId, limit: "6", perDay: "3" });
  if (fecha && /^\d{4}-\d{2}-\d{2}$/.test(fecha)) q.set("date", fecha);
  try {
    const r = await llamar<{ slots?: Hueco[] }>(`/api/bot/availability?${q.toString()}`);
    return r.slots ?? [];
  } catch (err) {
    if (err instanceof ErrorCrm && err.status === 404 && !err.code) return null;
    throw err;
  }
}

export const reservar = (conversationId: string, startUtc: string, notes?: string | null) =>
  llamar<{ bookingId: string; label: string; meetingLink: string | null }>("/api/bot/bookings", {
    method: "POST",
    body: { conversationId, startUtc, notes: notes ?? null },
  });

export const reprogramar = (conversationId: string, startUtc: string) =>
  llamar<{ bookingId: string; label: string }>("/api/bot/bookings", {
    method: "PATCH",
    body: { conversationId, startUtc },
  });

let perfilCache: { valor: Perfil; hasta: number } | null = null;

/** El perfil cambia poco: se guarda 30 s para no pedirlo en cada mensaje. */
/** Para las pruebas: olvida el perfil en caché. */
export function olvidarPerfil(): void {
  perfilCache = null;
}

export async function perfil(): Promise<Perfil> {
  if (perfilCache && perfilCache.hasta > Date.now()) return perfilCache.valor;
  const valor = await llamar<Perfil>("/api/bot/profile");
  perfilCache = { valor, hasta: Date.now() + 30_000 };
  return valor;
}

export const contexto = (conversationId: string) =>
  llamar<Contexto>(`/api/bot/context?conversationId=${encodeURIComponent(conversationId)}`);

export async function escribiendo(conversationId: string): Promise<void> {
  try {
    await llamar("/api/bot/typing", { method: "POST", body: { conversationId }, timeoutMs: 8_000 });
  } catch {
    // cortesía: nunca detiene el turno
  }
}

export const enviar = (b: {
  conversationId: string;
  text: string;
  dispatchId?: string;
  dropIfSuperseded?: boolean;
}) => llamar<{ messageId: string }>("/api/bot/messages", { method: "POST", body: b });

export const guardarFicha = (conversationId: string, ficha: Record<string, unknown>) =>
  llamar("/api/bot/ficha", { method: "PUT", body: { conversationId, ficha } });

/** 085 — Una pregunta que el agente no supo responder. */
export const registrarPregunta = (conversationId: string, pregunta: string, mensajeCliente: string | null) =>
  llamar("/api/bot/preguntas", { method: "POST", body: { conversationId, pregunta, mensajeCliente } });

export const moverEtapa = (conversationId: string, stage: string) =>
  llamar<{ changed: boolean; lead: { stageName: string } }>("/api/bot/stage", {
    method: "POST",
    body: { conversationId, stage },
  });

export const pasarAPersona = (conversationId: string, reason: string) =>
  llamar("/api/bot/handoff", { method: "POST", body: { conversationId, reason } });

/** 092 — Partes de un mensaje multimodal (formato OpenAI / OpenRouter). */
export type ParteContenido =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } }
  | { type: "input_audio"; input_audio: { data: string; format: string } };

export type MensajeLlm =
  | { role: "system"; content: string }
  | { role: "user"; content: string | ParteContenido[] }
  | { role: "assistant"; content: string | null; tool_calls?: LlamadaHerramienta[] }
  | { role: "tool"; tool_call_id: string; content: string };

export type LlamadaHerramienta = {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
};

/** Una vuelta del modelo por el proxy del CRM (formato OpenAI). */
export async function pensar(
  ruta: string,
  cuerpo: { model: string; messages: MensajeLlm[]; tools?: unknown[]; temperature?: number; max_tokens?: number }
): Promise<{ content: string | null; tool_calls: LlamadaHerramienta[] }> {
  const r = await llamar<{
    choices?: { message?: { content?: string | null; tool_calls?: LlamadaHerramienta[] } }[];
  }>(`${ruta.replace(/\/+$/, "")}/chat/completions`, { method: "POST", body: cuerpo, timeoutMs: 60_000 });
  const m = r.choices?.[0]?.message;
  return { content: m?.content ?? null, tool_calls: m?.tool_calls ?? [] };
}

// ---------------------------------------------------------------- 097 Pedidos

export type Menu = {
  moneda: string;
  productos: { id: string; nombre: string; categoria: string | null; descripcion: string | null; precio: string }[];
  agotados: string[];
  zonas: { nombre: string; costo: string }[];
};

/** El menú de hoy (solo lo disponible). `null` si el módulo está apagado. */
export async function verMenu(): Promise<Menu | null> {
  try {
    return await llamar<Menu>("/api/bot/menu");
  } catch (err) {
    if (err instanceof ErrorCrm && err.status === 404) return null;
    throw err;
  }
}

export type PedidoRegistrado = {
  pedido: {
    numero: number;
    entrega: "delivery" | "recojo";
    items: { nombre: string; cantidad: number; precio: string; notas: string | null }[];
    subtotal: string;
    delivery: string;
    total: string;
  };
};

export const registrarPedido = (b: {
  conversationId: string;
  items: { nombre: string; cantidad: number; notas?: string | null }[];
  entrega: "delivery" | "recojo";
  direccion?: string | null;
  zona?: string | null;
  referencia?: string | null;
  pago?: string | null;
  notas?: string | null;
}) => llamar<PedidoRegistrado>("/api/bot/pedidos", { method: "POST", body: b });
