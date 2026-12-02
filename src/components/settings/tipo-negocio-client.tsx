"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { RUBROS, rubroDe, type ClaveRubro, type Plantilla } from "@/lib/rubros";

type Negocio = { tipo: ClaveRubro | null; agenda: boolean | null; pedidos?: boolean | null };
type EstadoAgenda = { encendida: boolean; origen: "pantalla" | "despliegue" };

/**
 * 090 — Configuración → Tipo de negocio. Un solo lugar para adecuar el CRM a
 * un rubro: enciende los módulos que ese negocio usa (hoy, la agenda de
 * citas) y, si se pide, carga la plantilla del rubro (agente, pipeline,
 * preguntas frecuentes y respuestas rápidas).
 */
export function TipoNegocioClient({
  inicial,
  agenda: agendaInicial,
  pedidos: pedidosInicial = { encendida: false, origen: "despliegue" },
}: {
  inicial: Negocio;
  agenda: EstadoAgenda;
  pedidos?: EstadoAgenda;
}) {
  const router = useRouter();
  const [tipo, setTipo] = useState<ClaveRubro | null>(inicial.tipo);
  const [agenda, setAgenda] = useState(agendaInicial.encendida);
  const [pedidos, setPedidos] = useState(pedidosInicial.encendida);
  const [cargarPlantilla, setCargarPlantilla] = useState(inicial.tipo === null);
  const [descripcion, setDescripcion] = useState("");
  const [guardando, setGuardando] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hecho, setHecho] = useState<string | null>(null);

  const rubro = tipo ? rubroDe(tipo) : null;
  const cambioDeTipo = tipo !== inicial.tipo;
  const faltaDescripcion = tipo === "otros" && cargarPlantilla && descripcion.trim().length < 10;

  function elegir(clave: ClaveRubro) {
    setTipo(clave);
    setError(null);
    setHecho(null);
    // Al cambiar de rubro se sugiere lo suyo; el dueño puede cambiarlo.
    if (clave !== inicial.tipo) {
      setAgenda(rubroDe(clave)?.agendaSugerida ?? false);
      setPedidos(rubroDe(clave)?.pedidosSugeridos ?? false);
      setCargarPlantilla(true);
    } else {
      setAgenda(agendaInicial.encendida);
      setPedidos(pedidosInicial.encendida);
      setCargarPlantilla(false);
    }
  }

  async function json<T>(url: string, init: RequestInit): Promise<{ ok: boolean; data: T | null; mensaje?: string }> {
    const res = await fetch(url, {
      ...init,
      headers: { "content-type": "application/json", ...(init.headers ?? {}) },
    }).catch(() => null);
    const data = (await res?.json().catch(() => null)) as (T & { error?: { message?: string } }) | null;
    return { ok: Boolean(res?.ok), data, mensaje: data?.error?.message };
  }

  async function guardar() {
    if (!tipo) return;
    if (cargarPlantilla) {
      const ok = window.confirm(
        "Cargar la plantilla reemplaza el nombre, tono, instrucciones y saludo del agente. " +
          "Las etapas del pipeline solo se cambian si todavía no tienen clientes; las preguntas frecuentes y respuestas rápidas se agregan sin borrar las tuyas. ¿Continuar?"
      );
      if (!ok) return;
    }
    setError(null);
    setHecho(null);

    setGuardando("Guardando el tipo de negocio…");
    const r1 = await json("/api/settings/negocio", {
      method: "PUT",
      body: JSON.stringify({ tipo, agenda, pedidos }),
    });
    if (!r1.ok) {
      setGuardando(null);
      setError(r1.mensaje ?? "No se pudo guardar el tipo de negocio.");
      return;
    }

    const partes = [`Listo: ahora el CRM está configurado para «${rubro?.etiqueta}».`];
    partes.push(agenda ? "La agenda de citas está encendida." : "La agenda de citas está apagada.");
    partes.push(pedidos ? "La toma de pedidos está encendida." : "La toma de pedidos está apagada.");

    if (cargarPlantilla) {
      let cuerpo: { rubro: ClaveRubro } | { plantilla: Plantilla } = { rubro: tipo };
      if (tipo === "otros") {
        setGuardando("La IA está armando la plantilla de tu negocio…");
        const g = await json<{ origen: "ia" | "generica"; plantilla: Plantilla; motivo?: string }>(
          "/api/agent/rubro/generar",
          { method: "POST", body: JSON.stringify({ descripcion }) }
        );
        if (!g.ok || !g.data?.plantilla) {
          setGuardando(null);
          setError(g.mensaje ?? "No se pudo generar la plantilla. El tipo de negocio sí quedó guardado.");
          router.refresh();
          return;
        }
        if (g.data.origen === "generica" && g.data.motivo) partes.push(g.data.motivo);
        cuerpo = { plantilla: g.data.plantilla };
      }
      setGuardando("Cargando la plantilla del rubro…");
      const r2 = await json<{ etapas: "reemplazadas" | "conservadas"; conocimientoAgregado: number; respuestasAgregadas: number }>(
        "/api/agent/rubro",
        { method: "POST", body: JSON.stringify(cuerpo) }
      );
      if (!r2.ok || !r2.data) {
        setGuardando(null);
        setError(r2.mensaje ?? "El tipo de negocio quedó guardado, pero no se pudo cargar la plantilla.");
        router.refresh();
        return;
      }
      partes.push(
        r2.data.etapas === "reemplazadas"
          ? "Agente y pipeline listos."
          : "Agente listo; las etapas del pipeline se conservaron porque ya tienen clientes."
      );
      partes.push(
        `${r2.data.conocimientoAgregado} preguntas frecuentes y ${r2.data.respuestasAgregadas} respuestas rápidas agregadas. Completa los datos marcados [COMPLETAR] en Agente.`
      );
    }

    setGuardando(null);
    setHecho(partes.join(" "));
    setCargarPlantilla(false);
    // El menú (Citas, Configuración → Agenda) depende de la agenda: se repinta.
    router.refresh();
  }

  return (
    <div className="max-w-3xl space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Tipo de negocio</CardTitle>
          <CardDescription>
            Elige a qué se dedica este negocio. El CRM enciende lo que ese rubro usa y puede dejar
            listo el agente, el pipeline y las preguntas frecuentes de un clic.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" role="radiogroup" aria-label="Tipo de negocio">
            {RUBROS.map((r) => (
              <li key={r.clave}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={tipo === r.clave}
                  onClick={() => elegir(r.clave)}
                  className={
                    "flex h-full w-full items-start gap-3 rounded-md border p-3 text-left transition-colors " +
                    (tipo === r.clave ? "border-primary bg-brand-tint" : "hover:bg-accent")
                  }
                >
                  <span className="text-2xl leading-none" aria-hidden>
                    {r.emoji}
                  </span>
                  <span>
                    <span className="block text-sm font-medium">
                      {r.etiqueta}
                      {inicial.tipo === r.clave && (
                        <span className="ml-1.5 text-xs font-normal text-muted-foreground">(actual)</span>
                      )}
                    </span>
                    <span className="block text-xs text-muted-foreground">{r.descripcion}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>

          {tipo && (
            <div className="space-y-4 rounded-md border p-4">
              <p className="text-sm font-medium">Módulos</p>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm">Agenda de citas</p>
                  <p className="text-xs text-muted-foreground">
                    Calendario, horarios de atención, el agente agenda y reprograma, y recordatorios
                    por WhatsApp. Para clínicas, servicios, visitas inmobiliarias o reservas.
                  </p>
                </div>
                <Switch checked={agenda} label="Agenda de citas" onCheckedChange={setAgenda} />
              </div>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm">Toma de pedidos</p>
                  <p className="text-xs text-muted-foreground">
                    Menú con precios, zonas de delivery, el agente toma el pedido y calcula el total, y un tablero
                    de pedidos en tiempo real con avisos automáticos al cliente. Para restaurantes y comida rápida.
                  </p>
                </div>
                <Switch checked={pedidos} label="Toma de pedidos" onCheckedChange={setPedidos} />
              </div>

              <label className="flex items-start gap-2 border-t pt-4 text-sm">
                <input
                  type="checkbox"
                  className="mt-0.5 accent-primary"
                  checked={cargarPlantilla}
                  onChange={(e) => setCargarPlantilla(e.target.checked)}
                />
                <span>
                  Cargar también la plantilla de «{rubro?.etiqueta}»
                  <span className="block text-xs text-muted-foreground">
                    Agente (tono, instrucciones, saludo), etapas del pipeline, preguntas frecuentes y
                    respuestas rápidas del rubro.
                    {!cambioDeTipo && " Ya es tu tipo actual: márcalo solo si quieres volver a cargarla."}
                  </span>
                </span>
              </label>

              {tipo === "otros" && cargarPlantilla && (
                <div className="space-y-1.5">
                  <Label htmlFor="negocio-descripcion">Describe el negocio</Label>
                  <Textarea
                    id="negocio-descripcion"
                    rows={3}
                    maxLength={1500}
                    value={descripcion}
                    onChange={(e) => setDescripcion(e.target.value)}
                    placeholder="Ej.: Gimnasio en Miraflores con clases de funcional y spinning, membresías mensuales y una semana de prueba gratis."
                  />
                  <p className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden /> La IA arma la plantilla con la
                    llave de Configuración → IA.
                  </p>
                </div>
              )}

              <Button onClick={() => void guardar()} disabled={guardando !== null || faltaDescripcion}>
                {guardando ? "Guardando…" : "Guardar"}
              </Button>
              {guardando && <p className="text-xs text-muted-foreground">{guardando}</p>}
            </div>
          )}

          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {hecho && (
            <p role="status" className="text-sm text-success-text">
              {hecho}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
