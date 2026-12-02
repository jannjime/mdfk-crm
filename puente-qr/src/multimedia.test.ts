import { test } from "node:test";
import assert from "node:assert/strict";
import {
  entenderAdjunto,
  formatoDeAudio,
  MAX_AUDIO_BYTES,
  MODELO_MULTIMEDIA_OPENROUTER,
  modeloMultimedia,
} from "./cerebro/multimedia.ts";

const OR = { path: "/api/bot/llm", model: "openai/gpt-4o-mini", provider: "openrouter" as const };
const OAI = { path: "/api/bot/llm", model: "gpt-4o-mini", provider: "openai_compatible" as const };

function falso(respuesta: string | null | Error) {
  const llamadas: { model: string; messages: unknown[] }[] = [];
  const pensarCon = (async (_ruta: string, cuerpo: { model: string; messages: unknown[] }) => {
    llamadas.push(cuerpo);
    if (respuesta instanceof Error) throw respuesta;
    return { content: respuesta, tool_calls: [] };
  }) as never;
  return { pensarCon, llamadas };
}
const archivo = (mime: string, bytes = 1000) => async () => ({ datos: Buffer.alloc(bytes, 1), mime });

test("092: en OpenRouter se escucha y se mira con Gemini; MODELO_MULTIMEDIA manda", () => {
  assert.equal(modeloMultimedia(OR, {}), MODELO_MULTIMEDIA_OPENROUTER);
  assert.equal(modeloMultimedia(OAI, {}), "gpt-4o-mini");
  assert.equal(modeloMultimedia(OR, { MODELO_MULTIMEDIA: "openai/gpt-4o-audio-preview" }), "openai/gpt-4o-audio-preview");
});

test("092: formato de audio según el MIME (las notas de voz de WhatsApp son ogg/opus)", () => {
  assert.equal(formatoDeAudio("audio/ogg; codecs=opus"), "ogg");
  assert.equal(formatoDeAudio("audio/mpeg"), "mp3");
  assert.equal(formatoDeAudio("audio/mp4"), "m4a");
  assert.equal(formatoDeAudio(null), "ogg");
});

test("092: una nota de voz se transcribe y entra como texto del cliente", async () => {
  const { pensarCon, llamadas } = falso("Hola, quiero dos Bravazas para delivery a Surco");
  const t = await entenderAdjunto(
    { id: "m1", type: "audio", mediaId: "ma_1", mimeType: "audio/ogg; codecs=opus" },
    OR,
    { pensarCon, bajarCon: archivo("audio/ogg; codecs=opus"), env: {} }
  );
  assert.equal(t, "[Nota de voz del cliente, transcrita]: «Hola, quiero dos Bravazas para delivery a Surco»");
  assert.equal(llamadas[0]!.model, MODELO_MULTIMEDIA_OPENROUTER);
  const partes = (llamadas[0]!.messages[0] as { content: { type: string; input_audio?: { format: string; data: string } }[] }).content;
  assert.equal(partes[1]!.type, "input_audio");
  assert.equal(partes[1]!.input_audio!.format, "ogg");
  assert.ok(partes[1]!.input_audio!.data.length > 0);
});

test("092: una foto se describe (con su pie de foto)", async () => {
  const { pensarCon, llamadas } = falso("Captura de Yape por S/ 74 a Bravazo Burger SAC, hoy 8:15 pm.");
  const t = await entenderAdjunto(
    { id: "m2", type: "image", mediaId: "ma_2", mimeType: "image/jpeg", caption: "ya pagué" },
    OR,
    { pensarCon, bajarCon: archivo("image/jpeg"), env: {} }
  );
  assert.equal(t, "[El cliente envió una foto con el texto «ya pagué». Lo que se ve en la foto: Captura de Yape por S/ 74 a Bravazo Burger SAC, hoy 8:15 pm.]");
  const partes = (llamadas[0]!.messages[0] as { content: { type: string; image_url?: { url: string } }[] }).content;
  assert.match(partes[1]!.image_url!.url, /^data:image\/jpeg;base64,/);
});

test("092: si algo falla, null (el agente pide que se lo escriban, como antes)", async () => {
  const msg = { id: "m3", type: "audio", mediaId: "ma_3", mimeType: "audio/ogg" };
  // el proveedor no acepta audio
  assert.equal(await entenderAdjunto(msg, OAI, { pensarCon: falso(new Error("CRM 400: audio no soportado")).pensarCon, bajarCon: archivo("audio/ogg"), env: {} }), null);
  // no se pudo bajar
  assert.equal(await entenderAdjunto(msg, OR, { pensarCon: falso("x").pensarCon, bajarCon: async () => null, env: {} }), null);
  // demasiado grande: ni se llama al modelo
  const grande = falso("x");
  assert.equal(await entenderAdjunto(msg, OR, { pensarCon: grande.pensarCon, bajarCon: archivo("audio/ogg", MAX_AUDIO_BYTES + 1), env: {} }), null);
  assert.equal(grande.llamadas.length, 0);
  // no se entiende nada
  assert.equal(await entenderAdjunto(msg, OR, { pensarCon: falso("[inaudible]").pensarCon, bajarCon: archivo("audio/ogg"), env: {} }), null);
  // sin adjunto o de otro tipo
  assert.equal(await entenderAdjunto({ id: "m4", type: "text" }, OR, { pensarCon: falso("x").pensarCon, env: {} }), null);
  assert.equal(await entenderAdjunto({ id: "m5", type: "image", mediaId: "ma_5" }, OR, { pensarCon: falso("x").pensarCon, bajarCon: archivo("application/pdf"), env: {} }), null);
});
