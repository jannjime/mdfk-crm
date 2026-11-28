import { withAuth } from "@/lib/api";
import { contarPendientes, listarPreguntas } from "@/server/preguntas";

export const dynamic = "force-dynamic";

const ESTADOS = ["pendiente", "respondida", "descartada", "todas"] as const;

/** 085 — Agente → Preguntas. `?estado=pendiente|respondida|descartada|todas`. */
export const GET = withAuth(async (session, req: Request) => {
  const pedido = new URL(req.url).searchParams.get("estado");
  const estado = ESTADOS.find((e) => e === pedido) ?? "pendiente";
  const [preguntas, pendientes] = await Promise.all([
    listarPreguntas(session.organizationId, estado),
    contarPendientes(session.organizationId),
  ]);
  return Response.json({ preguntas, pendientes });
});
