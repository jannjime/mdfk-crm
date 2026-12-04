"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * 102 — Cintillo del modo demo: avisa que todo se borra y deja limpiar la
 * instancia al terminar una presentación.
 */
export function DemoBanner({ hora, puedeLimpiar }: { hora: number; puedeLimpiar: boolean }) {
  const [limpiando, setLimpiando] = useState(false);

  async function limpiar() {
    if (!window.confirm("¿Borrar todo lo de esta demo y dejarla como nueva? Se cerrará la sesión.")) return;
    setLimpiando(true);
    await fetch("/api/demo/limpiar", { method: "POST" }).catch(() => null);
    window.location.assign("/login");
  }

  return (
    <div
      data-testid="demo-banner"
      className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-brand/30 bg-brand/5 px-4 py-2 text-sm"
    >
      <Sparkles className="h-4 w-4 shrink-0 text-brand-text" />
      <span className="min-w-0 flex-1">
        <strong>Estás en la demo.</strong> Personalízala a tu manera: tipo de negocio, marca, colores y
        agente. Todo se borra cada día a las {hora}:00.
      </span>
      {puedeLimpiar && (
        <Button size="sm" variant="outline" disabled={limpiando} onClick={() => void limpiar()}>
          {limpiando ? "Limpiando…" : "Dejar limpia ahora"}
        </Button>
      )}
    </div>
  );
}
