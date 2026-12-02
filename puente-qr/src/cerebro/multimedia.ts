/**
 * 092 — El agente escucha notas de voz y mira fotos.
 *
 * Antes de pensar, cada audio se TRANSCRIBE y cada foto se DESCRIBE con un
 * modelo multimodal, y eso entra a la conversación como si el cliente lo
 * hubiera escrito. El resto del turno (memoria, herramientas, filtros) no
 * cambia: el modelo que conversa sigue siendo el que eligió el negocio.
 *
 * Todo pasa por el CRM: el adjunto se baja de `/api/bot/media/{id}` y el
 * modelo se llama por `/api/bot/llm`, con la llave de Ajustes → IA. Nunca
 * tumba el turno: si algo falla (el proveedor no acepta audio, el archivo es
 * enorme, se demora), devuelve `null` y el agente cae al comportamiento de
 * antes (pide con amabilidad que se lo escriban).
 */
import { spawn } from "node:child_process";
import { pensar, type Perfil } from "./crm-bot.ts";
import { logger } from "../log.ts";

/**
 * 094 — Las notas de voz de WhatsApp son OGG/Opus, y los proveedores (vía
 * OpenRouter) aceptan con seguridad solo MP3 o WAV. Se convierten con ffmpeg
 * (va en la imagen del puente). Sin ffmpeg o si falla, se manda tal cual.
 */
export async function aMp3(datos: Buffer, timeoutMs = 20_000): Promise<Buffer | null> {
  return new Promise((resolve) => {
    let listo = false;
    const fin = (v: Buffer | null) => {
      if (!listo) {
        listo = true;
        resolve(v);
      }
    };
    let p: ReturnType<typeof spawn>;
    try {
      p = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-i", "pipe:0", "-vn", "-ac", "1", "-ar", "16000", "-b:a", "32k", "-f", "mp3", "pipe:1"], {
        stdio: ["pipe", "pipe", "ignore"],
      });
    } catch {
      return fin(null);
    }
    const partes: Buffer[] = [];
    const timer = setTimeout(() => {
      p.kill("SIGKILL");
      fin(null);
    }, timeoutMs);
    p.on("error", () => {
      clearTimeout(timer);
      fin(null); // sin ffmpeg instalado
    });
    p.stdout!.on("data", (c: Buffer) => partes.push(c));
    p.on("close", (code) => {
      clearTimeout(timer);
      const out = Buffer.concat(partes);
      fin(code === 0 && out.length > 0 ? out : null);
    });
    p.stdin!.on("error", () => {});
    p.stdin!.end(datos);
  });
}

/** Lo que se procesa. Una nota de voz de WhatsApp de 5 min pesa ~1 MB. */
export const MAX_AUDIO_BYTES = 8 * 1024 * 1024;
export const MAX_IMAGEN_BYTES = 6 * 1024 * 1024;
const TIMEOUT_MS = 45_000;

/**
 * Respaldo si no se puede leer el catálogo de OpenRouter. 095: el modelo NO se
 * fija en el código: OpenRouter retira modelos (gemini-2.5-flash se retiró y
 * los audios dejaron de entenderse). Se elige del catálogo vivo.
 */
export const MODELO_MULTIMEDIA_OPENROUTER = "google/gemini-2.5-flash";

export type ModeloCatalogo = { id: string; entradas: string[]; precio: number };

const URL_CATALOGO = "https://openrouter.ai/api/v1/models";
const CATALOGO_TTL_MS = 6 * 60 * 60 * 1000;
let catalogoCache: { at: number; modelos: ModeloCatalogo[] } | null = null;

/** Olvida el catálogo (cuando el proveedor dice que un modelo ya no existe). */
export function olvidarCatalogo(): void {
  catalogoCache = null;
}

