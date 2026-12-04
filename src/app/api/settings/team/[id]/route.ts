import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { cambiarRol, eliminarMiembro, TeamError } from "@/server/team";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** 087 — Quitar a alguien del equipo (solo el propietario). */
export const DELETE = withAuth(async (session, _req: Request, ctx: Params) => {
  if (session.role !== "owner") {
    return apiError(403, "forbidden", "Solo el propietario puede eliminar cuentas");
  }
  const { id } = await ctx.params;
  try {
    const r = await eliminarMiembro(session.organizationId, session.userId, id);
    return Response.json({ ok: true, ...r });
  } catch (err) {
    if (err instanceof TeamError) return apiError(err.status, err.code, err.message);
    throw err;
  }
});

const rolSchema = z.object({ role: z.enum(["admin", "member"]) });

/** 102 — Cambiar el rol de alguien del equipo (solo el propietario). */
export const PATCH = withAuth(async (session, req: Request, ctx: Params) => {
  if (session.role !== "owner") {
    return apiError(403, "forbidden", "Solo el propietario puede cambiar roles");
  }
  const body = await parseBody(req, rolSchema);
  if (!body.ok) return body.response;
  const { id } = await ctx.params;
  try {
    await cambiarRol(session.organizationId, session.userId, id, body.data.role);
    return Response.json({ ok: true });
  } catch (err) {
    if (err instanceof TeamError) return apiError(err.status, err.code, err.message);
    throw err;
  }
});
