import { apiError, withAuth } from "@/lib/api";
import { demoActiva, limpiarDemo } from "@/server/demo";

export const dynamic = "force-dynamic";

/** 102 — «Dejar limpia ahora»: borra el negocio de la demo y vuelve a empezar. */
export const POST = withAuth(async (session) => {
  if (!demoActiva()) return new Response(null, { status: 404 });
  if (session.role !== "owner") return apiError(403, "forbidden", "Solo el dueño de la demo puede limpiarla");
  await limpiarDemo();
  return Response.json({ ok: true });
});
