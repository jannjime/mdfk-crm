import { describe, expect, it } from "vitest";
import {
  claveDePregunta,
  esElMismoTelefono,
  normalizarTelefono,
  textoDelAviso,
} from "@/lib/preguntas";

describe("085 — preguntas sin respuesta", () => {
  it("agrupa la misma pregunta escrita distinto", () => {
    expect(claveDePregunta("¿Atienden los DOMINGOS?")).toBe(claveDePregunta("atienden los domingos"));
    expect(claveDePregunta("¿Aceptan  Pacífico   Seguros?")).toBe("aceptan pacifico seguros");
    expect(claveDePregunta("¿¿??")).toBe("");
  });

  it("normaliza el WhatsApp del dueño", () => {
    expect(normalizarTelefono("987 654 321")).toBe("51987654321");
    expect(normalizarTelefono("+51 987-654-321")).toBe("51987654321");
    expect(normalizarTelefono("+1 (305) 555-0100")).toBe("13055550100");
    expect(normalizarTelefono("12345")).toBeNull();
    expect(normalizarTelefono("")).toBeNull();
  });

  it("reconoce al dueño con o sin código de país", () => {
    expect(esElMismoTelefono("51987654321", "987654321")).toBe(true);
    expect(esElMismoTelefono("qr:51987654321", "+51 987 654 321")).toBe(true);
    expect(esElMismoTelefono("51987654322", "51987654321")).toBe(false);
    expect(esElMismoTelefono(null, "51987654321")).toBe(false);
  });

  it("el aviso trae la pregunta, el cliente y el enlace", () => {
    const t = textoDelAviso({
      negocio: "Oxygenate",
      pregunta: "¿Atienden los domingos?",
      mensajeCliente: "hola, el domingo abren?",
      contacto: "Ana · +51987654321",
      url: "https://crm.example/preguntas",
    });
    expect(t).toContain("Oxygenate");
    expect(t).toContain("«¿Atienden los domingos?»");
    expect(t).toContain("hola, el domingo abren?");
    expect(t).toContain("https://crm.example/preguntas");
    // Si el mensaje del cliente es la misma pregunta, no se repite.
    const igual = textoDelAviso({ negocio: "X", pregunta: "¿Abren?", mensajeCliente: "abren", contacto: null, url: "u" });
    expect(igual.match(/abren/gi)?.length).toBe(1);
  });
});
