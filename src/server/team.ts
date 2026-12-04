import { and, count, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";

/**
 * 087 — Quitar a alguien del equipo.
 *
 * Se borra su membresía y, si la cuenta no pertenece a otra organización,
 * la cuenta entera: así pierde el acceso al instante (sus sesiones, llaves de
 * API y permisos OAuth caen en cascada) y el correo queda libre para volver
 * a darlo de alta. Lo que hizo en el CRM se conserva: sus notas internas y
 * los movimientos del pipeline quedan como «Alguien del equipo» (`set null`).
 *
 * Nunca se quita al propietario ni a uno mismo: una organización sin dueño
 * no tendría quién la configure.
 */
export class TeamError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message);
  }
}

export async function eliminarMiembro(
  organizationId: string,
  actorUserId: string,
  memberId: string
): Promise<{ cuentaBorrada: boolean }> {
  return getDb().transaction(async (tx) => {
    const [m] = await tx
      .select()
      .from(schema.member)
      .where(
        and(
          scoped(schema.member.organizationId, organizationId),
          eq(schema.member.id, memberId)
        )
      )
      .limit(1);
    if (!m) throw new TeamError(404, "not_found", "Ese miembro ya no está en el equipo");
    if (m.role === "owner") {
      throw new TeamError(409, "es_propietario", "No se puede eliminar al propietario");
    }
    if (m.userId === actorUserId) {
      throw new TeamError(409, "eres_tu", "No puedes eliminarte a ti mismo");
    }

    await tx.delete(schema.member).where(eq(schema.member.id, m.id));

    const [otras] = await tx
      .select({ n: count() })
      .from(schema.member)
      .where(eq(schema.member.userId, m.userId));
    if ((otras?.n ?? 0) === 0) {
      await tx.delete(schema.user).where(eq(schema.user.id, m.userId));
      return { cuentaBorrada: true };
    }
    // Sigue en otra organización: solo se le cierran las sesiones abiertas.
    await tx.delete(schema.session).where(eq(schema.session.userId, m.userId));
    return { cuentaBorrada: false };
  });
}

/**
 * 102 — Subir a alguien a administrador (el dueño del negocio: configura y
 * crea cuentas, pero no elimina) o bajarlo a miembro. Solo el propietario, y
 * nunca sobre el propietario ni sobre sí mismo.
 */
export async function cambiarRol(
  organizationId: string,
  actorUserId: string,
  memberId: string,
  role: "admin" | "member"
): Promise<void> {
  const db = getDb();
  const [m] = await db
    .select()
    .from(schema.member)
    .where(and(scoped(schema.member.organizationId, organizationId), eq(schema.member.id, memberId)))
    .limit(1);
  if (!m) throw new TeamError(404, "not_found", "Ese miembro ya no está en el equipo");
  if (m.role === "owner") throw new TeamError(409, "es_propietario", "El rol del propietario no se cambia");
  if (m.userId === actorUserId) throw new TeamError(409, "eres_tu", "No puedes cambiar tu propio rol");
  await db.update(schema.member).set({ role }).where(eq(schema.member.id, m.id));
}
