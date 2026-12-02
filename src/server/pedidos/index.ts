import { and, asc, desc, eq, gte, inArray, max, notInArray, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import {
  avisoDeEstado,
  calcularTotales,
  ESTADOS_PEDIDO,
  normalizar,
  transicionValida,
  type Entrega,
  type EstadoPedido,
} from "@/lib/pedidos";
import { getBranding } from "@/server/branding";
import { sendText } from "@/server/inbox/send";

/**
 * 097 — Toma de pedidos. El CRM es quien pone los precios: el agente manda
 * QUÉ pidió el cliente (productos del menú y cantidades) y el CRM calcula el
 * total con el menú y la zona de reparto. Así la IA no puede inventar un
 * precio ni un costo de delivery.
 */
export class PedidoError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly extra: Record<string, unknown> = {}
  ) {
    super(message);
  }
}

type Db = ReturnType<typeof getDb>;

// ---------------------------------------------------------------- Menú

export type ProductoDto = {
  id: string;
  nombre: string;
  descripcion: string | null;
  categoria: string | null;
  precioCents: number;
  disponible: boolean;
  orden: number;
};

function aProducto(f: typeof schema.menuItem.$inferSelect): ProductoDto {
  return {
    id: f.id,
    nombre: f.nombre,
    descripcion: f.descripcion,
    categoria: f.categoria,
    precioCents: f.precioCents,
    disponible: f.disponible,
    orden: f.orden,
  };
}

export async function listarMenu(organizationId: string): Promise<ProductoDto[]> {
  const filas = await getDb()
    .select()
    .from(schema.menuItem)
    .where(scoped(schema.menuItem.organizationId, organizationId))
    .orderBy(asc(schema.menuItem.orden), asc(schema.menuItem.createdAt));
  return filas.map(aProducto);
}

export type ProductoInput = {
  nombre: string;
  descripcion?: string | null;
  categoria?: string | null;
  precioCents: number;
  disponible?: boolean;
};

export async function crearProducto(organizationId: string, p: ProductoInput): Promise<ProductoDto> {
  const db = getDb();
  const [ultimo] = await db
    .select({ n: max(schema.menuItem.orden) })
    .from(schema.menuItem)
    .where(scoped(schema.menuItem.organizationId, organizationId));
  const [fila] = await db
    .insert(schema.menuItem)
    .values({
      id: newId("menuItem"),
      organizationId,
      nombre: p.nombre.trim(),
      descripcion: p.descripcion?.trim() || null,
      categoria: p.categoria?.trim() || null,
      precioCents: p.precioCents,
      disponible: p.disponible ?? true,
      orden: (ultimo?.n ?? -1) + 1,
    })
    .returning();
  return aProducto(fila!);
}

export async function editarProducto(
  organizationId: string,
  id: string,
  p: Partial<ProductoInput>
): Promise<ProductoDto> {
  const set: Partial<typeof schema.menuItem.$inferInsert> = { updatedAt: new Date() };
  if (p.nombre !== undefined) set.nombre = p.nombre.trim();
  if (p.descripcion !== undefined) set.descripcion = p.descripcion?.trim() || null;
  if (p.categoria !== undefined) set.categoria = p.categoria?.trim() || null;
  if (p.precioCents !== undefined) set.precioCents = p.precioCents;
  if (p.disponible !== undefined) set.disponible = p.disponible;
  const [fila] = await getDb()
    .update(schema.menuItem)
    .set(set)
    .where(and(scoped(schema.menuItem.organizationId, organizationId), eq(schema.menuItem.id, id)))
    .returning();
  if (!fila) throw new PedidoError(404, "not_found", "Ese producto ya no está en el menú");
  return aProducto(fila);
}

export async function borrarProducto(organizationId: string, id: string): Promise<void> {
  const r = await getDb()
    .delete(schema.menuItem)
    .where(and(scoped(schema.menuItem.organizationId, organizationId), eq(schema.menuItem.id, id)))
    .returning({ id: schema.menuItem.id });
  if (!r[0]) throw new PedidoError(404, "not_found", "Ese producto ya no está en el menú");
}

// ---------------------------------------------------------------- Zonas

export type ZonaDto = { id: string; nombre: string; costoCents: number };

export async function listarZonas(organizationId: string): Promise<ZonaDto[]> {
  const filas = await getDb()
    .select()
    .from(schema.zonaDelivery)
    .where(scoped(schema.zonaDelivery.organizationId, organizationId))
    .orderBy(asc(schema.zonaDelivery.createdAt));
  return filas.map((z) => ({ id: z.id, nombre: z.nombre, costoCents: z.costoCents }));
}

