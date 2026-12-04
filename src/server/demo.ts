import { and, eq, ne } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { getAuth, runInternalSignup } from "@/lib/auth";
import { fijarAgendaElegida } from "@/server/agenda/flag";
import { fijarPedidosElegidos } from "@/server/pedidos/flag";

/**
 * 102 — Modo demo («CRM VENTA»): una instancia limpia que cualquier cliente
 * potencial abre con un usuario compartido y personaliza a su manera (tipo de
 * negocio, marca, agente). Cada madrugada, o con «Dejar limpia ahora», se
 * borra el negocio entero y el usuario demo vuelve a nacer como el primer
 * registro de una instalación nueva.
 *
 * Solo existe con `DEMO_EMAIL` y `DEMO_PASSWORD`: sin ellas, nada de esto
 * corre y las rutas de demo responden 404. Borrar la organización arrastra
 * todo (cada tabla de dominio cuelga de ella con ON DELETE CASCADE); después
 * se borran los usuarios (sesiones y cuentas en cascada).
 */

export type ConfigDemo = { email: string; password: string; hora: number; zona: string };

export function configDemo(env: Record<string, string | undefined> = process.env): ConfigDemo | null {
  const email = env.DEMO_EMAIL?.trim().toLowerCase();
  const password = env.DEMO_PASSWORD ?? "";
  if (!email || !/^[^@\s]+@[^@\s]+$/.test(email) || password.length < 8) return null;
  const hora = Number.parseInt(env.DEMO_LIMPIEZA_HORA ?? "4", 10);
  return {
    email,
    password,
    hora: Number.isInteger(hora) && hora >= 0 && hora <= 23 ? hora : 4,
    zona: env.DEMO_ZONA?.trim() || "America/Lima",
  };
}

export function demoActiva(): boolean {
  return configDemo() !== null;
}

/** Crea el usuario demo si no existe; en una instancia vacía nace como dueño. */
export async function asegurarUsuarioDemo(): Promise<void> {
  const c = configDemo();
  if (!c) return;
  const db = getDb();
  const [ya] = await db.select({ id: schema.user.id }).from(schema.user).where(eq(schema.user.email, c.email)).limit(1);
  if (ya) return;
  await runInternalSignup(() =>
    getAuth().api.signUpEmail({ body: { name: "Demo", email: c.email, password: c.password } })
  );
}

/**
 * Seguro: ¿esta base es de verdad una demo? Si algún dueño NO es el usuario
 * demo (las variables se pusieron por error en el CRM de un negocio real),
 * no se borra nada.
 */
export async function esBaseDeDemo(): Promise<boolean> {
  const c = configDemo();
  if (!c) return false;
  const otros = await getDb()
    .select({ id: schema.member.id })
    .from(schema.member)
    .innerJoin(schema.user, eq(schema.user.id, schema.member.userId))
    .where(and(eq(schema.member.role, "owner"), ne(schema.user.email, c.email)))
    .limit(1);
  return otros.length === 0;
}

let limpiando: Promise<void> | null = null;

/** Deja la instancia como recién instalada, con el usuario demo listo para entrar. */
export function limpiarDemo(): Promise<void> {
  if (!demoActiva()) return Promise.resolve();
  limpiando ??= (async () => {
    try {
      if (!(await esBaseDeDemo())) {
        console.error("[demo] NO se limpia: el negocio tiene un dueño que no es el usuario demo (¿DEMO_EMAIL en un CRM real?)");
        return;
      }
      const db = getDb();
      await db.transaction(async (tx) => {
        await tx.delete(schema.organization);
        await tx.delete(schema.user);
      });
      // Lo elegido en «Tipo de negocio» vivía en la organización borrada.
      fijarAgendaElegida(null);
      fijarPedidosElegidos(null);
      await asegurarUsuarioDemo();
      console.log("[demo] instancia limpia");
    } finally {
      limpiando = null;
    }
  })();
  return limpiando;
}

/** La fecha y la hora de ahora en la zona de la demo. */
export function ahoraEnZona(zona: string, ahora = new Date()): { dia: string; hora: number } {
  const p = new Intl.DateTimeFormat("en-CA", {
    timeZone: zona,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(ahora);
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return { dia: `${v("year")}-${v("month")}-${v("day")}`, hora: Number(v("hour")) };
}

/** ¿Toca la limpieza diaria? Una vez por día, en la hora elegida. */
export function tocaLimpiar(c: ConfigDemo, ultimoDia: string | null, ahora = new Date()): string | null {
  const { dia, hora } = ahoraEnZona(c.zona, ahora);
  return hora === c.hora && dia !== ultimoDia ? dia : null;
}

const g = globalThis as typeof globalThis & { __mdfkDemoTimer?: ReturnType<typeof setInterval> };

/** Al arrancar: el usuario demo y el reloj de la limpieza diaria. */
export async function iniciarDemo(): Promise<void> {
  const c = configDemo();
  if (!c) return;
  await asegurarUsuarioDemo().catch((err) =>
    console.error("[demo] no se pudo crear el usuario demo:", err instanceof Error ? err.message : err)
  );
  if (g.__mdfkDemoTimer) return;
  let ultimoDia: string | null = ahoraEnZona(c.zona).hora === c.hora ? ahoraEnZona(c.zona).dia : null;
  g.__mdfkDemoTimer = setInterval(() => {
    const dia = tocaLimpiar(c, ultimoDia);
    if (!dia) return;
    ultimoDia = dia;
    void limpiarDemo().catch((err) => console.error("[demo] la limpieza falló:", err));
  }, 5 * 60_000);
  g.__mdfkDemoTimer.unref?.();
  console.log(`[demo] modo demo: ${c.email} · se limpia cada día a las ${c.hora}:00 (${c.zona})`);
}
