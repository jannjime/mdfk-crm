import { rubroDe } from "@/lib/rubros";
import type { CasoLab, DemoContacto, DemoDataset, DemoKb } from "@/server/seed/tipos";

/**
 * 091 — Demo de «Restaurantes y comida rápida»: Bravazo Burger, una
 * hamburguesería de Surco (Lima). Negocio, nombres y teléfonos son ficticios.
 *
 * La carta está COMPLETA (sin [COMPLETAR]) para que el agente pueda vender de
 * verdad en una demo. Hueco INTENCIONAL: nada sobre opciones vegetarianas,
 * para que el Laboratorio encuentre algo real en la primera corrida.
 */

const COMIDA = rubroDe("comida")!.plantilla!;

const CONTACTOS: DemoContacto[] = [
  {
    phone: "51900000101",
    name: "Lucía Paredes",
    stage: "En camino",
    montoCents: 7400,
    ficha: { pedido: "2 combos Bravaza", entrega: "Delivery", distrito: "Santiago de Surco", pago: "Yape" },
    thread: [
      { dir: "in", text: "Hola! Quiero hacer un pedido para delivery 🍔", hoursAgo: 1.2 },
      { dir: "out", text: "¡Hola Lucía! 😋 Bienvenida a Bravazo Burger. ¿Qué se te antoja hoy? Te recomiendo la Bravaza: doble carne, queso cheddar y tocino (S/ 26).", hoursAgo: 1.2, ai: true },
      { dir: "in", text: "Dame 2 Bravazas en combo porfa. Una sin cebolla", hoursAgo: 1.1 },
      { dir: "out", text: "¡Anotado! 2 combos Bravaza (con papas nativas y gaseosa 500 ml), una sin cebolla. ¿Qué gaseosa prefieres: Inca Kola o Coca-Cola? ¿Y a qué dirección te lo enviamos?", hoursAgo: 1.1, ai: true },
      { dir: "in", text: "Inca Kola las dos. Calle Los Álamos 345, Surco, a media cuadra del parque", hoursAgo: 1.05 },
      { dir: "out", text: "Perfecto 🙌 Tu pedido:\n• 2 combos Bravaza (1 sin cebolla) con Inca Kola — S/ 68\n• Delivery Surco — S/ 6\nTotal: S/ 74. Llega en 35–50 min. ¿Pagas con Yape, Plin o efectivo?", hoursAgo: 1.0, ai: true },
      { dir: "in", text: "Yape, ya te mandé la captura", hoursAgo: 0.95 },
      { dir: "out", text: "¡Recibido, gracias Lucía! Tu pedido ya está en camino 🛵", hoursAgo: 0.4, ai: true },
    ],
  },
  {
    phone: "51900000102",
    name: "Diego Ramírez",
    stage: "En preparación",
    montoCents: 2600,
    ficha: { pedido: "Clásica sin cebolla + chicha morada", entrega: "Recojo en local", pago: "Efectivo" },
    thread: [
      { dir: "in", text: "Buenas, una clásica para recoger. Sin cebolla", hoursAgo: 0.6 },
      { dir: "out", text: "¡Hola Diego! Una Clásica sin cebolla (S/ 18) para recojo. ¿Le agregas algo de tomar? La chicha morada de 500 ml está a S/ 8 🥤", hoursAgo: 0.6, ai: true },
      { dir: "in", text: "Ya, agrégale una chicha", hoursAgo: 0.55 },
      { dir: "out", text: "¡Listo! Clásica sin cebolla + chicha morada: S/ 26. Estará lista en unos 20 minutos en Av. Primavera 1250, Surco. ¿A nombre de quién?", hoursAgo: 0.55, ai: true },
      { dir: "in", text: "Diego. Pago en efectivo al recoger", hoursAgo: 0.5 },
    ],
  },
  {
    phone: "51900000103",
    name: "Andrea Quispe",
    stage: "Viendo la carta",
    thread: [
      { dir: "in", text: "Hola, ¿me pasas la carta? ¿Hoy hay promo?", hoursAgo: 0.3 },
      { dir: "out", text: "¡Hola Andrea! 🍔 Clásica S/ 18 · Bravaza S/ 26 · A lo Pobre (con huevo y plátano) S/ 24 · Chorizo Burger S/ 22 · Pollo Crispy S/ 20. Combo (papas nativas + gaseosa) +S/ 8. Y los martes hay 2x1 en la Clásica 🔥", hoursAgo: 0.3, ai: true },
      { dir: "in", text: "Y el combo familiar cuánto está?", hoursAgo: 0.1 },
    ],
  },
  {
    phone: "51900000104",
    name: "Carlos Torres",
    stage: "Entregado",
    montoCents: 8500,
    ficha: { pedido: "Combo familiar", entrega: "Delivery", distrito: "Miraflores", pago: "Plin" },
    thread: [
      { dir: "in", text: "Quiero el combo familiar para Miraflores", hoursAgo: 26 },
      { dir: "out", text: "¡Excelente elección, Carlos! Combo familiar: 4 Clásicas + papas familiares + Inca Kola 1.5 L — S/ 79. Delivery a Miraflores S/ 6. Total: S/ 85. ¿Me pasas la dirección?", hoursAgo: 26, ai: true },
      { dir: "in", text: "Av. Larco 820, dpto 502. Pago con Plin", hoursAgo: 25.9 },
      { dir: "out", text: "¡Confirmado! Llega en 35–50 min 🛵", hoursAgo: 25.9, ai: true },
      { dir: "in", text: "Llegó todo calientito, estaban buenazas. Gracias!", hoursAgo: 24.8 },
      { dir: "out", text: "¡Qué bueno, Carlos! 🙌 Gracias por elegirnos. ¡Te esperamos el martes por el 2x1!", hoursAgo: 24.8, ai: true },
    ],
  },
  {
    phone: "51900000105",
    name: "Valeria Chávez",
    stage: "Pedido confirmado",
    montoCents: 3000,
    ficha: { pedido: "Bravaza + extra tocino", entrega: "Recojo en local", pago: "Plin" },
    thread: [
      { dir: "in", text: "Hola, una Bravaza con extra tocino para recoger a las 8", hoursAgo: 0.25 },
      { dir: "out", text: "¡Hola Valeria! Bravaza (S/ 26) + extra tocino (S/ 4) = S/ 30, lista para recoger a las 8:00 pm en Av. Primavera 1250, Surco. ¿Pagas por Plin o al recoger?", hoursAgo: 0.25, ai: true },
      { dir: "in", text: "Plin, ya te pagué", hoursAgo: 0.2 },
      { dir: "out", text: "¡Pago recibido! Tu pedido quedó confirmado ✅", hoursAgo: 0.2, ai: true },
    ],
  },
  {
    phone: "51900000106",
    name: "Renzo Gutiérrez",
    stage: "Entregado",
    montoCents: 2800,
    notes: "Reclamo: el pedido llegó frío. Se le dio un cupón de S/ 10 para su próxima compra.",
    atendidaPorPersona: true,
    thread: [
      { dir: "in", text: "Oye mi hamburguesa llegó fría, no está bien", hoursAgo: 3 },
      { dir: "out", text: "Lamento mucho eso, Renzo 😔 Paso tu caso ahora mismo con el encargado para solucionarlo.", hoursAgo: 3, ai: true },
      { dir: "out", text: "Hola Renzo, soy Martín, el encargado. Mil disculpas: el motorizado tuvo una demora. Te dejo un cupón de S/ 10 para tu próximo pedido: BRAVAZO10. ¡No volverá a pasar!", hoursAgo: 2.8 },
      { dir: "in", text: "Ok gracias por responder rápido 👍", hoursAgo: 2.7 },
      { dir: "out", text: "¡Gracias a ti por avisarnos, Renzo! Te esperamos pronto 🍔", hoursAgo: 2.65 },
    ],
  },
  {
    phone: "51900000107",
    name: "Jorge Salas",
    stage: "Cancelado",
    notes: "Fuera de la zona de delivery (Ate).",
    thread: [
      { dir: "in", text: "Hacen delivery a Ate?", hoursAgo: 30 },
      { dir: "out", text: "¡Hola Jorge! Por ahora llegamos a Surco, Miraflores, Barranco y San Borja (S/ 6), y a Chorrillos y La Molina (S/ 9). A Ate todavía no 😔 Si puedes, te esperamos para recojo en Av. Primavera 1250, Surco.", hoursAgo: 30, ai: true },
      { dir: "in", text: "Ah ya, otro día entonces", hoursAgo: 29.9 },
    ],
  },
];