/** Reemplaza todas las zonas de una vez (la pantalla las edita como lista). */
export async function guardarZonas(
  organizationId: string,
  zonas: { nombre: string; costoCents: number }[]
): Promise<ZonaDto[]> {
  const db = getDb();
  await db.transaction(async (tx) => {
    await tx.delete(schema.zonaDelivery).where(scoped(schema.zonaDelivery.organizationId, organizationId));
    const vistas = new Set<string>();
    const filas = zonas
      .filter((z) => {
        const k = normalizar(z.nombre);
        if (!k || vistas.has(k)) return false;
        vistas.add(k);
        return true;
      })
      .map((z) => ({ id: newId("zonaDelivery"), organizationId, nombre: z.nombre.trim(), costoCents: z.costoCents }));
    if (filas.length) await tx.insert(schema.zonaDelivery).values(filas);
  });
  return listarZonas(organizationId);
}

// ---------------------------------------------------------------- Pedidos

export type PedidoItemDto = {
  nombre: string;
  precioUnitCents: number;
  cantidad: number;
  notas: string | null;
};

export type PedidoDto = {
  id: string;
  numero: number;
  estado: EstadoPedido;
  entrega: Entrega;
  clienteNombre: string | null;
  clienteTelefono: string | null;
  contactId: string | null;
  conversationId: string | null;
  direccion: string | null;
  zona: string | null;
  referencia: string | null;
  pago: string | null;
  pagado: boolean;
  notas: string | null;
  subtotalCents: number;
  deliveryCents: number;
  totalCents: number;
  currency: string;
  origen: "agente" | "equipo";
  createdAt: string;
  updatedAt: string;
  items: PedidoItemDto[];
};

export type NuevoPedido = {
  conversationId?: string | null;
  contactId?: string | null;
  clienteNombre?: string | null;
  clienteTelefono?: string | null;
  items: { productoId?: string | null; nombre?: string | null; cantidad: number; notas?: string | null }[];
  entrega: Entrega;
  direccion?: string | null;
  zona?: string | null;
  referencia?: string | null;
  pago?: string | null;
  notas?: string | null;
  origen: "agente" | "equipo";
};

/** Busca un producto del menú por id o por nombre (exacto, luego «contiene»). */
export function encontrarProducto(
  menu: ProductoDto[],
  ref: { productoId?: string | null; nombre?: string | null }
): ProductoDto | null {
  if (ref.productoId) return menu.find((m) => m.id === ref.productoId) ?? null;
  const n = normalizar(ref.nombre ?? "");
  if (!n) return null;
  const exacto = menu.find((m) => normalizar(m.nombre) === n);
  if (exacto) return exacto;
  const parecidos = menu.filter((m) => normalizar(m.nombre).includes(n) || n.includes(normalizar(m.nombre)));
  return parecidos.length === 1 ? parecidos[0]! : null;
}

/** El costo de reparto de una zona. Sin zonas configuradas, el delivery no cobra. */
export function costoDeZona(
  zonas: ZonaDto[],
  zona: string | null | undefined
): { ok: true; costoCents: number; nombre: string | null } | { ok: false } {
  if (zonas.length === 0) return { ok: true, costoCents: 0, nombre: zona?.trim() || null };
  const n = normalizar(zona ?? "");
  const z = zonas.find((x) => normalizar(x.nombre) === n) ?? zonas.find((x) => n && (n.includes(normalizar(x.nombre)) || normalizar(x.nombre).includes(n)));
  return z ? { ok: true, costoCents: z.costoCents, nombre: z.nombre } : { ok: false };
}

async function itemsDe(db: Db, pedidoIds: string[]): Promise<Map<string, PedidoItemDto[]>> {
  const out = new Map<string, PedidoItemDto[]>();
  if (!pedidoIds.length) return out;
  const filas = await db
    .select()
    .from(schema.pedidoItem)
    .where(inArray(schema.pedidoItem.pedidoId, pedidoIds));
  for (const f of filas) {
    const lista = out.get(f.pedidoId) ?? [];
    lista.push({ nombre: f.nombre, precioUnitCents: f.precioUnitCents, cantidad: f.cantidad, notas: f.notas });
    out.set(f.pedidoId, lista);
  }
  return out;
}

function aPedido(f: typeof schema.pedido.$inferSelect, items: PedidoItemDto[]): PedidoDto {
  return {
    id: f.id,
    numero: f.numero,
    estado: f.estado,
    entrega: f.entrega,
    clienteNombre: f.clienteNombre,
    clienteTelefono: f.clienteTelefono,
    contactId: f.contactId,
    conversationId: f.conversationId,
    direccion: f.direccion,
    zona: f.zona,
    referencia: f.referencia,
    pago: f.pago,
    pagado: f.pagado,
    notas: f.notas,
    subtotalCents: f.subtotalCents,
    deliveryCents: f.deliveryCents,
    totalCents: f.totalCents,
    currency: f.currency,
    origen: f.origen,
    createdAt: f.createdAt.toISOString(),
    updatedAt: f.updatedAt.toISOString(),
    items,
  };
}

