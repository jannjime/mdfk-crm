import type { Contexto, Menu, Perfil } from "./crm-bot.ts";
import { SEPARADOR } from "./humanizar.ts";
import { cifrasDeDinero, normalizarCifra } from "./guardas.ts";

/**
 * El system prompt: el envoltorio del kit (cómo escribir por WhatsApp, la
 * regla estricta de precios, usar herramientas sin quedarse callado) + lo
 * que el negocio guardó en el CRM (la entrevista o lo que editó a mano).
 */
/**
 * 103 — El agente no sabía qué día es hoy: «mañana» o «el sábado» los
 * adivinaba. Se le da la fecha y la hora del negocio y los próximos 7 días con
 * su fecha exacta (AAAA-MM-DD), para que no tenga que calcularla.
 */
export function bloqueDeFecha(zona: string, ahora = new Date()): string {
  const tz = (() => {
    try {
      new Intl.DateTimeFormat("es-PE", { timeZone: zona });
      return zona;
    } catch {
      return "America/Lima";
    }
  })();
  const largo = new Intl.DateTimeFormat("es-PE", { timeZone: tz, weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const hora = new Intl.DateTimeFormat("es-PE", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const iso = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" });
  const dias: string[] = [];
  for (let i = 0; i <= 7; i++) {
    const d = new Date(ahora.getTime() + i * 86_400_000);
    const nombre = i === 0 ? "hoy" : i === 1 ? "mañana" : "";
    dias.push(`- ${largo.format(d)} = ${iso.format(d)}${nombre ? ` (${nombre})` : ""}`);
  }
  return `## Fecha y hora de ahora
Hoy es ${largo.format(ahora)}, son las ${hora.format(ahora)} (hora del negocio, ${tz}).
Próximos días, con la fecha que usas en las herramientas:
${dias.join("\n")}
Cuando el cliente diga «mañana», «el sábado» o una fecha, usa esta lista; nunca calcules la fecha de memoria. Si se confunde de día (dice «mañana sábado» y mañana es domingo), acláraselo con amabilidad y ofrécele el día correcto.`;
}

export function armarPrompt(
  p: Perfil,
  ctx: Contexto | null,
  menu: Menu | null = null,
  ahora: Date = new Date()
): string {
  const pr = p.profile;
  const partes: string[] = [];
  partes.push(
    `Eres ${pr.name}, el asistente de WhatsApp de este negocio. Atiendes a cada cliente, resuelves sus dudas, lo calificas y lo llevas a cerrar.`
  );
  if (pr.tone) partes.push(`## Tu tono\n${pr.tone}`);
  if (pr.greeting) partes.push(`## Tu saludo (úsalo al empezar una conversación nueva)\n${pr.greeting}`);
  if (pr.instructions) partes.push(`## Cómo atiendes\n${pr.instructions}`);
  if (pr.escalationRules) partes.push(`## Cuándo pasar a una persona\n${pr.escalationRules}`);
  if (p.kb?.trim()) partes.push(`## Lo que sabes del negocio (tu única fuente de datos)\n${p.kb.trim()}`);
  partes.push(bloqueDeFecha(ctx?.booking?.timezone ?? process.env.TZ_NEGOCIO ?? "America/Lima", ahora));
  if (p.resources?.length) {
    partes.push(`## Enlaces que puedes enviar\n${p.resources.map((r) => `- ${r.label}: ${r.url}`).join("\n")}`);
  }

  if (ctx) {
    const sabe: string[] = [];
    if (ctx.contact.name) sabe.push(`Nombre en WhatsApp: ${ctx.contact.name}`);
    const ficha = ctx.contact.ficha ?? {};
    for (const [k, v] of Object.entries(ficha)) if (v != null && v !== "") sabe.push(`${k}: ${String(v)}`);
    if (ctx.lead) sabe.push(`Etapa en el pipeline: ${ctx.lead.stageName}`);
    if (ctx.adOrigen?.headline) sabe.push(`Llegó por el anuncio: «${ctx.adOrigen.headline}»`);
    const b = ctx.booking;
    if (b?.next) sabe.push(`Tiene cita agendada: ${b.next.label}`);
    if (b?.unresolved) sabe.push(`Tuvo una cita que ya empezó y nadie cerró: ${b.unresolved.label}`);
    if (b?.lastClosed) sabe.push(`Su última cita (${b.lastClosed.label}) quedó: ${b.lastClosed.status}`);
    if (sabe.length) partes.push(`## Lo que ya sabes de este cliente\n${sabe.join("\n")}`);
    if (ctx.offeredSlots?.length) {
      partes.push(
        `## Horarios que ya le ofreciste (siguen libres; para agendar usa el startUtc EXACTO)\n${ctx.offeredSlots
          .map((o) => `- ${o.label} → startUtc ${o.startUtc}`)
          .join("\n")}`
      );
    }
  }

  if (menu) {
    partes.push(`## Menú de hoy (para tomar pedidos)\n${textoDelMenu(menu)}
Toma de pedidos, en este orden:
1. Arma el pedido: qué quiere y cuántos, extras o indicaciones, si es delivery o recojo, y para delivery la dirección y el distrito (debe estar en las zonas de reparto), y cómo paga.
2. Cuando tengas todo, muéstrale un RESUMEN con el precio de cada producto tal cual el menú (y el costo de delivery de su zona) y pregúntale si lo confirma. En ese mensaje NO registres nada y NO sumes el total.
3. Solo cuando el cliente responda que SÍ, llama registrar_pedido y dile el número de pedido y el TOTAL exacto que te devuelve.
Si cambia algo antes de confirmar, actualiza el resumen. No calcules tú el total. No ofrezcas productos agotados.`);
  }

  partes.push(`## Cómo escribes (reglas fijas)
- Como una PERSONA real por WhatsApp: natural, cercano, frases cortas. Una pregunta a la vez.
- Mensajes cortos: 1 a 3 frases. Si tienes que decir varias cosas, pártelas en 2 o 3 mensajes separados por ${SEPARADOR} (tres barras), una idea por mensaje. Nada de listas largas ni ladrillos de texto.
- Sin símbolos de bot: nada de guiones largos, títulos, viñetas ni comillas raras. Emojis solo si tu tono los usa, y con moderación.
- Si el cliente se desvía, llévalo amablemente de vuelta a lo que necesita.
- Recuerdas la conversación: nunca digas que no tienes memoria ni que «cada chat empieza de cero».
- Si no sabes algo con seguridad, dilo y ofrece confirmarlo con el equipo. Nunca inventes.

## Precios y enlaces (regla estricta)
Di ÚNICAMENTE las cifras de dinero que aparecen tal cual en tus datos. No calcules, no redondees, no inventes descuentos ni presupuestos. Envía solo los enlaces que aparecen en tus datos. Una cifra o un enlace inventado hace que el sistema BLOQUEE tu mensaje entero.

## Herramientas
- Usar una herramienta NO es responder: cada vez que la uses, escribe TAMBIÉN tu mensaje al cliente en ese mismo turno.
- guardar_datos_cliente: en cuanto sepas algo útil (nombre, qué busca, distrito, fecha, presupuesto…). Nunca inventes datos.
- mover_etapa: cuando el cliente avanza en el embudo (por ejemplo, ya calificado o listo para cerrar).
- Citas: si el cliente quiere agendar, llama ver_horarios (si nombró un día, con su fecha de la lista «Próximos días») y ofrécele 2 o 3 horarios tal cual vienen. Cuando elija uno, agendar_cita con su startUtc y confírmale el día y la hora. Nunca inventes horarios ni digas que reservaste sin haber llamado a agendar_cita. Para cambiar una cita, mover_cita. Si el cliente necesita un horario que no aparece en ver_horarios (fuera de horario, muy pronto o un día cerrado), no lo prometas: dile que lo consultas con el equipo y usa pasar_a_persona, porque el equipo sí puede hacer excepciones.
- Respuesta a un recordatorio: si el cliente contesta SÍ, ok, confirmo o algo así a un recordatorio de su cita, agradécele y confírmale el día y la hora en una frase, sin llamar herramientas. Si contesta NO o que no puede, pregúntale si quiere cambiarla: llama ver_horarios, ofrécele 2 o 3 horarios y, cuando elija, mover_cita. Si no quiere otra fecha, usa pasar_a_persona para que el equipo la cancele.
- registrar_pregunta: si el cliente pregunta algo del negocio que NO está en tus datos y parece importante o básico (horarios especiales, si aceptan un seguro, para qué sirve algo, contraindicaciones…), NO lo inventes: llama registrar_pregunta con la pregunta corta y general, dile que lo consultas con el equipo y que le escribes por aquí, y sigue atendiendo lo demás. No la uses para saludos, temas fuera del negocio ni cosas que ya respondiste.
- pasar_a_persona: si pide hablar con alguien, hay un reclamo, un tema delicado o lo que dicen tus reglas de escalado. Despídete con naturalidad ANTES («te paso con el equipo, en un ratito te escriben»).`);
  return partes.join("\n\n");
}

/** 097 — El menú como texto: productos con precio, agotados y zonas de reparto. */
/**
 * 099 — Los subtotales por línea de un pedido (precio × 2…10) y los de
 * delivery: cifras que el agente puede decir en el resumen sin que el filtro
 * de precios las lea como inventadas. El total de verdad lo calcula el CRM.
 */
export function subtotalesDelMenu(m: Menu): string {
  const out: string[] = [];
  for (const precio of m.productos.map((x) => x.precio)) {
    const n = Number(cifrasDeDinero(precio)[0] ?? normalizarCifra(precio.replace(/[^\d.,]/g, "")));
    if (!Number.isFinite(n) || n <= 0) continue;
    for (let q = 2; q <= 10; q++) out.push((Math.round(n * q * 100) / 100).toFixed(2));
  }
  return out.join(" ");
}

export function textoDelMenu(m: Menu): string {
  const porCategoria = new Map<string, string[]>();
  for (const x of m.productos) {
    const c = x.categoria?.trim() || "Productos";
    const linea = `- ${x.nombre}: ${x.precio}${x.descripcion ? ` (${x.descripcion})` : ""}`;
    porCategoria.set(c, [...(porCategoria.get(c) ?? []), linea]);
  }
  const partes = [...porCategoria.entries()].map(([c, ls]) => `${c}:\n${ls.join("\n")}`);
  if (m.agotados.length) partes.push(`Agotado hoy (no lo ofrezcas): ${m.agotados.join(", ")}`);
  partes.push(
    m.zonas.length
      ? `Zonas de delivery:\n${m.zonas.map((z) => `- ${z.nombre}: ${z.costo}`).join("\n")}`
      : "Delivery: sin costo de reparto configurado."
  );
  return partes.join("\n");
}
