import { redirect } from "next/navigation";
import { TipoNegocioClient } from "@/components/settings/tipo-negocio-client";
import { canConfigure } from "@/lib/auth/roles";
import { getSessionOrNull } from "@/lib/auth/session";
import { estadoAgenda, estadoPedidos, getNegocio } from "@/server/negocio";

export const dynamic = "force-dynamic";

export default async function TipoNegocioPage() {
  const session = await getSessionOrNull();
  if (!canConfigure(session?.role)) redirect("/settings");
  const negocio = await getNegocio(session?.organizationId);
  return <TipoNegocioClient inicial={negocio} agenda={estadoAgenda()} pedidos={estadoPedidos()} />;
}