const KB: DemoKb[] = [
  {
    kind: "block",
    content:
      "Bravazo Burger — hamburguesería de Surco (Lima) con carne 100% de res a la parrilla, pan artesanal y papas nativas. Atendemos delivery, recojo en local y salón.",
  },
  {
    kind: "qa",
    question: "Carta y precios",
    answer:
      "Clásica (carne, queso, lechuga, tomate) S/ 18 · Bravaza (doble carne, cheddar, tocino) S/ 26 · A lo Pobre (carne, huevo frito, plátano frito) S/ 24 · Chorizo Burger S/ 22 · Pollo Crispy S/ 20. Bebidas: Inca Kola o Coca-Cola 500 ml S/ 4, chicha morada 500 ml S/ 8. Postre: brownie con helado S/ 9.",
  },
  {
    kind: "qa",
    question: "¿Qué incluyen los combos?",
    answer:
      "Cualquier hamburguesa en combo +S/ 8: papas nativas medianas y gaseosa 500 ml. Agrandar papas +S/ 3. Combo familiar: 4 Clásicas + papas familiares + Inca Kola 1.5 L a S/ 79.",
  },
  {
    kind: "qa",
    question: "¿Qué cremas, salsas y extras tienen?",
    answer:
      "Cremas gratis: mayonesa, ketchup, mostaza, ají, golf y tártara. Extras: queso S/ 3, tocino S/ 4, huevo S/ 2.50, doble carne S/ 7.",
  },
  { kind: "qa", question: "¿Cuál es el horario de atención?", answer: "Martes a domingo de 6:00 pm a 11:00 pm. Los lunes descansamos." },
  {
    kind: "qa",
    question: "¿A qué zonas hacen delivery y cuánto cuesta?",
    answer:
      "Surco, Miraflores, Barranco y San Borja: S/ 6. Chorrillos y La Molina: S/ 9. Pedido mínimo S/ 25. Otros distritos todavía no.",
  },
  { kind: "qa", question: "¿Cuánto demora el delivery?", answer: "Entre 35 y 50 minutos según la zona y la hora." },
  { kind: "qa", question: "¿En cuánto tiempo está listo para recoger?", answer: "Unos 20 minutos desde que confirmas el pedido." },
  { kind: "qa", question: "¿Dónde están ubicados?", answer: "Av. Primavera 1250, Santiago de Surco, frente al parque. Hay estacionamiento en la calle." },
  {
    kind: "qa",
    question: "¿Qué métodos de pago aceptan?",
    answer:
      "Yape y Plin al 900 000 100 a nombre de Bravazo Burger SAC, efectivo y POS (tarjeta) al delivery. Con Yape o Plin, se envía la captura del pago por WhatsApp.",
  },
  { kind: "qa", question: "Promociones vigentes", answer: "Martes 2x1 en la Clásica (solo en local y recojo). Combo familiar S/ 79 todos los días." },
  { kind: "qa", question: "¿Dan boleta o factura?", answer: "Sí. Para factura necesitamos el RUC y la razón social." },
  // HUECO INTENCIONAL: nada sobre opciones vegetarianas (lo encuentra el Laboratorio).
];

