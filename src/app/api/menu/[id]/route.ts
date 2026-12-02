import { withAuth } from "@/lib/api";
import * as h from "@/server/http/pedidos";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export const PATCH = withAuth(async (s, req: Request, ctx: Ctx) => h.PATCH_MENU(s, req, (await ctx.params).id));
export const DELETE = withAuth(async (s, _req: Request, ctx: Ctx) => h.DELETE_MENU(s, (await ctx.params).id));
