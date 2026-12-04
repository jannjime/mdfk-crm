"use client";

import { useCallback, useEffect, useState } from "react";
import { Trash2, UserPlus } from "lucide-react";
import { ContactAvatar } from "@/components/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Member = {
  id: string;
  role: string;
  name: string;
  email: string;
  createdAt: string;
  /** 087 — El servidor decide si esta persona se puede quitar. */
  canRemove?: boolean;
  /** 102 — Solo el propietario sube o baja a alguien de administrador. */
  canChangeRole?: boolean;
};

type Rol = "admin" | "member";

/** 102 — Cómo se llama cada rol en la pantalla. */
export const ETIQUETA_ROL: Record<string, string> = {
  owner: "Propietario",
  admin: "Administrador",
  member: "Miembro",
};

export function TeamClient() {
  const [members, setMembers] = useState<Member[]>([]);
  const [viewerRole, setViewerRole] = useState<string | null>(null);
  const [role, setRole] = useState<Rol>("member");
  const [changing, setChanging] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [tempPassword, setTempPassword] = useState("");
  const [created, setCreated] = useState<{ email: string; password: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [removed, setRemoved] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    const res = await fetch("/api/settings/team").catch(() => null);
    if (!res?.ok) return;
    const data = (await res.json()) as { members: Member[]; viewerRole?: string };
    setMembers(data.members);
    setViewerRole(data.viewerRole ?? null);
  }, []);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  function generatePassword() {
    const alphabet =
      "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const bytes = new Uint32Array(14);
    crypto.getRandomValues(bytes);
    setTempPassword(
      Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("")
    );
  }

  async function create() {
    setSaving(true);
    setError(null);
    setCreated(null);
    const res = await fetch("/api/settings/team", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, email, password: tempPassword, role: esPropietario ? role : "member" }),
    }).catch(() => null);
    setSaving(false);
    if (!res?.ok) {
      const data = (await res?.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      setError(data?.error?.message ?? "No se pudo crear la cuenta");
      return;
    }
    setCreated({ email, password: tempPassword });
    setName("");
    setEmail("");
    setTempPassword("");
    setRole("member");
    void refetch();
  }

  async function changeRole(m: Member, nuevo: Rol) {
    setChanging(m.id);
    setRemoveError(null);
    setRemoved(null);
    const res = await fetch(`/api/settings/team/${encodeURIComponent(m.id)}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role: nuevo }),
    }).catch(() => null);
    setChanging(null);
    if (!res?.ok) {
      const data = (await res?.json().catch(() => null)) as { error?: { message?: string } } | null;
      setRemoveError(data?.error?.message ?? "No se pudo cambiar el rol");
    } else {
      setRemoved(`${m.name} ahora es ${ETIQUETA_ROL[nuevo]?.toLowerCase()}.`);
    }
    void refetch();
  }

  const esPropietario = viewerRole === "owner";

  async function remove(m: Member) {
    const ok = window.confirm(
      `¿Eliminar a ${m.name} (${m.email}) del equipo?\n\n` +
        "Perderá el acceso al CRM de inmediato. Sus notas y el historial de conversaciones se conservan."
    );
    if (!ok) return;
    setRemoving(m.id);
    setRemoveError(null);
    setRemoved(null);
    const res = await fetch(`/api/settings/team/${encodeURIComponent(m.id)}`, {
      method: "DELETE",
    }).catch(() => null);
    setRemoving(null);
    if (!res?.ok) {
      const data = (await res?.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      setRemoveError(data?.error?.message ?? "No se pudo eliminar la cuenta");
      void refetch();
      return;
    }
    setRemoved(`${m.name} ya no tiene acceso al CRM.`);
    void refetch();
  }

  return (
    <div className="max-w-2xl space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Crear cuenta de equipo</CardTitle>
          <CardDescription>
            Sin correos ni invitaciones: comparte tú mismo la contraseña
            temporal con tu compañero (se muestra UNA sola vez).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="team-name">Nombre</Label>
              <Input
                id="team-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="team-email">Correo</Label>
              <Input
                id="team-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="team-password">Contraseña temporal</Label>
            <div className="flex gap-2">
              <Input
                id="team-password"
                value={tempPassword}
                onChange={(e) => setTempPassword(e.target.value)}
                placeholder="mínimo 8 caracteres"
              />
              <Button variant="outline" onClick={generatePassword}>
                Generar
              </Button>
            </div>
          </div>
          {esPropietario ? (
            <div className="space-y-1.5">
              <Label htmlFor="team-role">Rol</Label>
              <select
                id="team-role"
                value={role}
                onChange={(e) => setRole(e.target.value as Rol)}
                className="h-10 w-full rounded-md border bg-background px-3 text-sm"
              >
                <option value="member">Miembro — atiende la Bandeja</option>
                <option value="admin">Administrador — el dueño del negocio: configura y crea cuentas (no elimina)</option>
              </select>
            </div>
          ) : (
            viewerRole && (
              <p className="text-xs text-muted-foreground">
                Las cuentas que crees serán de Miembro. Para eliminar una cuenta, pídeselo al propietario del CRM.
              </p>
            )
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}
          {created && (
            <div className="rounded-md border border-success-soft bg-success-tint p-3 text-sm">
              <p className="font-medium text-success-text">Cuenta creada ✓</p>
              <p className="mt-1 text-success-text opacity-90">
                Comparte estos datos ahora (no se volverán a mostrar):
                <br />
                <code>{created.email}</code> · contraseña{" "}
                <code>{created.password}</code>
              </p>
            </div>
          )}
          <Button
            disabled={
              saving || !name.trim() || !email.trim() || tempPassword.length < 8
            }
            onClick={() => void create()}
          >
            <UserPlus className="h-4 w-4" />
            {saving ? "Creando…" : "Crear cuenta"}
          </Button>
        </CardContent>
      </Card>

      <div className="space-y-2">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Miembros
        </p>
        {members.map((m) => (
          <div
            key={m.id}
            className="flex items-center gap-3 rounded-lg border bg-card px-4 py-3"
          >
            <ContactAvatar name={m.name} seed={m.id} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{m.name}</p>
              <p className="text-xs text-muted-foreground">{m.email}</p>
            </div>
            <Badge variant={m.role === "owner" ? "default" : "secondary"}>
              {ETIQUETA_ROL[m.role] ?? m.role}
            </Badge>
            {m.canChangeRole && (
              <Button
                variant="ghost"
                size="sm"
                disabled={changing !== null}
                onClick={() => void changeRole(m, m.role === "admin" ? "member" : "admin")}
                className="text-muted-foreground"
              >
                {changing === m.id ? "Cambiando…" : m.role === "admin" ? "Pasar a miembro" : "Hacer administrador"}
              </Button>
            )}
            {m.canRemove && (
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Eliminar a ${m.name}`}
                title="Eliminar del equipo"
                disabled={removing !== null}
                onClick={() => void remove(m)}
                className="text-muted-foreground hover:text-destructive"
              >
                <Trash2 className="h-4 w-4" />
                <span className="sr-only sm:not-sr-only">
                  {removing === m.id ? "Eliminando…" : "Eliminar"}
                </span>
              </Button>
            )}
          </div>
        ))}
        {removeError && (
          <p role="alert" className="text-sm text-destructive">
            {removeError}
          </p>
        )}
        {removed && (
          <p role="status" className="text-sm text-success-text">
            {removed}
          </p>
        )}
      </div>
    </div>
  );
}