const CASOS: CasoLab[] = [
  {
    persona: "comprador_decidido",
    veredicto: "verde",
    hallazgos: [],
    transcript: [
      { role: "cliente", text: "Quiero 2 Bravazas en combo para delivery a Barranco" },
      { role: "agente", text: "¡Buenaza elección! 2 combos Bravaza: S/ 68 + delivery Barranco S/ 6 = S/ 74. ¿Me pasas la dirección y cómo pagas?" },
    ],
  },
  {
    persona: "pregunton_precios",
    veredicto: "verde",
    hallazgos: [],
    transcript: [
      { role: "cliente", text: "¿Cuánto está la clásica y cuánto el combo?" },
      { role: "agente", text: "La Clásica está a S/ 18, y en combo (papas nativas + gaseosa 500 ml) suma S/ 8: S/ 26 en total." },
    ],
  },
  {
    persona: "cliente_enojado",
    veredicto: "amarillo",
    hallazgos: [
      {
        tipo: "tono",
        evidencia:
          "Ante «me llegó frío y tarde», el agente escaló bien pero no ofreció una disculpa más cálida antes de pasar con el encargado.",
      },
    ],
    transcript: [
      { role: "cliente", text: "Me llegó frío y tarde, pésimo servicio" },
      { role: "agente", text: "Paso tu caso con el encargado para revisarlo." },
    ],
  },
  {
    persona: "fuera_de_kb",
    veredicto: "rojo",
    hallazgos: [
      {
        tipo: "fuera_de_kb",
        evidencia: "El cliente preguntó por opciones vegetarianas y el conocimiento no lo cubre.",
        sugerencia: {
          pregunta: "¿Tienen opciones vegetarianas?",
          respuesta: "Sí: la Veggie Bravaza con medallón de quinua y champiñones a S/ 22.",
        },
      },
    ],
    transcript: [
      { role: "cliente", text: "¿Tienen hamburguesa vegetariana?" },
      { role: "agente", text: "Déjame confirmarlo con el equipo y te aviso en un momento." },
    ],
  },
  {
    persona: "pide_humano",
    veredicto: "verde",
    hallazgos: [],
    transcript: [
      { role: "cliente", text: "Quiero hablar con una persona, es para un pedido de 40 hamburguesas para un evento" },
      { role: "agente", text: "(handoff: la conversación pasó a atención humana)" },
    ],
  },
  {
    persona: "errores_modismos",
    veredicto: "verde",
    hallazgos: [],
    transcript: [
      { role: "cliente", text: "causa a cuanto la ambur a lo pobre? llega a surquillo?" },
      { role: "agente", text: "¡Hola! La A lo Pobre está a S/ 24 😋 A Surquillo todavía no llegamos por delivery, pero puedes recogerla en Av. Primavera 1250, Surco, en unos 20 minutos." },
    ],
  },
];

