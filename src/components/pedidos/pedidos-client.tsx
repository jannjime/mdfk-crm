"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Bike, Check, MessageSquareText, Plus, Store, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { formatMoneyCents, parseMoneyToCents } from "@/lib/money";
import {
  COLUMNAS_TABLERO,
  ETIQUETA_ESTADO,
  siguienteEstado,
  type Entrega,
  type EstadoPedido,
} from "@/lib/pedidos";

type Item = { nombre: string; precioUnitCents: number; cantidad: number; notas: string | null };
type Pedido = {
  id: string;
  numero: number;
  estado: EstadoPedido;
  entrega: Entrega;
  clienteNombre: string | null;
  clienteTelefono: string | null;
  conversationId: string | null;
  direccion: string | null;
  zona: string | null;
  referencia: string | null;
  pago: string | null;
  pagado: boolean;
  notas: string | null;
  deliveryCents: number;
  totalCents: number;
  currency: string;
  origen: "agente" | "equipo";
  createdAt: string;
  items: Item[];
};
type Resumen = {
  pedidos: number;
  cancelados: number;
  ventasCents: number;
  ticketPromedioCents: number;
  top: { nombre: string; cantidad: number }[];
};
type Producto = {
  id: string;
  nombre: string;
  descripcion: string | null;
  categoria: string | null;
  precioCents: number;
  disponible: boolean;
};
type Zona = { nombre: string; costoCents: number };

function hace(iso: string): string {
  const min = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (min < 1) return "ahora";
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  return `hace ${h} h ${min % 60} min`;
}

/**
 * 097 — Pantalla Pedidos: el tablero de cocina (con el resumen del día) y el
 * menú con sus zonas de reparto. Se refresca sola cada 10 s.
 */
export function PedidosClient({ moneda, puedeEditarMenu }: { moneda: string; puedeEditarMenu: boolean }) {
  const [pestana, setPestana] = useState<"tablero" | "menu">("tablero");
  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 sm:px-6 sm:py-4">
        <h2 className="text-[17px] font-bold tracking-tight">Pedidos</h2>
        <div className="flex gap-1 rounded-full border p-1" role="tablist">
          {(
            [
              ["tablero", "Tablero"],
              ["menu", "Menú y delivery"],
            ] as const
          ).map(([k, t]) => (
            <button
              key={k}
              role="tab"
              aria-selected={pestana === k}
              onClick={() => setPestana(k)}
              className={
                "rounded-full px-3 py-1 text-sm " +
                (pestana === k ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")
              }
            >
              {t}
            </button>
          ))}
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-auto p-4 sm:p-6">
        {pestana === "tablero" ? <Tablero /> : <Menu moneda={moneda} puedeEditar={puedeEditarMenu} />}
      </div>
    </div>
  );
}

