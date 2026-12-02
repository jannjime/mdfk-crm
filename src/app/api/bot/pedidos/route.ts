import { apiError, parseBody } from "@/lib/api";
import { formatMoneyCents } from "@/lib/money";
import { requireBotKey, resolveInstanceOrg } from "@/server/bot/auth";
import { nuevoPedidoSchema } from "@/server/http/pedidos";
import { pedidosApagados, pedidosEnabled } from "@/server/pedidos/flag";
import { crearPedido, PedidoError } from "@/server/pedidos";

export const dynamic = "force-dynamic";

const cuerpo = nuevoPedidoSchema.extend({
  conversationId: nuevoPedidoSchema.shape.conversationId.unwrap().unwrap(),
});

/**
 * 097 — El agente registra el pedido que el cliente confirmó. Manda QUÉ se
 * pidió; el CRM pone precios (del menú) y delivery (de la zona) y devuelve el
 * total. Los errores traen lo que el agente necesita para corregir: los
 * productos disponibles o las zonas de reparto.
 */
export async function POST(req: Request) {
  const denied = requireBotKey(req);
  if (denied) return denied;
  if (!pedidosEnabled()) return pedidosApagados();
  const organizationId = await resolveInstanceOrg();
  if (!organizationId) return apiError(409, "no_org", "La instancia aún no tiene organización");
  const body = await parseBody(req, cuerpo);
  if (!body.ok) return body.response;
  try {
    const p = await crearPedido(organizationId, { ...body.data, origen: "agente" });
    const f = (c: number) => formatMoneyCents(c, p.currency);
    return Response.json(
      {
        pedido: {
          id: p.id,
          numero: p.numero,
          entrega: p.entrega,
          items: p.items.map((i) => ({ nombre: i.nombre, cantidad: i.cantidad, precio: f(i.precioUnitCents), notas: i.notas })),
          subtotal: f(p.subtotalCents),
          delivery: f(p.deliveryCents),
          total: f(p.totalCents),
        },
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof PedidoError) {
      return Response.json({ error: { code: err.code, message: err.message }, ...err.extra }, { status: err.status });
    }
    throw err;
  }
}
