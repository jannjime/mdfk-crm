"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { BellRing, CheckCircle2, HelpCircle, Loader2, MessageCircle, Send, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useEvents } from "@/components/use-events";
import type { PreguntaDto } from "@/lib/preguntas";
import { cn } from "@/lib/utils";

/**
 * 085 — Agente → Preguntas sin respuesta. Lo que la IA no supo contestar,
 * agrupado y ordenado por cuántos clientes lo preguntaron. Se responde una
 * vez: queda como pregunta frecuente y le llega a quienes esperaban.
 */

type Vista = "pendiente" | "respondida";

function hace(iso: string): string {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "ahora";
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? "ayer" : `hace ${d} días`;
}

export function PreguntasClient() {
  const [vista, setVista] = useState<Vista>("pendiente");
  const [preguntas, setPreguntas] = useState<PreguntaDto[] | null>(null);
  const [pendientes, setPendientes] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    const res = await fetch(`/api/agent/preguntas?estado=${vista}`, { cache: "no-store" }).catch(() => null);
    if (!res?.ok) {
      setError("No se pudieron cargar las preguntas. Revisa tu conexión y recarga.");
      return;
    }
    const data = (await res.json()) as { preguntas: PreguntaDto[]; pendientes: number };
    setError(null);
    setPreguntas(data.preguntas);
    setPendientes(data.pendientes);
  }, [vista]);

  useEffect(() => {
    setPreguntas(null);
    void cargar();
  }, [cargar]);

  useEvents({ onPreguntaUpdated: () => void cargar(), onReconnect: () => void cargar() });

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <AvisoCard />

      <div className="flex gap-2" role="tablist">
        {(
          [
            ["pendiente", `Por responder${pendientes ? ` (${pendientes})` : ""}`],
            ["respondida", "Respondidas"],
          ] as const
        ).map(([v, label]) => (
          <button
            key={v}
            role="tab"
            aria-selected={vista === v}
            onClick={() => setVista(v)}
            className={cn(
              "rounded-full border px-4 py-1.5 text-sm font-medium transition-colors",
              vista === v ? "border-primary bg-brand-tint text-brand-text" : "border-border text-text-2 hover:bg-accent"
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {error && <p className="text-sm text-danger-text">{error}</p>}

      {preguntas === null && !error && (
        <div className="flex justify-center p-10 text-text-2">
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
      )}

      {preguntas?.length === 0 &&
        (vista === "pendiente" ? (
          <EmptyState
            icon={CheckCircle2}
            title="Nada por responder"
            description="Cuando un cliente pregunte algo que la IA no sabe, aparece aquí y te avisamos."
            className="rounded-2xl border border-dashed"
          />
        ) : (
          <EmptyState
            icon={HelpCircle}
            title="Todavía no respondiste ninguna"
            description="Cada respuesta que des aquí queda como pregunta frecuente del agente."
            className="rounded-2xl border border-dashed"
          />
        ))}

      {preguntas?.map((p) => <PreguntaCard key={p.id} p={p} onCambio={() => void cargar()} />)}
    </div>
  );
}

function PreguntaCard({ p, onCambio }: { p: PreguntaDto; onCambio: () => void }) {
  const [pregunta, setPregunta] = useState(p.pregunta);
  const [respuesta, setRespuesta] = useState(p.respuesta ?? "");
  const [enviar, setEnviar] = useState(true);
  const [estado, setEstado] = useState<"quieto" | "guardando" | "descartando">("quieto");
  const [msg, setMsg] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const esperando = p.conversaciones.filter((c) => !c.enviadaAt).length;
  const respondida = p.estado === "respondida";

  async function responder() {
    setEstado("guardando");
    setMsg(null);
    const res = await fetch(`/api/agent/preguntas/${p.id}/responder`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ respuesta, pregunta, enviar: enviar && esperando > 0 }),
    }).catch(() => null);
    const data = (await res?.json().catch(() => null)) as
      | { enviadas: number; fallidas: { conversationId: string; motivo: string }[]; error?: { message: string } }
      | null;
    setEstado("quieto");
    if (!res?.ok || !data) {
      setMsg({ tipo: "error", texto: data?.error?.message ?? "No se pudo guardar. Intenta de nuevo." });
      return;
    }
    const partes = ["Guardada como pregunta frecuente."];
    if (data.enviadas) partes.push(`Enviada a ${data.enviadas} ${data.enviadas === 1 ? "cliente" : "clientes"}.`);
    if (data.fallidas.length) partes.push(`${data.fallidas.length} no se pudo enviar: respóndelo desde la bandeja.`);
    setMsg({ tipo: data.fallidas.length ? "error" : "ok", texto: partes.join(" ") });
    onCambio();
  }

  async function descartar() {
    setEstado("descartando");
    await fetch(`/api/agent/preguntas/${p.id}/descartar`, { method: "POST" }).catch(() => null);
    setEstado("quieto");
    onCambio();
  }

  return (
    <Card data-pregunta={p.id}>
      <CardContent className="flex flex-col gap-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-base font-semibold leading-snug">{p.pregunta}</p>
            <p className="mt-0.5 text-xs text-text-2">
              {p.veces === 1 ? "1 cliente la hizo" : `${p.veces} clientes la hicieron`} · {hace(p.updatedAt)}
            </p>
          </div>
          {p.veces > 1 && <Badge variant="warning">Se repite</Badge>}
          {respondida && <Badge variant="success">Respondida</Badge>}
        </div>

        {p.conversaciones.length > 0 && (
          <ul className="flex flex-col gap-1.5 rounded-xl bg-muted/50 p-3 text-sm">
            {p.conversaciones.slice(0, 4).map((c) => (
              <li key={c.conversationId} className="flex items-start gap-2">
                <MessageCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-text-2" />
                <span className="min-w-0 flex-1">
                  <Link
                    href={`/inbox?conversation=${c.conversationId}`}
                    className="font-medium underline-offset-2 hover:underline"
                  >
                    {c.contacto}
                  </Link>
                  {c.mensajeCliente && <span className="text-text-2">: «{c.mensajeCliente}»</span>}
                </span>
                {c.enviadaAt && <span className="shrink-0 text-xs text-success-text">ya respondido</span>}
              </li>
            ))}
            {p.conversaciones.length > 4 && (
              <li className="text-xs text-text-2">y {p.conversaciones.length - 4} más</li>
            )}
          </ul>
        )}

        <div className="flex flex-col gap-2">
          <label className="text-xs font-medium text-text-2" htmlFor={`preg-${p.id}`}>
            Pregunta frecuente (puedes pulirla)
          </label>
          <Input id={`preg-${p.id}`} value={pregunta} onChange={(e) => setPregunta(e.target.value)} maxLength={500} />
          <label className="text-xs font-medium text-text-2" htmlFor={`resp-${p.id}`}>
            Tu respuesta
          </label>
          <Textarea
            id={`resp-${p.id}`}
            value={respuesta}
            onChange={(e) => setRespuesta(e.target.value)}
            rows={3}
            maxLength={4000}
            placeholder="Escríbela como se la dirías al cliente. La IA la usará desde ahora."
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          {esperando > 0 ? (
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={enviar} onCheckedChange={setEnviar} label="Enviar a quienes preguntaron" size="sm" />
              Enviar también a {esperando === 1 ? "quien preguntó" : `los ${esperando} que preguntaron`}
            </label>
          ) : (
            <span className="text-sm text-text-2">{respondida ? "Ya les llegó a todos." : ""}</span>
          )}
          <div className="flex gap-2">
            {!respondida && (
              <Button variant="ghost" size="sm" onClick={() => void descartar()} disabled={estado !== "quieto"}>
                <X className="h-4 w-4" /> Descartar
              </Button>
            )}
            <Button
              size="sm"
              onClick={() => void responder()}
              disabled={estado !== "quieto" || !respuesta.trim() || !pregunta.trim()}
            >
              {estado === "guardando" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              {respondida ? "Actualizar respuesta" : "Responder"}
            </Button>
          </div>
        </div>
        {msg && (
          <p className={cn("text-sm", msg.tipo === "ok" ? "text-success-text" : "text-danger-text")} role="status">
            {msg.texto}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

/** A qué WhatsApp personal llega el aviso. */
function AvisoCard() {
  const [telefono, setTelefono] = useState("");
  const [enabled, setEnabled] = useState(true);
  const [cargado, setCargado] = useState(false);
  const [msg, setMsg] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    void fetch("/api/agent/preguntas/aviso", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { telefono: string | null; enabled: boolean } | null) => {
        if (d) {
          setTelefono(d.telefono ? `+${d.telefono}` : "");
          setEnabled(d.enabled);
        }
        setCargado(true);
      })
      .catch(() => setCargado(true));
  }, []);

  async function guardar(next?: { enabled?: boolean }) {
    setGuardando(true);
    setMsg(null);
    const en = next?.enabled ?? enabled;
    const res = await fetch("/api/agent/preguntas/aviso", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ telefono: telefono.trim() || null, enabled: en }),
    }).catch(() => null);
    const data = (await res?.json().catch(() => null)) as
      | { telefono: string | null; enabled: boolean; error?: { message: string } }
      | null;
    setGuardando(false);
    if (!res?.ok || !data) {
      setMsg({ tipo: "error", texto: data?.error?.message ?? "No se pudo guardar." });
      return;
    }
    setTelefono(data.telefono ? `+${data.telefono}` : "");
    setEnabled(data.enabled);
    setMsg({ tipo: "ok", texto: data.telefono ? "Listo: te avisaremos ahí." : "Guardado: solo verás los avisos aquí." });
  }

  return (
    <Card className="border-primary/40 bg-brand-tint">
      <CardContent className="flex flex-col gap-3 p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="flex items-center gap-1.5 font-semibold">
              <BellRing className="h-4 w-4 text-primary" /> Avísame por WhatsApp
            </p>
            <p className="text-sm text-text-2">
              Cuando la IA no sepa responder algo, te llega un mensaje a tu celular desde el número del negocio. Solo la
              primera vez que aparece cada pregunta.
            </p>
          </div>
          <Switch
            checked={enabled}
            disabled={!cargado || guardando}
            onCheckedChange={(v) => {
              setEnabled(v);
              void guardar({ enabled: v });
            }}
            label="Avisos por WhatsApp"
          />
        </div>
        <form
          className="flex flex-col gap-2 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            void guardar();
          }}
        >
          <Input
            value={telefono}
            onChange={(e) => setTelefono(e.target.value)}
            placeholder="Tu WhatsApp personal, ej. +51 987 654 321"
            inputMode="tel"
            disabled={!cargado}
            aria-label="Tu WhatsApp personal"
            className="sm:max-w-xs"
          />
          <Button type="submit" variant="outline" size="sm" className="h-9" disabled={!cargado || guardando}>
            Guardar
          </Button>
        </form>
        <p className="text-xs text-text-2">
          Usa un número distinto al del negocio. Si escribes desde ese número al negocio, la IA no te contesta como a
          un cliente.
        </p>
        {msg && (
          <p className={cn("text-sm", msg.tipo === "ok" ? "text-success-text" : "text-danger-text")} role="status">
            {msg.texto}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
