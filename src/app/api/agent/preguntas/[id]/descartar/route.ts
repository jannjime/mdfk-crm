import { apiError, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { descartarPregunta, PreguntaError } from "@/server/preguntas";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** 085 — No era una pregunta de verdad (o no aplica): sale de la lista. */
export const POST = withAuth(async (session, _req: Request, ctx: Params) => {
  if (!canConfigure(session.role)) {
    return apiError(403, "forbidden", "Solo quien administra puede descartar preguntas");
  }
  const { id } = await ctx.params;
  try {
    await descartarPregunta(session.organizationId, id);
    return Response.json({ ok: true });
  } catch (err) {
    if (err instanceof PreguntaError) return apiError(err.status, err.code, err.message);
    throw err;
  }
});
