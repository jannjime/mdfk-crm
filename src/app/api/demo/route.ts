import { configDemo } from "@/server/demo";

export const dynamic = "force-dynamic";

/**
 * 102 — Pública a propósito: la pantalla de entrada enseña el usuario de la
 * demo para que cualquier cliente potencial entre. Sin modo demo, 404.
 */
export async function GET() {
  const c = configDemo();
  if (!c) return new Response(null, { status: 404 });
  return Response.json({ email: c.email, password: c.password, limpiezaHora: c.hora });
}
