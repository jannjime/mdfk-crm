import { withAuth } from "@/lib/api";
import * as h from "@/server/http/pedidos";

export const dynamic = "force-dynamic";

export const GET = withAuth((s) => h.GET_MENU(s));
export const POST = withAuth((s, req: Request) => h.POST_MENU(s, req));
