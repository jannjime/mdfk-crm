import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { requireBotKey, resolveInstanceOrg } from "@/server/bot/auth";
import { PreguntaError, registrarPregunta } from "@/server/preguntas";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  conversationId: z.string().min(1),
  pregunta: z.string().trim().min(1).max(500),
  mensajeCliente: z.string().max(2000).nullish(),
});

/**
 * 085 — El cerebro registra una pregunta que no supo responder. El CRM la
 * agrupa con las iguales, deja una nota en el hilo y avisa al dueño.
 */
export async function POST(req: Request) {
  const denied = requireBotKey(req);
  if (denied) return denied;
  const organizationId = await resolveInstanceOrg();
  if (!organizationId) return apiError(409, "no_org", "La instancia aún no tiene organización");
  const body = await parseBody(req, bodySchema);
  if (!body.ok) return body.response;
  try {
    const r = await registrarPregunta({
      organizationId,
      conversationId: body.data.conversationId,
      pregunta: body.data.pregunta,
      mensajeCliente: body.data.mensajeCliente ?? null,
    });
    return Response.json(r, { status: r.nueva ? 201 : 200 });
  } catch (err) {
    if (err instanceof PreguntaError) return apiError(err.status, err.code, err.message);
    throw err;
  }
}
