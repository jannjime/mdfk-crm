import { notFound } from "next/navigation";
import { PedidosClient } from "@/components/pedidos/pedidos-client";
import { canConfigure } from "@/lib/auth/roles";
import { getSessionOrNull } from "@/lib/auth/session";
import { getBranding } from "@/server/branding";
import { pedidosEnabled } from "@/server/pedidos/flag";

export const dynamic = "force-dynamic";

/** 097 — Toma de pedidos. Con el módulo apagado, la pantalla no existe. */
export default async function PedidosPage() {
  if (!pedidosEnabled()) notFound();
  const session = await getSessionOrNull();
  const branding = await getBranding(session?.organizationId);
  return <PedidosClient moneda={branding.currency} puedeEditarMenu={canConfigure(session?.role)} />;
}
