import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { RUBROS, type ClaveRubro } from "@/lib/rubros";
import { estadoAgenda, getNegocio, saveNegocio } from "@/server/negocio";

export const dynamic = "force-dynamic";

/** 090 — El tipo de negocio y sus módulos (hoy: la agenda de citas). */
export const GET = withAuth(async (session) => {
  const negocio = await getNegocio(session.organizationId);
  return Response.json({ negocio, agenda: estadoAgenda() });
});

const CLAVES = RUBROS.map((r) => r.clave) as [ClaveRubro, ...ClaveRubro[]];
const putSchema = z.object({
  tipo: z.enum(CLAVES),
  agenda: z.boolean(),
});

export const PUT = withAuth(async (session, req: Request) => {
  if (!canConfigure(session.role)) {
    return apiError(403, "forbidden", "Solo quien administra puede cambiar el tipo de negocio");
  }
  const body = await parseBody(req, putSchema);
  if (!body.ok) return body.response;
  await saveNegocio(session.organizationId, body.data);
  return Response.json({ ok: true, negocio: body.data, agenda: estadoAgenda() });
});
