"use client";

import { useEffect, useRef, useState } from "react";
import { FlaskConical, RotateCcw, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type Accion =
  | { type: "handoff"; reason: string | null }
  | { type: "stage"; from: string | null; to: string }
  | { type: "booking"; scheduledAt: string; durationMinutes: number; status: string };

type Turno = {
  customer: string;
  replies: string[];
  actions: Accion[];
  error: string | null;
  skipped?: "handoff";
};

type Linea =
  | { de: "cliente" | "agente"; texto: string }
  | { de: "accion"; texto: string }
  | { de: "aviso"; texto: string };

export function textoDeAccion(a: Accion): string {
  if (a.type === "handoff") return "Pasó la conversación a una persona del equipo";
  if (a.type === "stage") return `Movió al cliente a la etapa «${a.to}»`;
  const cuando = new Date(a.scheduledAt).toLocaleString("es-PE", { dateStyle: "medium", timeStyle: "short" });
  return `Agendó una cita (de prueba) para el ${cuando}`;
}

/**
 * 096 — Probar el agente sin WhatsApp: tú escribes como cliente y el agente
 * conectado contesta de verdad, en una conversación de prueba que no envía
 * nada a nadie (`server/lab/simular.ts`, el mismo camino del Laboratorio).
 */
export function ProbarAgente() {
  const [lineas, setLineas] = useState<Linea[]>([]);
  const [borrador, setBorrador] = useState("");
  const [pensando, setPensando] = useState(false);
  const [traspasado, setTraspasado] = useState(false);
  const fin = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fin.current?.scrollIntoView({ block: "nearest" });
  }, [lineas, pensando]);

  // Lo que ya se dijo, para que el agente tenga contexto (máx. 40 líneas).
  function historial() {
    return lineas
      .filter((l): l is { de: "cliente" | "agente"; texto: string } => l.de === "cliente" || l.de === "agente")
      .map((l) => ({ role: l.de === "cliente" ? ("customer" as const) : ("agent" as const), text: l.texto.slice(0, 2000) }))
      .slice(-40);
  }

  async function enviar() {
    const texto = borrador.trim();
    if (!texto || pensando) return;
    const previo = historial();
    setBorrador("");
    setLineas((ls) => [...ls, { de: "cliente", texto }]);
    setPensando(true);
    const res = await fetch("/api/agent/simulate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ turns: [texto], history: previo }),
    }).catch(() => null);
    const data = (await res?.json().catch(() => null)) as
      | { turns?: Turno[]; error?: { message?: string } }
      | null;
    setPensando(false);
    if (!res?.ok || !data?.turns) {
      setLineas((ls) => [...ls, { de: "aviso", texto: data?.error?.message ?? "No se pudo hablar con el agente. Intenta de nuevo." }]);
      return;
    }
    const nuevas: Linea[] = [];
    for (const t of data.turns) {
      for (const r of t.replies) nuevas.push({ de: "agente", texto: r });
      for (const a of t.actions) nuevas.push({ de: "accion", texto: textoDeAccion(a) });
      if (t.actions.some((a) => a.type === "handoff") || t.skipped === "handoff") setTraspasado(true);
      if (t.skipped === "handoff") nuevas.push({ de: "aviso", texto: "El agente ya no contesta: la conversación la sigue una persona. Reinicia para probar de nuevo." });
      else if (t.error) nuevas.push({ de: "aviso", texto: `El agente no contestó: ${t.error}` });
      else if (t.replies.length === 0) nuevas.push({ de: "aviso", texto: "El agente no escribió nada en este turno." });
    }
    setLineas((ls) => [...ls, ...nuevas]);
  }

  function reiniciar() {
    setLineas([]);
    setTraspasado(false);
    setBorrador("");
  }

  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2">
              <FlaskConical className="h-4 w-4" aria-hidden /> Probar el agente
            </CardTitle>
            <CardDescription>
              Escribe como si fueras un cliente y mira cómo responde, sin conectar WhatsApp. No se envía
              nada a nadie; sí gasta un poco de saldo de IA.
            </CardDescription>
          </div>
          <Button variant="outline" size="sm" onClick={reiniciar} disabled={pensando || lineas.length === 0}>
            <RotateCcw className="mr-1 h-4 w-4" /> Reiniciar
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div
          className="h-80 space-y-2 overflow-y-auto rounded-md border bg-subtle p-3"
          aria-live="polite"
          data-testid="probar-agente-chat"
        >
          {lineas.length === 0 && !pensando && (
            <p className="pt-24 text-center text-sm text-muted-foreground">
              Escribe un mensaje como cliente. Por ejemplo: «Hola, ¿qué precios tienen?»
            </p>
          )}
          {lineas.map((l, i) =>
            l.de === "cliente" ? (
              <div key={i} className="flex justify-start">
                <p className="max-w-[80%] whitespace-pre-wrap rounded-lg bg-card px-3 py-2 text-sm shadow-sm">{l.texto}</p>
              </div>
            ) : l.de === "agente" ? (
              <div key={i} className="flex justify-end">
                <p className="max-w-[80%] whitespace-pre-wrap rounded-lg bg-brand-tint px-3 py-2 text-sm" data-rol="agente">
                  {l.texto}
                </p>
              </div>
            ) : (
              <p
                key={i}
                className={
                  "text-center text-xs " + (l.de === "accion" ? "text-brand-text" : "text-muted-foreground")
                }
              >
                {l.de === "accion" ? `⚡ ${l.texto}` : l.texto}
              </p>
            )
          )}
          {pensando && <p className="text-right text-xs text-muted-foreground">El agente está escribiendo…</p>}
          <div ref={fin} />
        </div>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void enviar();
          }}
        >
          <input
            className="h-10 flex-1 rounded-md border bg-card px-3 text-sm outline-none focus:ring-2 focus:ring-[var(--ring)]"
            placeholder={traspasado ? "La conversación pasó a una persona: reinicia para seguir" : "Escribe como cliente…"}
            value={borrador}
            maxLength={2000}
            onChange={(e) => setBorrador(e.target.value)}
            disabled={pensando || traspasado}
            aria-label="Mensaje de prueba"
          />
          <Button type="submit" disabled={pensando || traspasado || !borrador.trim()}>
            <Send className="h-4 w-4" />
            <span className="sr-only">Enviar</span>
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
