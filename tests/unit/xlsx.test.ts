import { inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { columna, crc32, crearXlsx, escaparXml } from "@/lib/xlsx";
import { fechaLocal, valorDeFicha } from "@/server/contacts-export";

/** Lee un zip (stored o deflate) sin librerías: nombre → contenido. */
function leerZip(buf: Uint8Array): Map<string, string> {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let fin = buf.length - 22;
  while (v.getUint32(fin, true) !== 0x06054b50) fin--;
  const n = v.getUint16(fin + 10, true);
  let p = v.getUint32(fin + 16, true);
  const out = new Map<string, string>();
  const dec = new TextDecoder();
  for (let i = 0; i < n; i++) {
    const metodo = v.getUint16(p + 10, true);
    const crc = v.getUint32(p + 16, true);
    const tam = v.getUint32(p + 20, true);
    const ln = v.getUint16(p + 28, true);
    const lx = v.getUint16(p + 30, true);
    const lc = v.getUint16(p + 32, true);
    const off = v.getUint32(p + 42, true);
    const nombre = dec.decode(buf.slice(p + 46, p + 46 + ln));
    const lnl = v.getUint16(off + 26, true);
    const lxl = v.getUint16(off + 28, true);
    const datos = buf.slice(off + 30 + lnl + lxl, off + 30 + lnl + lxl + tam);
    const raw = metodo === 0 ? datos : new Uint8Array(inflateRawSync(datos));
    expect(crc32(raw)).toBe(crc);
    out.set(nombre, dec.decode(raw));
    p += 46 + ln + lx + lc;
  }
  return out;
}

describe("088 · xlsx sin dependencias", () => {
  it("CRC-32 estándar", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });

  it("letras de columna", () => {
    expect([0, 25, 26, 27, 51, 52, 701, 702].map(columna)).toEqual([
      "A", "Z", "AA", "AB", "AZ", "BA", "ZZ", "AAA",
    ]);
  });

  it("escapa XML y quita caracteres de control", () => {
    expect(escaparXml(`a<b>&"c"\u0001\u0007`)).toBe("a&lt;b&gt;&amp;&quot;c&quot;");
  });

  it("arma un libro válido con encabezado en negrita, fila fija y filtro", () => {
    const x = crearXlsx({
      hoja: "Clientes",
      encabezados: ["Nombre", "Monto"],
      filas: [
        ["María Fernández", 1500.5],
        ["=HYPERLINK(\"http://malo\")", null],
      ],
    });
    const z = leerZip(x);
    expect([...z.keys()]).toEqual([
      "[Content_Types].xml",
      "_rels/.rels",
      "xl/workbook.xml",
      "xl/_rels/workbook.xml.rels",
      "xl/styles.xml",
      "xl/worksheets/sheet1.xml",
    ]);
    const hoja = z.get("xl/worksheets/sheet1.xml")!;
    expect(hoja).toContain('<c r="A1" s="1" t="inlineStr"><is><t xml:space="preserve">Nombre</t></is></c>');
    expect(hoja).toContain('<c r="B2"><v>1500.5</v></c>');
    expect(hoja).toContain("María Fernández");
    expect(hoja).toContain('state="frozen"');
    expect(hoja).toContain('<autoFilter ref="A1:B3"/>');
    // La «fórmula» viaja como TEXTO: Excel no la ejecuta.
    expect(hoja).toContain('<c r="A3" t="inlineStr"><is><t xml:space="preserve">=HYPERLINK(&quot;http://malo&quot;)</t></is></c>');
    expect(hoja).not.toContain("<f>");
    expect(z.get("xl/workbook.xml")).toContain('name="Clientes"');
  });

  it("una base vacía también da un archivo válido (solo encabezados)", () => {
    const z = leerZip(crearXlsx({ hoja: "Clientes", encabezados: ["Nombre"], filas: [] }));
    expect(z.get("xl/worksheets/sheet1.xml")).toContain('<autoFilter ref="A1:A1"/>');
  });

  it("fechas en la zona del negocio", () => {
    const d = new Date("2026-12-01T03:30:00Z");
    expect(fechaLocal(d, "America/Lima")).toBe("2026-11-30 22:30");
    expect(fechaLocal(null)).toBeNull();
  });

  it("valores de la ficha como texto legible", () => {
    expect(valorDeFicha(["Miraflores", "Surco"])).toBe("Miraflores, Surco");
    expect(valorDeFicha(true)).toBe("Sí");
    expect(valorDeFicha(3)).toBe(3);
    expect(valorDeFicha({ a: 1 })).toBe('{"a":1}');
    expect(valorDeFicha(undefined)).toBeNull();
  });
});
