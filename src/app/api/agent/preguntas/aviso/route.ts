import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { avisoSchema } from "@/lib/preguntas";
import { guardarAviso, leerAviso, PreguntaError } from "@/server/preguntas";

export const dynamic = "force-dynamic";

/** 085 — A qué WhatsApp personal llega el aviso de una pregunta nueva. */
export const GET = withAuth(async (session) => Response.json(await leerAviso(session.organizationId)));

export const PUT = withAuth(async (session, req: Request) => {
  if (!canConfigure(session.role)) {
    return apiError(403, "forbidden", "Solo quien administra puede cambiar el aviso");
  }
  const body = await parseBody(req, avisoSchema);
  if (!body.ok) return body.response;
  try {
    return Response.json(await guardarAviso(session.organizationId, body.data));
  } catch (err) {
    if (err instanceof PreguntaError) return apiError(err.status, err.code, err.message);
    throw err;
  }
});
