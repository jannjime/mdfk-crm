import { apiError, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { exportarClientes, nombreDeArchivo } from "@/server/contacts-export";

export const dynamic = "force-dynamic";

/**
 * 088 — Descarga la base de clientes en Excel. Solo quien administra: es la
 * base completa con teléfonos, y un miembro del equipo atiende la Bandeja,
 * no necesita llevársela.
 */
export const GET = withAuth(async (session) => {
  if (!canConfigure(session.role)) {
    return apiError(403, "forbidden", "Solo quien administra puede exportar los clientes");
  }
  const { archivo, total } = await exportarClientes(session.organizationId);
  return new Response(archivo, {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="${nombreDeArchivo()}"`,
      "cache-control": "no-store",
      "x-total-contactos": String(total),
    },
  });
});