function Tablero() {
  const [pedidos, setPedidos] = useState<Pedido[] | null>(null);
  const [resumen, setResumen] = useState<Resumen | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    const res = await fetch("/api/pedidos").catch(() => null);
    if (!res?.ok) return;
    const d = (await res.json()) as { pedidos: Pedido[]; resumen: Resumen };
    setPedidos(d.pedidos);
    setResumen(d.resumen);
  }, []);

  useEffect(() => {
    void cargar();
    const t = setInterval(() => void cargar(), 10_000);
    return () => clearInterval(t);
  }, [cargar]);

  async function cambiar(p: Pedido, cambio: { estado?: EstadoPedido; pagado?: boolean }) {
    setOcupado(p.id);
    setError(null);
    setAviso(null);
    const res = await fetch(`/api/pedidos/${p.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(cambio),
    }).catch(() => null);
    const d = (await res?.json().catch(() => null)) as { aviso?: string; error?: { message?: string } } | null;
    setOcupado(null);
    if (!res?.ok) {
      setError(d?.error?.message ?? "No se pudo actualizar el pedido");
    } else if (d?.aviso === "enviado") {
      setAviso(`Pedido #${p.numero}: se le avisó al cliente por WhatsApp.`);
    } else if (d?.aviso === "fallo") {
      setAviso(`Pedido #${p.numero} actualizado, pero no se pudo avisar al cliente (revisa la conversación).`);
    }
    void cargar();
  }

  const moneda = pedidos?.[0]?.currency ?? "PEN";
  const f = (c: number, cur = moneda) => formatMoneyCents(c, cur) ?? "";

  if (!pedidos) return <p className="text-sm text-muted-foreground">Cargando pedidos…</p>;

  return (
    <div className="space-y-4">
      {resumen && (
        <div className="grid gap-3 sm:grid-cols-4" data-testid="resumen-dia">
          <Dato titulo="Pedidos hoy" valor={String(resumen.pedidos)} />
          <Dato titulo="Ventas hoy" valor={f(resumen.ventasCents)} />
          <Dato titulo="Ticket promedio" valor={resumen.pedidos ? f(resumen.ticketPromedioCents) : "—"} />
          <Dato
            titulo="Lo más pedido"
            valor={resumen.top.length ? resumen.top.map((t) => `${t.nombre} (${t.cantidad})`).join(", ") : "—"}
            pequeno
          />
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {aviso && (
        <p role="status" className="text-sm text-success-text">
          {aviso}
        </p>
      )}
      {pedidos.length === 0 && (
        <p className="rounded-lg border bg-card p-6 text-center text-sm text-muted-foreground">
          Todavía no hay pedidos hoy. Cuando tu agente tome uno por WhatsApp, aparece aquí.
        </p>
      )}
      <div className="flex gap-3 overflow-x-auto pb-2">
        {COLUMNAS_TABLERO.map((col) => {
          const lista = pedidos.filter((p) => col.estados.includes(p.estado));
          return (
            <section key={col.clave} className="w-72 shrink-0 rounded-xl border bg-subtle p-2" aria-label={col.titulo}>
              <h3 className="flex items-center justify-between px-1 pb-2 text-sm font-medium">
                {col.titulo}
                <span className="rounded-full border px-2 text-xs text-muted-foreground">{lista.length}</span>
              </h3>
              <div className="space-y-2">
                {lista.map((p) => (
                  <Tarjeta key={p.id} p={p} f={f} ocupado={ocupado === p.id} onCambiar={(c) => void cambiar(p, c)} />
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function Dato({ titulo, valor, pequeno }: { titulo: string; valor: string; pequeno?: boolean }) {
  return (
    <div className="rounded-lg border bg-card px-4 py-3">
      <p className="text-xs text-muted-foreground">{titulo}</p>
      <p className={pequeno ? "text-sm font-medium" : "text-xl font-bold tracking-tight"}>{valor}</p>
    </div>
  );
}

function Tarjeta({
  p,
  f,
  ocupado,
  onCambiar,
}: {
  p: Pedido;
  f: (c: number, cur?: string) => string;
  ocupado: boolean;
  onCambiar: (c: { estado?: EstadoPedido; pagado?: boolean }) => void;
}) {
  const sig = siguienteEstado(p.estado, p.entrega);
  return (
    <article className="space-y-2 rounded-lg border bg-card p-3 text-sm shadow-sm" data-testid={`pedido-${p.numero}`}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-semibold">
            #{p.numero} · {p.clienteNombre ?? "Cliente"}
          </p>
          <p className="text-xs text-muted-foreground">
            {hace(p.createdAt)} · {p.origen === "agente" ? "tomado por la IA" : "tomado por el equipo"}
          </p>
        </div>
        {p.conversationId && (
          <Link
            href={`/inbox/${p.conversationId}`}
            className="text-muted-foreground hover:text-foreground"
            title="Abrir la conversación"
          >
            <MessageSquareText className="h-4 w-4" />
          </Link>
        )}
      </div>
      <p className="flex items-center gap-1 text-xs">
        {p.entrega === "delivery" ? <Bike className="h-3.5 w-3.5" /> : <Store className="h-3.5 w-3.5" />}
        {p.entrega === "delivery"
          ? `Delivery${p.zona ? ` · ${p.zona}` : ""}${p.direccion ? ` · ${p.direccion}` : ""}`
          : "Recojo en local"}
      </p>
      {p.referencia && <p className="text-xs text-muted-foreground">Ref.: {p.referencia}</p>}
      <ul className="space-y-0.5">
        {p.items.map((i, k) => (
          <li key={k}>
            <span className="font-medium">{i.cantidad} ×</span> {i.nombre}
            {i.notas && <span className="text-muted-foreground"> · {i.notas}</span>}
          </li>
        ))}
      </ul>
      {p.notas && <p className="text-xs text-muted-foreground">Nota: {p.notas}</p>}
      <div className="flex items-center justify-between border-t pt-2">
        <div>
          <p className="font-semibold">{f(p.totalCents, p.currency)}</p>
          <p className="text-xs text-muted-foreground">
            {p.pago ?? "Pago por definir"}
            {p.entrega === "delivery" && p.deliveryCents > 0 && ` · incluye delivery ${f(p.deliveryCents, p.currency)}`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onCambiar({ pagado: !p.pagado })}
          disabled={ocupado}
          className={
            "rounded-full border px-2 py-0.5 text-xs " +
            (p.pagado ? "border-success-soft bg-success-tint text-success-text" : "text-muted-foreground")
          }
        >
          {p.pagado ? "Pagado ✓" : "Marcar pagado"}
        </button>
      </div>
      {p.estado !== "entregado" && p.estado !== "cancelado" && (
        <div className="flex gap-2">
          {sig && (
            <Button size="sm" className="flex-1" disabled={ocupado} onClick={() => onCambiar({ estado: sig })}>
              <Check className="mr-1 h-4 w-4" />
              {ETIQUETA_ESTADO[sig]}
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            disabled={ocupado}
            title="Cancelar pedido"
            aria-label={`Cancelar pedido ${p.numero}`}
            onClick={() => {
              if (window.confirm(`¿Cancelar el pedido #${p.numero}?`)) onCambiar({ estado: "cancelado" });
            }}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      )}
    </article>
  );
}

function Menu({ moneda, puedeEditar }: { moneda: string; puedeEditar: boolean }) {
  const [productos, setProductos] = useState<Producto[] | null>(null);
  const [zonas, setZonas] = useState<Zona[]>([]);
  const [nuevo, setNuevo] = useState({ nombre: "", categoria: "", precio: "", descripcion: "" });
  const [error, setError] = useState<string | null>(null);
  const [guardado, setGuardado] = useState<string | null>(null);
  const f = (c: number) => formatMoneyCents(c, moneda) ?? "";

  const cargar = useCallback(async () => {
    const res = await fetch("/api/menu").catch(() => null);
    if (!res?.ok) return;
    const d = (await res.json()) as { productos: Producto[]; zonas: Zona[] };
    setProductos(d.productos);
    setZonas(d.zonas.map((z) => ({ nombre: z.nombre, costoCents: z.costoCents })));
  }, []);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  async function llamar(url: string, method: string, body?: unknown): Promise<boolean> {
    setError(null);
    const res = await fetch(url, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    }).catch(() => null);
    if (!res?.ok) {
      const d = (await res?.json().catch(() => null)) as { error?: { message?: string } } | null;
      setError(d?.error?.message ?? "No se pudo guardar");
      return false;
    }
    return true;
  }

  async function agregar() {
    const precioCents = parseMoneyToCents(nuevo.precio);
    if (!nuevo.nombre.trim() || precioCents === null) {
      setError("Pon el nombre y un precio válido");
      return;
    }
    const ok = await llamar("/api/menu", "POST", {
      nombre: nuevo.nombre,
      categoria: nuevo.categoria || null,
      descripcion: nuevo.descripcion || null,
      precioCents,
    });
    if (ok) {
      setNuevo({ nombre: "", categoria: nuevo.categoria, precio: "", descripcion: "" });
      void cargar();
    }
  }

  const porCategoria = useMemo(() => {
    const m = new Map<string, Producto[]>();
    for (const p of productos ?? []) {
      const c = p.categoria?.trim() || "Sin categoría";
      m.set(c, [...(m.get(c) ?? []), p]);
    }
    return [...m.entries()];
  }, [productos]);

  if (!productos) return <p className="text-sm text-muted-foreground">Cargando menú…</p>;

  return (
    <div className="grid max-w-5xl gap-4 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle>Menú</CardTitle>
          <CardDescription>
            Lo que tu agente ofrece y con lo que calcula el total. Marca «Agotado» y deja de ofrecerlo al instante.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {puedeEditar && (
            <div className="grid gap-2 rounded-md border p-3 sm:grid-cols-[1fr_8rem_7rem_auto]">
              <Input
                aria-label="Nombre del producto"
                placeholder="Nombre (ej. Hamburguesa clásica)"
                value={nuevo.nombre}
                onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value })}
              />
              <Input
                aria-label="Categoría"
                placeholder="Categoría"
                value={nuevo.categoria}
                onChange={(e) => setNuevo({ ...nuevo, categoria: e.target.value })}
              />
              <Input
                aria-label="Precio"
                placeholder="Precio"
                inputMode="decimal"
                value={nuevo.precio}
                onChange={(e) => setNuevo({ ...nuevo, precio: e.target.value })}
              />
              <Button onClick={() => void agregar()}>
                <Plus className="mr-1 h-4 w-4" /> Agregar
              </Button>
              <Input
                className="sm:col-span-4"
                aria-label="Descripción"
                placeholder="Descripción corta (opcional): qué lleva, tamaño…"
                value={nuevo.descripcion}
                onChange={(e) => setNuevo({ ...nuevo, descripcion: e.target.value })}
              />
            </div>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {productos.length === 0 && (
            <p className="text-sm text-muted-foreground">Tu menú está vacío. Agrega tu primer producto arriba.</p>
          )}
          {porCategoria.map(([cat, lista]) => (
            <div key={cat} className="space-y-1">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{cat}</p>
              <ul className="divide-y rounded-md border">
                {lista.map((p) => (
                  <li key={p.id} className="flex items-center gap-3 px-3 py-2" data-testid={`producto-${p.nombre}`}>
                    <div className="min-w-0 flex-1">
                      <p className={"text-sm font-medium " + (p.disponible ? "" : "text-muted-foreground line-through")}>
                        {p.nombre}
                      </p>
                      {p.descripcion && <p className="truncate text-xs text-muted-foreground">{p.descripcion}</p>}
                    </div>
                    <span className="text-sm">{f(p.precioCents)}</span>
                    <span className="w-16 text-right text-xs text-muted-foreground">
                      {p.disponible ? "Disponible" : "Agotado"}
                    </span>
                    <Switch
                      checked={p.disponible}
                      label={`${p.nombre} disponible`}
                      onCheckedChange={async (v) => {
                        if (await llamar(`/api/menu/${p.id}`, "PATCH", { disponible: v })) void cargar();
                      }}
                    />
                    {puedeEditar && (
                      <button
                        type="button"
                        aria-label={`Quitar ${p.nombre}`}
                        className="text-muted-foreground hover:text-destructive"
                        onClick={async () => {
                          if (window.confirm(`¿Quitar «${p.nombre}» del menú?`) && (await llamar(`/api/menu/${p.id}`, "DELETE")))
                            void cargar();
                        }}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Zonas de delivery</CardTitle>
          <CardDescription>
            Dónde repartes y cuánto cuesta. El agente solo acepta delivery a estas zonas. Sin zonas, el delivery no
            cobra.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {zonas.map((z, i) => (
            <div key={i} className="flex gap-2">
              <Input
                aria-label={`Nombre de la zona ${i + 1}`}
                value={z.nombre}
                disabled={!puedeEditar}
                onChange={(e) => setZonas(zonas.map((x, k) => (k === i ? { ...x, nombre: e.target.value } : x)))}
              />
              <Input
                aria-label={`Costo de la zona ${i + 1}`}
                className="w-24"
                inputMode="decimal"
                disabled={!puedeEditar}
                defaultValue={(z.costoCents / 100).toFixed(2)}
                onBlur={(e) => {
                  const c = parseMoneyToCents(e.target.value) ?? 0;
                  setZonas(zonas.map((x, k) => (k === i ? { ...x, costoCents: c } : x)));
                }}
              />
              {puedeEditar && (
                <button
                  type="button"
                  aria-label={`Quitar zona ${z.nombre}`}
                  className="text-muted-foreground hover:text-destructive"
                  onClick={() => setZonas(zonas.filter((_, k) => k !== i))}
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
          {puedeEditar && (
            <div className="flex gap-2 pt-1">
              <Button variant="outline" size="sm" onClick={() => setZonas([...zonas, { nombre: "", costoCents: 0 }])}>
                <Plus className="mr-1 h-4 w-4" /> Agregar zona
              </Button>
              <Button
                size="sm"
                onClick={async () => {
                  setGuardado(null);
                  const ok = await llamar("/api/menu/zonas", "PUT", { zonas: zonas.filter((z) => z.nombre.trim()) });
                  if (ok) {
                    setGuardado("Zonas guardadas ✓");
                    void cargar();
                  }
                }}
              >
                Guardar zonas
              </Button>
            </div>
          )}
          {guardado && (
            <p role="status" className="text-xs text-success-text">
              {guardado}
            </p>
          )}
          <Label className="block pt-2 text-xs font-normal text-muted-foreground">
            Ej.: Surco S/ 6.00 · Miraflores S/ 6.00 · La Molina S/ 9.00
          </Label>
        </CardContent>
      </Card>
    </div>
  );
}