/** El catálogo público de OpenRouter (sin llave), en caché 6 h. `[]` si falla. */
export async function catalogoOpenRouter(): Promise<ModeloCatalogo[]> {
  if (catalogoCache && Date.now() - catalogoCache.at < CATALOGO_TTL_MS) return catalogoCache.modelos;
  try {
    const res = await fetch(URL_CATALOGO, { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return catalogoCache?.modelos ?? [];
    const b = (await res.json()) as {
      data?: { id?: string; architecture?: { input_modalities?: string[] }; pricing?: { prompt?: string } }[];
    };
    const modelos = (b.data ?? [])
      .filter((m) => typeof m.id === "string")
      .map((m) => ({
        id: m.id!,
        entradas: m.architecture?.input_modalities ?? [],
        precio: Number(m.pricing?.prompt ?? "NaN"),
      }));
    if (modelos.length) catalogoCache = { at: Date.now(), modelos };
    return modelos;
  } catch {
    return catalogoCache?.modelos ?? [];
  }
}

/** La versión de un Gemini («google/gemini-3.1-flash» → 3.1), o 0. */
function versionGemini(id: string): number {
  const v = /gemini-(\d+(?:\.\d+)?)/.exec(id)?.[1];
  return v ? Number(v) : 0;
}

/**
 * Del catálogo, el mejor modelo que acepta `necesita` (audio o imagen):
 * primero el Gemini Flash más nuevo (barato y bueno en español), luego
 * cualquier Gemini, luego el más barato que lo acepte. Sin gratuitos (se
 * saturan). `null` si ninguno sirve.
 */
export function elegirModelo(catalogo: ModeloCatalogo[], necesita: "audio" | "image"): string | null {
  const aptos = catalogo.filter(
    (m) => m.entradas.includes(necesita) && m.entradas.includes("text") && !m.id.endsWith(":free") && !(m.precio < 0)
  );
  if (!aptos.length) return null;
  const porVersion = (xs: ModeloCatalogo[]) =>
    [...xs].sort((a, b) => versionGemini(b.id) - versionGemini(a.id) || a.precio - b.precio)[0]!.id;
  const flash = aptos.filter((m) => /^google\/gemini-[\d.]+-flash$/.test(m.id));
  if (flash.length) return porVersion(flash);
  const flashVariantes = aptos.filter((m) => /^google\/gemini-[\d.]+-flash/.test(m.id) && !/lite/.test(m.id));
  if (flashVariantes.length) return porVersion(flashVariantes);
  const gemini = aptos.filter((m) => /^google\/gemini/.test(m.id));
  if (gemini.length) return porVersion(gemini);
  return [...aptos].sort((a, b) => (Number.isFinite(a.precio) ? a.precio : 1e9) - (Number.isFinite(b.precio) ? b.precio : 1e9))[0]!.id;
}

export type MensajeConAdjunto = {
  id: string;
  type: string;
  mediaId?: string | null;
  mimeType?: string | null;
  caption?: string | null;
};

/**
 * Con qué modelo se escucha y se mira. `MODELO_MULTIMEDIA` manda; si no, en
 * OpenRouter el mejor del catálogo vivo que acepte ese tipo (095), y con otro
 * proveedor el mismo del negocio (si no oye audio, se cae al respaldo).
 */
export async function modeloMultimedia(
  llm: NonNullable<Perfil["llm"]>,
  necesita: "audio" | "image",
  env: NodeJS.ProcessEnv = process.env,
  catalogo: () => Promise<ModeloCatalogo[]> = catalogoOpenRouter
): Promise<string> {
  const elegido = env.MODELO_MULTIMEDIA?.trim();
  if (elegido) return elegido;
  if (llm.provider !== "openrouter") return llm.model;
  return elegirModelo(await catalogo(), necesita) ?? MODELO_MULTIMEDIA_OPENROUTER;
}

/** El `format` de `input_audio` a partir del tipo MIME. */
export function formatoDeAudio(mime: string | null | undefined): string {
  const m = (mime ?? "").toLowerCase().split(";")[0]!.trim();
  if (m.includes("ogg") || m.includes("opus")) return "ogg";
  if (m.includes("mpeg") || m.includes("mp3")) return "mp3";
  if (m.includes("wav")) return "wav";
  if (m.includes("aac")) return "aac";
  if (m.includes("mp4") || m.includes("m4a")) return "m4a";
  if (m.includes("webm")) return "webm";
  if (m.includes("flac")) return "flac";
  return "ogg"; // las notas de voz de WhatsApp
}

export function esImagen(mime: string | null | undefined): boolean {
  return /^image\/(jpeg|jpg|png|webp|gif)/i.test(mime ?? "");
}

/** El texto que entra a la conversación en lugar del adjunto. */
export function textoDeAudio(transcripcion: string): string {
  return `[Nota de voz del cliente, transcrita]: «${transcripcion}»`;
}

export function textoDeImagen(descripcion: string, caption?: string | null): string {
  const pie = caption?.trim() ? ` con el texto «${caption.trim()}»` : "";
  return `[El cliente envió una foto${pie}. Lo que se ve en la foto: ${descripcion}]`;
}

const PROMPT_AUDIO =
  "Transcribe literalmente esta nota de voz de un cliente que escribe por WhatsApp a un negocio en Perú. " +
  "Devuelve SOLO la transcripción en el idioma original, sin comillas ni comentarios. " +
  "Si no se entiende nada, responde exactamente: [inaudible]";

const PROMPT_IMAGEN =
  "Un cliente envió esta foto por WhatsApp a un negocio. Describe en español, en 1 a 3 frases y sin inventar, " +
  "lo que se ve y que sirva para atenderlo: el producto, el problema, el texto o los precios visibles, " +
  "o si es un comprobante de pago (Yape, Plin, transferencia), el monto, la fecha y el destinatario que aparezcan.";

async function bajar(mediaId: string): Promise<{ datos: Buffer; mime: string } | null> {
  const base = (process.env.CRM_URL ?? "").replace(/\/+$/, "");
  const res = await fetch(`${base}/api/bot/media/${encodeURIComponent(mediaId)}`, {
    headers: { "x-api-key": process.env.BOT_API_KEY ?? "" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) return null;
  const datos = Buffer.from(await res.arrayBuffer());
  return { datos, mime: res.headers.get("content-type") ?? "" };
}

type Pensar = typeof pensar;

/**
 * Transcribe o describe UN adjunto. `null` si no aplica o si algo falló.
 * `pensarCon` y `bajarCon` se inyectan en las pruebas.
 */
export async function entenderAdjunto(
  m: MensajeConAdjunto,
  llm: NonNullable<Perfil["llm"]>,
  deps: {
    pensarCon?: Pensar;
    bajarCon?: typeof bajar;
    env?: NodeJS.ProcessEnv;
    convertir?: (d: Buffer) => Promise<Buffer | null>;
    catalogo?: () => Promise<ModeloCatalogo[]>;
  } = {}
): Promise<string | null> {
  if (m.type !== "audio" && m.type !== "image") return null;
  if (!m.mediaId) {
    logger.warn({ tipo: m.type }, "[cerebro] el adjunto llegó sin mediaId");
    return null;
  }
  const pensarCon = deps.pensarCon ?? pensar;
  const bajarCon = deps.bajarCon ?? bajar;
  try {
    const archivo = await bajarCon(m.mediaId);
    if (!archivo || archivo.datos.length === 0) {
      logger.warn({ tipo: m.type }, "[cerebro] no se pudo bajar el adjunto del CRM");
      return null;
    }
    const mime = archivo.mime || m.mimeType || "";
    const b64 = archivo.datos.toString("base64");
    const model = await modeloMultimedia(llm, m.type === "audio" ? "audio" : "image", deps.env, deps.catalogo);

    if (m.type === "audio") {
      if (archivo.datos.length > MAX_AUDIO_BYTES) {
        logger.warn({ bytes: archivo.datos.length }, "[cerebro] audio demasiado grande: se pide por texto");
        return null;
      }
      // 094 — A MP3 si hace falta (las notas de voz llegan en OGG/Opus).
      let datosAudio = archivo.datos;
      let formato = formatoDeAudio(mime);
      if (formato !== "mp3" && formato !== "wav") {
        const mp3 = await (deps.convertir ?? aMp3)(archivo.datos);
        if (mp3) {
          datosAudio = mp3;
          formato = "mp3";
        } else {
          logger.warn({ formato }, "[cerebro] no se pudo convertir el audio a mp3; se manda tal cual");
        }
      }
      const r = await pensarCon(llm.path, {
        model,
        temperature: 0,
        max_tokens: 900,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: PROMPT_AUDIO },
              { type: "input_audio", input_audio: { data: datosAudio.toString("base64"), format: formato } },
            ],
          },
        ],
      });
      const t = (r.content ?? "").trim().replace(/^«|»$/g, "");
      if (!t || /^\[inaudible\]$/i.test(t)) {
        logger.warn({ model }, "[cerebro] el modelo no devolvió transcripción");
        return null;
      }
      logger.info({ model, caracteres: t.length }, "[cerebro] nota de voz transcrita");
      return textoDeAudio(t.slice(0, 3000));
    }

    if (archivo.datos.length > MAX_IMAGEN_BYTES || !esImagen(mime || m.mimeType)) return null;
    const r = await pensarCon(llm.path, {
      model,
      temperature: 0.2,
      max_tokens: 300,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: PROMPT_IMAGEN },
            { type: "image_url", image_url: { url: `data:${mime || "image/jpeg"};base64,${b64}` } },
          ],
        },
      ],
    });
    const d = (r.content ?? "").trim();
    if (d) logger.info({ model }, "[cerebro] foto descrita");
    return d ? textoDeImagen(d.slice(0, 1200), m.caption) : null;
  } catch (err) {
    // 095 — Si el modelo ya no existe, la próxima vez se vuelve a leer el catálogo.
    if (/no longer available|not a valid model|model.*not found/i.test(String(err))) olvidarCatalogo();
    logger.warn({ err: String(err), tipo: m.type }, "[cerebro] no se pudo entender el adjunto; se pide por texto");
    return null;
  }
}

/** Todos los adjuntos de la ráfaga, en paralelo. id del mensaje → texto. */
export async function entenderAdjuntos(
  mensajes: MensajeConAdjunto[],
  llm: NonNullable<Perfil["llm"]>
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const res = await Promise.all(
    mensajes.map(async (m) => [m.id, await entenderAdjunto(m, llm)] as const)
  );
  for (const [id, t] of res) if (t) out.set(id, t);
  return out;
}