export async function crearPedido(organizationId: string, input: NuevoPedido): Promise<PedidoDto> {
  const db = getDb();
  if (!input.items.length) throw new PedidoError(422, "sin_productos", "El pedido no tiene productos");

  const [menu, zonas, branding] = await Promise.all([
    listarMenu(organizationId),
    listarZonas(organizationId),
    getBranding(organizationId),
  ]);

  // Cada línea con su producto del menú: precio del CRM, no del modelo.
  const lineas: { producto: ProductoDto; cantidad: number; notas: string | null }[] = [];
  const noEncontrados: string[] = [];
  const agotados: string[] = [];
  for (const it of input.items) {
    const p = encontrarProducto(menu, it);
    if (!p) noEncontrados.push(it.nombre ?? it.productoId ?? "?");
    else if (!p.disponible) agotados.push(p.nombre);
    else lineas.push({ producto: p, cantidad: it.cantidad, notas: it.notas?.trim() || null });
  }
  const disponibles = menu.filter((m) => m.disponible).map((m) => m.nombre);
  if (noEncontrados.length) {
    throw new PedidoError(422, "producto_no_existe", `No está en el menú: ${noEncontrados.join(", ")}`, { disponibles });
  }
  if (agotados.length) {
    throw new PedidoError(409, "agotado", `Agotado hoy: ${agotados.join(", ")}`, { disponibles });
  }

  let deliveryCents = 0;
  let zona: string | null = null;
  if (input.entrega === "delivery") {
    if (!input.direccion?.trim()) {
      throw new PedidoError(422, "falta_direccion", "Para delivery falta la dirección");
    }
    const c = costoDeZona(zonas, input.zona);
    if (!c.ok) {
      throw new PedidoError(422, "fuera_de_zona", `No hacemos delivery a «${input.zona ?? ""}»`, {
        zonas: zonas.map((z) => ({ nombre: z.nombre, costoCents: z.costoCents })),
      });
    }
    deliveryCents = c.costoCents;
    zona = c.nombre;
  }

  const t = calcularTotales(
    lineas.map((l) => ({ precioUnitCents: l.producto.precioCents, cantidad: l.cantidad })),
    deliveryCents
  );

  // Cliente: el de la conversación, si viene.
  let contactId = input.contactId ?? null;
  let clienteNombre = input.clienteNombre ?? null;
  let clienteTelefono = input.clienteTelefono ?? null;
  if (input.conversationId) {
    const [conv] = await db
      .select({ contactId: schema.conversation.contactId, nombre: schema.contact.name, phone: schema.contact.phone })
      .from(schema.conversation)
      .innerJoin(schema.contact, eq(schema.contact.id, schema.conversation.contactId))
      .where(and(scoped(schema.conversation.organizationId, organizationId), eq(schema.conversation.id, input.conversationId)))
      .limit(1);
    if (!conv) throw new PedidoError(404, "not_found", "Conversación no encontrada");
    contactId = conv.contactId;
    clienteNombre = clienteNombre ?? conv.nombre;
    clienteTelefono = clienteTelefono ?? (conv.phone ? `+${conv.phone}` : null);
  }

  const id = newId("pedido");
  await db.transaction(async (tx) => {
    // El número correlativo, sin carreras entre dos pedidos simultáneos.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"pedido:" + organizationId}))`);
    const [ultimo] = await tx
      .select({ n: max(schema.pedido.numero) })
      .from(schema.pedido)
      .where(scoped(schema.pedido.organizationId, organizationId));
    await tx.insert(schema.pedido).values({
      id,
      organizationId,
      numero: (ultimo?.n ?? 0) + 1,
      contactId,
      conversationId: input.conversationId ?? null,
      clienteNombre,
      clienteTelefono,
      entrega: input.entrega,
      direccion: input.direccion?.trim() || null,
      zona,
      referencia: input.referencia?.trim() || null,
      pago: input.pago?.trim() || null,
      notas: input.notas?.trim() || null,
      subtotalCents: t.subtotalCents,
      deliveryCents: t.deliveryCents,
      totalCents: t.totalCents,
      currency: branding.currency,
      origen: input.origen,
    });
    await tx.insert(schema.pedidoItem).values(
      lineas.map((l) => ({
        id: newId("pedidoItem"),
        organizationId,
        pedidoId: id,
        menuItemId: l.producto.id,
        nombre: l.producto.nombre,
        precioUnitCents: l.producto.precioCents,
        cantidad: l.cantidad,
        notas: l.notas,
      }))
    );
  });
  const p = await obtenerPedido(organizationId, id);
  return p!;
}

