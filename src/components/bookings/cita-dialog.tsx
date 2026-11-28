"use client";

import { useEffect, useState } from "react";
import { blockStartUtc } from "@/lib/time/calendar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/**
 * 082 — El operador agenda una cita a mano. A cualquier hora libre: también
 * fuera del horario de atención, para las excepciones del negocio (el agente
 * solo ofrece el horario). Nunca encima de otra cita o de un bloqueo.
 */

type Contacto = { id: string; name: string; phone: string | null };

export function CitaDialog({
  initialDay,
  initialTime,
  timezone,
  onCancel,
  onCreated,
  onBloquear,
}: {
  initialDay: string;
  initialTime: string;
  timezone: string;
  onCancel: () => void;
  onCreated: (day: string) => void;
  /** Cambiar a «Bloquear horario» con el mismo día y hora. */
  onBloquear: (day: string, time: string) => void;
}) {
  const [day, setDay] = useState(initialDay);
  const [time, setTime] = useState(initialTime);
  const [q, setQ] = useState("");
  const [resultados, setResultados] = useState<Contacto[]>([]);
  const [contacto, setContacto] = useState<Contacto | null>(null);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  // Búsqueda de contactos, con una pequeña espera para no consultar en cada tecla.
  useEffect(() => {
    if (contacto || q.trim().length < 2) {
      setResultados([]);
      return;
    }
    const t = setTimeout(() => {
      void fetch(`/api/contacts?q=${encodeURIComponent(q.trim())}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { contacts?: Contacto[] } | null) => setResultados((d?.contacts ?? []).slice(0, 6)))
        .catch(() => setResultados([]));
    }, 250);
    return () => clearTimeout(t);
  }, [q, contacto]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!contacto) {
      setError("Elige el cliente");
      return;
    }
    const startUtc = blockStartUtc(day, time, timezone);
    if (!startUtc) {
      setError("Esa hora no existe en la zona del negocio");
      return;
    }
    setBusy(true);
    setError(null);
    const res = await fetch("/api/bookings", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        kind: "session",
        contactId: contacto.id,
        startUtc,
        notes: notes.trim() || null,
        libre: true,
      }),
    }).catch(() => null);
    setBusy(false);
    if (res?.status !== 201) {
      const data = (await res?.json().catch(() => null)) as { error?: { message?: string } } | null;
      setError(
        data?.error?.message === "Ese horario ya no está disponible"
          ? "Ese horario se cruza con otra cita o un bloqueo, o ya pasó."
          : (data?.error?.message ?? "No se pudo agendar")
      );
      return;
    }
    onCreated(day);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cita-titulo"
      onClick={onCancel}
    >
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm space-y-4 rounded-lg border bg-popover p-5 shadow-pop"
      >
        <div>
          <h3 id="cita-titulo" className="text-[16px] font-bold">
            Agendar cita
          </h3>
          <p className="mt-1 text-sm text-text-3">
            Puedes elegir cualquier hora libre, también fuera de tu horario de atención.
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="cita-cliente">Cliente</Label>
          {contacto ? (
            <div className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
              <span>
                <span className="font-medium">{contacto.name}</span>
                {contacto.phone && <span className="text-text-3"> · +{contacto.phone}</span>}
              </span>
              <button
                type="button"
                className="text-xs text-text-3 underline"
                onClick={() => {
                  setContacto(null);
                  setQ("");
                }}
              >
                Cambiar
              </button>
            </div>
          ) : (
            <>
              <Input
                id="cita-cliente"
                autoFocus
                value={q}
                placeholder="Busca por nombre o teléfono"
                onChange={(e) => setQ(e.target.value)}
              />
              {resultados.length > 0 && (
                <ul className="max-h-40 overflow-y-auto rounded-md border">
                  {resultados.map((c) => (
                    <li key={c.id}>
                      <button
                        type="button"
                        className="w-full px-3 py-2 text-left text-sm hover:bg-accent"
                        onClick={() => setContacto(c)}
                      >
                        {c.name}
                        {c.phone && <span className="text-text-3"> · +{c.phone}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="cita-dia">Día</Label>
            <Input id="cita-dia" type="date" required value={day} onChange={(e) => setDay(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cita-hora">Hora</Label>
            <Input
              id="cita-hora"
              type="time"
              required
              step={300}
              value={time}
              onChange={(e) => setTime(e.target.value)}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="cita-nota">Nota (opcional)</Label>
          <Input
            id="cita-nota"
            value={notes}
            maxLength={300}
            placeholder="Primera sesión, viene acompañado…"
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        <p className="text-xs text-text-3">
          Dura lo mismo que las sesiones de tu agenda. Hora de la zona del negocio ({timezone}).
        </p>

        {error && (
          <p role="alert" className="text-sm text-danger-text">
            {error}
          </p>
        )}

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            className="text-xs text-text-3 underline underline-offset-2 hover:text-foreground"
            onClick={() => onBloquear(day, time)}
          >
            Mejor bloquear este horario
          </button>
          <div className="flex gap-2">
            <Button type="button" variant="ghost" onClick={onCancel}>
              Cancelar
            </Button>
            <Button type="submit" disabled={busy || !day || !time || !contacto}>
              {busy ? "Agendando…" : "Agendar"}
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}
