import { apiError } from "@/lib/api";
import { formatMoneyCents } from "@/lib/money";
import { requireBotKey, resolveInstanceOrg } from "@/server/bot/auth";
import { getBranding } from "@/server/branding";
import { pedidosApagados, pedidosEnabled } from "@/server/pedidos/flag";
import { listarMenu, listarZonas } from "@/server/pedidos";

export const dynamic = "force-dynamic";

/**
 * 097 — El menú para el agente: SOLO lo disponible hoy, con precio, y las
 * zonas de reparto con su costo. Con esto el agente ofrece y arma el pedido;
 * el total lo calcula el CRM al registrarlo (`POST /api/bot/pedidos`).
 */
export async function GET(req: Request) {
  const denied = requireBotKey(req);
  if (denied) return denied;
  if (!pedidosEnabled()) return pedidosApagados();
  const organizationId = await resolveInstanceOrg();
  if (!organizationId) return apiError(409, "no_org", "La instancia aún no tiene organización");
  const [menu, zonas, branding] = await Promise.all([
    listarMenu(organizationId),
    listarZonas(organizationId),
    getBranding(organizationId),
  ]);
  const moneda = branding.currency;
  return Response.json({
    moneda,
    productos: menu
      .filter((m) => m.disponible)
      .map((m) => ({
        id: m.id,
        nombre: m.nombre,
        categoria: m.categoria,
        descripcion: m.descripcion,
        precio: formatMoneyCents(m.precioCents, moneda),
      })),
    agotados: menu.filter((m) => !m.disponible).map((m) => m.nombre),
    zonas: zonas.map((z) => ({ nombre: z.nombre, costo: formatMoneyCents(z.costoCents, moneda) })),
  });
}