export async function obtenerPedido(organizationId: string, id: string): Promise<PedidoDto | null> {
  const db = getDb();
  const [f] = await db
    .select()
    .from(schema.pedido)
    .where(and(scoped(schema.pedido.organizationId, organizationId), eq(schema.pedido.id, id)))
    .limit(1);
  if (!f) return null;
  return aPedido(f, (await itemsDe(db, [f.id])).get(f.id) ?? []);
}

/** Los pedidos abiertos y los cerrados desde `desde` (el tablero). */
export async function listarPedidos(organizationId: string, desde: Date): Promise<PedidoDto[]> {
  const db = getDb();
  const filas = await db
    .select()
    .from(schema.pedido)
    .where(
      and(
        scoped(schema.pedido.organizationId, organizationId),
        or(notInArray(schema.pedido.estado, ["entregado", "cancelado"]), gte(schema.pedido.updatedAt, desde))
      )
    )
    .orderBy(desc(schema.pedido.createdAt))
    .limit(300);
  const items = await itemsDe(db, filas.map((f) => f.id));
  return filas.map((f) => aPedido(f, items.get(f.id) ?? []));
}

/**
 * Cambia el estado de un pedido y, si corresponde, le avisa al cliente por su
 * conversación. El aviso sale como mensaje automático (no pausa la IA) y si
 * no se puede enviar (ventana cerrada, sin canal) el cambio igual se guarda.
 */
export async function cambiarEstado(
  organizationId: string,
  id: string,
  hacia: EstadoPedido,
  opciones: { avisar?: boolean } = {}
): Promise<{ pedido: PedidoDto; aviso: "enviado" | "no_aplica" | "fallo" }> {
  if (!(ESTADOS_PEDIDO as readonly string[]).includes(hacia)) {
    throw new PedidoError(422, "estado_invalido", "Estado desconocido");
  }
  const actual = await obtenerPedido(organizationId, id);
  if (!actual) throw new PedidoError(404, "not_found", "Ese pedido ya no existe");
  if (!transicionValida(actual.estado, hacia, actual.entrega)) {
    throw new PedidoError(409, "transicion_invalida", `Un pedido «${actual.estado}» no puede pasar a «${hacia}»`);
  }
  await getDb()
    .update(schema.pedido)
    .set({ estado: hacia, updatedAt: new Date() })
    .where(and(scoped(schema.pedido.organizationId, organizationId), eq(schema.pedido.id, id)));
  const pedido = (await obtenerPedido(organizationId, id))!;

  let aviso: "enviado" | "no_aplica" | "fallo" = "no_aplica";
  const texto = avisoDeEstado(hacia, { numero: pedido.numero, nombre: pedido.clienteNombre });
  if ((opciones.avisar ?? true) && texto && pedido.conversationId) {
    try {
      await sendText({ conversationId: pedido.conversationId, organizationId, text: texto, aiGenerated: true });
      aviso = "enviado";
    } catch (err) {
      console.warn(`[pedidos] no se pudo avisar del pedido #${pedido.numero}:`, err instanceof Error ? err.message : err);
      aviso = "fallo";
    }
  }
  return { pedido, aviso };
}

export async function marcarPagado(organizationId: string, id: string, pagado: boolean): Promise<PedidoDto> {
  const r = await getDb()
    .update(schema.pedido)
    .set({ pagado, updatedAt: new Date() })
    .where(and(scoped(schema.pedido.organizationId, organizationId), eq(schema.pedido.id, id)))
    .returning({ id: schema.pedido.id });
  if (!r[0]) throw new PedidoError(404, "not_found", "Ese pedido ya no existe");
  return (await obtenerPedido(organizationId, id))!;
}

/** Resumen del día (desde `desde`): pedidos, ventas, ticket promedio y lo más vendido. */
export async function resumenDelDia(organizationId: string, desde: Date) {
  const db = getDb();
  const filas = await db
    .select()
    .from(schema.pedido)
    .where(and(scoped(schema.pedido.organizationId, organizationId), gte(schema.pedido.createdAt, desde)));
  const validos = filas.filter((f) => f.estado !== "cancelado");
  const ventasCents = validos.reduce((s, f) => s + f.totalCents, 0);
  const items = await itemsDe(db, validos.map((f) => f.id));
  const porProducto = new Map<string, number>();
  for (const lista of items.values()) {
    for (const it of lista) porProducto.set(it.nombre, (porProducto.get(it.nombre) ?? 0) + it.cantidad);
  }
  const top = [...porProducto.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([nombre, cantidad]) => ({ nombre, cantidad }));
  return {
    pedidos: validos.length,
    cancelados: filas.length - validos.length,
    ventasCents,
    ticketPromedioCents: validos.length ? Math.round(ventasCents / validos.length) : 0,
    top,
  };
}
