import { apiError, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import * as h from "@/server/http/agent-simulate";

export const dynamic = "force-dynamic";
// Cada turno espera al cerebro real (hasta ~90 s por línea; 240 s si sigue pensando).
export const maxDuration = 300;

/**
 * 096 — «Probar el agente» desde la pantalla Agente: el mismo handler que la
 * API v1 (`/api/v1/agent/simulate`), con la sesión. Solo quien configura:
 * cada simulación gasta saldo de IA.
 */
export const POST = withAuth(async (session, req: Request) => {
  if (!canConfigure(session.role)) {
    return apiError(403, "forbidden", "Solo quien administra puede probar el agente");
  }
  return h.POST(session, req);
});
