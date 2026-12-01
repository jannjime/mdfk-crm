import { apiError, withAuth } from "@/lib/api";
import { getDb } from "@/lib/db";
import { DEMOS, demoParaTipo, isDomainEmpty, seedDemo } from "@/server/seed/demo";
import { getNegocio } from "@/server/negocio";

export const dynamic = "force-dynamic";

/**
 * Carga el negocio demo (FR-075) del tipo de negocio elegido (091). Solo con la BD de dominio vacía — la
 * versión por script (`pnpm seed:demo`) permite recargar con --force.
 */
export const POST = withAuth(async (session) => {
  const db = getDb();
  const empty = await isDomainEmpty(db, session.organizationId);
  if (!empty) {
    return apiError(
      409,
      "not_empty",
      "Ya hay datos en la organización; la demo solo se carga con la base vacía"
    );
  }
  // 091 — La demo del rubro: un restaurante ve una hamburguesería, no una
  // ferretería.
  const { tipo } = await getNegocio(session.organizationId);
  const result = await seedDemo(db, session.organizationId, DEMOS[demoParaTipo(tipo)]);
  return Response.json({ ok: true, ...result });
});
