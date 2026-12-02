import { withAuth } from "@/lib/api";
import * as h from "@/server/http/pedidos";

export const dynamic = "force-dynamic";

export const PUT = withAuth((s, req: Request) => h.PUT_ZONAS(s, req));
