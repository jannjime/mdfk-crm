import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { RUBROS, type ClaveRubro } from "@/lib/rubros";
import { estadoAgenda, estadoPedidos, getNegocio, saveNegocio } from "@/server/negocio";

export const dynamic = "force-dynamic";

/** 090 — El tipo de negocio y sus módulos (hoy: la agenda de citas). */
export const GET = withAuth(async (session) => {
  const negocio = await getNegocio(session.organizationId);
  return Response.json({ negocio, agenda: estadoAgenda(), pedidos: estadoPedidos() });
});

const CLAVES = RUBROS.map((r) => r.clave) as [ClaveRubro, ...ClaveRubro[]];
const putSchema = z.object({
  tipo: z.enum(CLAVES),
  agenda: z.boolean(),
  /** 097 — Opcional para no romper a quien ya llama sin él: entonces se conserva. */
  pedidos: z.boolean().optional(),
});

export const PUT = withAuth(async (session, req: Request) => {
  if (!canConfigure(session.role)) {
    return apiError(403, "forbidden", "Solo quien administra puede cambiar el tipo de negocio");
  }
  const body = await parseBody(req, putSchema);
  if (!body.ok) return body.response;
  const previo = await getNegocio(session.organizationId);
  const negocio = { ...body.data, pedidos: body.data.pedidos ?? previo.pedidos };
  await saveNegocio(session.organizationId, negocio);
  return Response.json({ ok: true, negocio, agenda: estadoAgenda(), pedidos: estadoPedidos() });
});
