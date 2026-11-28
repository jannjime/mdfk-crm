import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { respuestaSchema } from "@/lib/preguntas";
import { PreguntaError, responderPregunta } from "@/server/preguntas";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** 085 — Responder una vez: pregunta frecuente + envío a quienes esperaban. */
export const POST = withAuth(async (session, req: Request, ctx: Params) => {
  if (!canConfigure(session.role)) {
    return apiError(403, "forbidden", "Solo quien administra puede responder preguntas frecuentes");
  }
  const { id } = await ctx.params;
  const body = await parseBody(req, respuestaSchema);
  if (!body.ok) return body.response;
  try {
    return Response.json(await responderPregunta(session.organizationId, id, body.data));
  } catch (err) {
    if (err instanceof PreguntaError) return apiError(err.status, err.code, err.message);
    throw err;
  }
});
