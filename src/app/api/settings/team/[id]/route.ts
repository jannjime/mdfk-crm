import { apiError, withAuth } from "@/lib/api";
import { eliminarMiembro, TeamError } from "@/server/team";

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
