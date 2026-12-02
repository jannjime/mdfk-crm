import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { ESTADOS_PEDIDO } from "@/lib/pedidos";
import type { SessionContext } from "@/lib/auth/session";
import { businessTimezone, resolvePeriod } from "@/server/analytics/period";
import { pedidosApagados, pedidosEnabled } from "@/server/pedidos/flag";
import {
  borrarProducto,
  cambiarEstado,
  crearPedido,
  crearProducto,
  editarProducto,
  guardarZonas,
  listarMenu,
  listarPedidos,
  listarZonas,
  marcarPagado,
  obtenerPedido,
  PedidoError,
  resumenDelDia,
} from "@/server/pedidos";

/** 097 — Handlers de la pantalla Pedidos y del Menú. 404 con el módulo apagado. */

function errorDe(err: unknown): Response {
  if (err instanceof PedidoError) {
    return Response.json({ error: { code: err.code, message: err.message }, ...err.extra }, { status: err.status });
  }
  throw err;
}

const soloQuienConfigura = (s: SessionContext) =>
  canConfigure(s.role) ? null : apiError(403, "forbidden", "Solo quien administra puede editar el menú");

export async function inicioDelDia(organizationId: string, ahora = new Date()): Promise<Date> {
  const tz = await businessTimezone(organizationId);
  const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(ahora);
  return resolvePeriod({ timezone: tz, from: hoy, to: hoy, now: ahora }).start;
}

export async function GET_PEDIDOS(session: SessionContext): Promise<Response> {
  if (!pedidosEnabled()) return pedidosApagados();
  const desde = await inicioDelDia(session.organizationId);
  const [pedidos, resumen] = await Promise.all([
    listarPedidos(session.organizationId, desde),
    resumenDelDia(session.organizationId, desde),
  ]);
  return Response.json({ pedidos, resumen });
}

const lineaSchema = z.object({
  productoId: z.string().min(1).nullish(),
  nombre: z.string().trim().min(1).max(120).nullish(),
  cantidad: z.number().int().min(1).max(99),
  notas: z.string().trim().max(300).nullish(),
});

export const nuevoPedidoSchema = z.object({
  conversationId: z.string().min(1).nullish(),
  clienteNombre: z.string().trim().max(120).nullish(),
  clienteTelefono: z.string().trim().max(30).nullish(),
  items: z.array(lineaSchema).min(1).max(40),
  entrega: z.enum(["delivery", "recojo"]),
  direccion: z.string().trim().max(300).nullish(),
  zona: z.string().trim().max(80).nullish(),
  referencia: z.string().trim().max(300).nullish(),
  pago: z.string().trim().max(40).nullish(),
  notas: z.string().trim().max(500).nullish(),
});

export async function POST_PEDIDO(session: SessionContext, req: Request): Promise<Response> {
  if (!pedidosEnabled()) return pedidosApagados();
  const body = await parseBody(req, nuevoPedidoSchema);
  if (!body.ok) return body.response;
  try {
    const pedido = await crearPedido(session.organizationId, { ...body.data, origen: "equipo" });
    return Response.json({ pedido }, { status: 201 });
  } catch (err) {
    return errorDe(err);
  }
}

const patchPedido = z.object({
  estado: z.enum(ESTADOS_PEDIDO).optional(),
  pagado: z.boolean().optional(),
  avisar: z.boolean().optional(),
});

export async function PATCH_PEDIDO(session: SessionContext, req: Request, id: string): Promise<Response> {
  if (!pedidosEnabled()) return pedidosApagados();
  const body = await parseBody(req, patchPedido);
  if (!body.ok) return body.response;
  try {
    if (body.data.pagado !== undefined) await marcarPagado(session.organizationId, id, body.data.pagado);
    if (body.data.estado) {
      const r = await cambiarEstado(session.organizationId, id, body.data.estado, { avisar: body.data.avisar });
      return Response.json({ pedido: r.pedido, aviso: r.aviso });
    }
    return Response.json({ pedido: await obtenerPedido(session.organizationId, id) });
  } catch (err) {
    return errorDe(err);
  }
}

// ---------------------------------------------------------------- Menú

const productoSchema = z.object({
  nombre: z.string().trim().min(1).max(120),
  descripcion: z.string().trim().max(500).nullish(),
  categoria: z.string().trim().max(60).nullish(),
  precioCents: z.number().int().min(0).max(100_000_00),
  disponible: z.boolean().optional(),
});

export async function GET_MENU(session: SessionContext): Promise<Response> {
  if (!pedidosEnabled()) return pedidosApagados();
  const [productos, zonas] = await Promise.all([listarMenu(session.organizationId), listarZonas(session.organizationId)]);
  return Response.json({ productos, zonas });
}

export async function POST_MENU(session: SessionContext, req: Request): Promise<Response> {
  if (!pedidosEnabled()) return pedidosApagados();
  const no = soloQuienConfigura(session);
  if (no) return no;
  const body = await parseBody(req, productoSchema);
  if (!body.ok) return body.response;
  return Response.json({ producto: await crearProducto(session.organizationId, body.data) }, { status: 201 });
}

export async function PATCH_MENU(session: SessionContext, req: Request, id: string): Promise<Response> {
  if (!pedidosEnabled()) return pedidosApagados();
  // «Agotado hoy» lo puede marcar cualquiera del equipo; lo demás, quien configura.
  const body = await parseBody(req, productoSchema.partial());
  if (!body.ok) return body.response;
  const soloDisponible = Object.keys(body.data).every((k) => k === "disponible");
  if (!soloDisponible) {
    const no = soloQuienConfigura(session);
    if (no) return no;
  }
  try {
    return Response.json({ producto: await editarProducto(session.organizationId, id, body.data) });
  } catch (err) {
    return errorDe(err);
  }
}

export async function DELETE_MENU(session: SessionContext, id: string): Promise<Response> {
  if (!pedidosEnabled()) return pedidosApagados();
  const no = soloQuienConfigura(session);
  if (no) return no;
  try {
    await borrarProducto(session.organizationId, id);
    return Response.json({ ok: true });
  } catch (err) {
    return errorDe(err);
  }
}

const zonasSchema = z.object({
  zonas: z
    .array(z.object({ nombre: z.string().trim().min(1).max(80), costoCents: z.number().int().min(0).max(10_000_00) }))
    .max(60),
});

export async function PUT_ZONAS(session: SessionContext, req: Request): Promise<Response> {
  if (!pedidosEnabled()) return pedidosApagados();
  const no = soloQuienConfigura(session);
  if (no) return no;
  const body = await parseBody(req, zonasSchema);
  if (!body.ok) return body.response;
  return Response.json({ zonas: await guardarZonas(session.organizationId, body.data.zonas) });
}
