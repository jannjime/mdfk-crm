/**
 * 091 — Un juego de datos de demostración: un negocio de ejemplo completo
 * (clientes con sus conversaciones, conocimiento, agente, una corrida del
 * Laboratorio y respuestas rápidas). Hay uno por tipo de negocio.
 */
export type DemoMensaje = { dir: "in" | "out"; text: string; hoursAgo: number; ai?: boolean };

export type DemoContacto = {
  phone: string;
  name: string;
  notes?: string;
  stage: string;
  /** Lo que el agente fue anotando del cliente. */
  ficha?: Record<string, string>;
  /** Monto del pedido o trato, en centavos de la moneda del juego. */
  montoCents?: number;
  /** La conversación la tomó una persona (IA en pausa). */
  atendidaPorPersona?: boolean;
  thread: DemoMensaje[];
};

export type DemoKb = { kind: "qa" | "block"; question?: string; answer?: string; content?: string };

export type CasoLab = {
  persona: string;
  veredicto: "verde" | "amarillo" | "rojo";
  hallazgos: unknown[];
  transcript: { role: string; text: string }[];
};

export type DemoDataset = {
  clave: "ferreteria" | "hamburgueseria";
  nombre: string;
  moneda?: string;
  contactos: DemoContacto[];
  kb: DemoKb[];
  agente: {
    name: string;
    tone: string;
    instructions: string;
    escalationRules: string;
    greeting: string;
  };
  /** Etapas propias del rubro; si faltan, se usan las que ya tiene el negocio. */
  etapas?: { abiertas: readonly string[]; ganada: string; perdida: string };
  laboratorio: { score: number; casos: CasoLab[] };
  respuestas: { atajo: string; texto: string }[];
  /** 097 — Toma de pedidos: menú, zonas y pedidos de ejemplo (por teléfono del cliente). */
  pedidos?: {
    menu: { nombre: string; categoria: string; precioCents: number; descripcion?: string; disponible?: boolean }[];
    zonas: { nombre: string; costoCents: number }[];
    ejemplos: {
      phone: string;
      estado: "nuevo" | "confirmado" | "en_preparacion" | "en_camino" | "listo" | "entregado";
      entrega: "delivery" | "recojo";
      items: { nombre: string; cantidad: number; notas?: string }[];
      zona?: string;
      direccion?: string;
      pago: string;
      pagado: boolean;
      hoursAgo: number;
    }[];
  };
};