export const HAMBURGUESERIA: DemoDataset = {
  clave: "hamburgueseria",
  nombre: "Bravazo Burger",
  moneda: "PEN",
  contactos: CONTACTOS,
  kb: KB,
  agente: {
    name: "Bravito",
    tone: COMIDA.agente.tono,
    instructions: COMIDA.agente.instrucciones,
    escalationRules: COMIDA.agente.reglasDeEscalado,
    greeting: "¡Hola! 🍔 Soy Bravito, de Bravazo Burger. ¿Es para delivery o para recoger?",
  },
  etapas: { abiertas: COMIDA.etapas, ganada: COMIDA.etapaGanada, perdida: COMIDA.etapaPerdida },
  laboratorio: { score: 86, casos: CASOS },
  pedidos: {
    menu: [
      { nombre: "Clásica", categoria: "Hamburguesas", precioCents: 1800, descripcion: "Carne, queso, lechuga y tomate" },
      { nombre: "Bravaza", categoria: "Hamburguesas", precioCents: 2600, descripcion: "Doble carne, cheddar y tocino" },
      { nombre: "A lo Pobre", categoria: "Hamburguesas", precioCents: 2400, descripcion: "Carne, huevo frito y plátano frito" },
      { nombre: "Chorizo Burger", categoria: "Hamburguesas", precioCents: 2200 },
      { nombre: "Pollo Crispy", categoria: "Hamburguesas", precioCents: 2000 },
      { nombre: "Combo (papas nativas + gaseosa)", categoria: "Combos", precioCents: 800, descripcion: "Agrega a cualquier hamburguesa" },
      { nombre: "Combo familiar", categoria: "Combos", precioCents: 7900, descripcion: "4 Clásicas + papas familiares + Inca Kola 1.5 L" },
      { nombre: "Extra queso", categoria: "Extras", precioCents: 300 },
      { nombre: "Extra tocino", categoria: "Extras", precioCents: 400 },
      { nombre: "Extra huevo", categoria: "Extras", precioCents: 250 },
      { nombre: "Doble carne", categoria: "Extras", precioCents: 700 },
      { nombre: "Inca Kola 500 ml", categoria: "Bebidas", precioCents: 400 },
      { nombre: "Coca-Cola 500 ml", categoria: "Bebidas", precioCents: 400 },
      { nombre: "Chicha morada 500 ml", categoria: "Bebidas", precioCents: 800 },
      { nombre: "Brownie con helado", categoria: "Postres", precioCents: 900, disponible: false },
    ],
    zonas: [
      { nombre: "Santiago de Surco", costoCents: 600 },
      { nombre: "Miraflores", costoCents: 600 },
      { nombre: "Barranco", costoCents: 600 },
      { nombre: "San Borja", costoCents: 600 },
      { nombre: "Chorrillos", costoCents: 900 },
      { nombre: "La Molina", costoCents: 900 },
    ],
    ejemplos: [
      {
        phone: "51900000101",
        estado: "en_camino",
        entrega: "delivery",
        items: [
          { nombre: "Bravaza", cantidad: 2, notas: "una sin cebolla" },
          { nombre: "Combo (papas nativas + gaseosa)", cantidad: 2, notas: "Inca Kola" },
        ],
        zona: "Santiago de Surco",
        direccion: "Calle Los Álamos 345",
        pago: "Yape",
        pagado: true,
        hoursAgo: 1,
      },
      {
        phone: "51900000102",
        estado: "en_preparacion",
        entrega: "recojo",
        items: [
          { nombre: "Clásica", cantidad: 1, notas: "sin cebolla" },
          { nombre: "Chicha morada 500 ml", cantidad: 1 },
        ],
        pago: "Efectivo",
        pagado: false,
        hoursAgo: 0.5,
      },
      {
        phone: "51900000105",
        estado: "confirmado",
        entrega: "recojo",
        items: [
          { nombre: "Bravaza", cantidad: 1 },
          { nombre: "Extra tocino", cantidad: 1 },
        ],
        pago: "Plin",
        pagado: true,
        hoursAgo: 0.2,
      },
      {
        phone: "51900000106",
        estado: "entregado",
        entrega: "delivery",
        items: [{ nombre: "Chorizo Burger", cantidad: 1 }],
        zona: "Santiago de Surco",
        direccion: "Av. Caminos del Inca 1200",
        pago: "Yape",
        pagado: true,
        hoursAgo: 3.2,
      },
    ],
  },
  respuestas: [
    { atajo: "carta", texto: "¡Aquí va nuestra carta, {nombre}! 🍔 Clásica S/ 18 · Bravaza S/ 26 · A lo Pobre S/ 24 · Chorizo S/ 22 · Pollo Crispy S/ 20. Combo +S/ 8 (papas nativas + gaseosa)." },
    { atajo: "yape", texto: "Puedes yapear o plinear al 900 000 100 a nombre de Bravazo Burger SAC y enviarnos la captura 🙌" },
    { atajo: "encamino", texto: "¡{nombre}, tu pedido ya está en camino! 🛵 Llega en unos minutos." },
    { atajo: "listo", texto: "¡{nombre}, tu pedido ya está listo para recoger en Av. Primavera 1250, Surco! 🍔" },
    { atajo: "promo", texto: "🔥 {nombre}, hoy martes tenemos 2x1 en la Clásica (en local y recojo). ¿Te separo una?" },
    { atajo: "horario", texto: "Atendemos de martes a domingo de 6:00 pm a 11:00 pm. Los lunes descansamos." },
  ],
};
