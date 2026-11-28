import { z } from "zod";

/**
 * 085 — Preguntas sin respuesta: lo puro (sin base ni red), compartido entre el
 * servidor y la pantalla, y probado en unidad.
 */

/** La clave que agrupa preguntas iguales: sin tildes, mayúsculas, signos ni
 *  espacios de más. «¿Atienden los DOMINGOS?» y «atienden los domingos» son la
 *  misma pregunta. */
export function claveDePregunta(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9ñ ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
}

/**
 * El WhatsApp personal del dueño, en solo dígitos con código de país. Un
 * número peruano de 9 dígitos que empieza en 9 recibe el 51 delante. `null`
 * si no parece un teléfono.
 */
export function normalizarTelefono(texto: string | null | undefined): string | null {
  const d = (texto ?? "").replace(/\D+/g, "");
  if (d.length === 9 && d.startsWith("9")) return `51${d}`;
  if (d.length < 10 || d.length > 15) return null;
  return d;
}

/** ¿Este contacto es el dueño? Compara los últimos 9 dígitos, que es lo que
 *  queda igual escriba o no el código de país. */
export function esElMismoTelefono(a: string | null | undefined, b: string | null | undefined): boolean {
  const da = (a ?? "").replace(/\D+/g, "");
  const db = (b ?? "").replace(/\D+/g, "");
  if (da.length < 9 || db.length < 9) return false;
  return da.slice(-9) === db.slice(-9);
}

/** El aviso que le llega al dueño por WhatsApp. */
export function textoDelAviso(input: {
  negocio: string;
  pregunta: string;
  mensajeCliente: string | null;
  contacto: string | null;
  url: string;
}): string {
  const lineas = [
    `🔔 ${input.negocio}: la IA no supo responder`,
    "",
    `«${input.pregunta}»`,
  ];
  if (input.mensajeCliente && claveDePregunta(input.mensajeCliente) !== claveDePregunta(input.pregunta)) {
    lineas.push(`Mensaje del cliente: «${input.mensajeCliente.slice(0, 300)}»`);
  }
  if (input.contacto) lineas.push(`Cliente: ${input.contacto}`);
  lineas.push("", `Respóndela una vez y queda como pregunta frecuente: ${input.url}`);
  return lineas.join("\n");
}

export const respuestaSchema = z.object({
  respuesta: z.string().trim().min(1).max(4000),
  /** Mandársela también a quienes la preguntaron y siguen esperando. */
  enviar: z.boolean().default(true),
  /** La pregunta como quedará en las preguntas frecuentes (el dueño puede pulirla). */
  pregunta: z.string().trim().min(1).max(500).optional(),
});

export const avisoSchema = z.object({
  telefono: z.string().trim().max(30).nullable(),
  enabled: z.boolean(),
});

export type PreguntaDto = {
  id: string;
  pregunta: string;
  estado: "pendiente" | "respondida" | "descartada";
  respuesta: string | null;
  veces: number;
  createdAt: string;
  updatedAt: string;
  respondidaAt: string | null;
  conversaciones: {
    conversationId: string;
    contacto: string;
    mensajeCliente: string | null;
    createdAt: string;
    enviadaAt: string | null;
  }[];
};
