import fs from "node:fs";
import os from "node:os";

/**
 * 107 — Un solo puente por sesión de WhatsApp.
 *
 * Al actualizar, Easypanel puede arrancar el contenedor nuevo ANTES de apagar
 * el viejo. Los dos abrían la misma sesión (mismo volumen /data): WhatsApp los
 * pateaba entre sí (code 440), y dos procesos usando las mismas claves de
 * cifrado las desordenaban («Key used already», «Failed to decrypt»): los
 * mensajes se perdían.
 *
 * El candado es un archivo en el volumen con el host dueño y un latido. El
 * puente nuevo espera a que el viejo lo suelte (al apagarse) o a que su latido
 * se enfríe; recién ahí abre WhatsApp.
 */

export type Candado = { host: string; t: number };

export const LATIDO_MS = 5_000;
/** Sin latido por este tiempo, el dueño ya no está (se cayó sin soltarlo). */
export const VENCE_MS = 20_000;
/** Tope de espera: pasado esto se toma igual (mejor eso que no conectar nunca). */
export const ESPERA_MAXIMA_MS = 90_000;

export function yo(): string {
  return os.hostname();
}

export function leerCandado(ruta: string): Candado | null {
  try {
    const c = JSON.parse(fs.readFileSync(ruta, "utf8")) as Partial<Candado>;
    return typeof c.host === "string" && typeof c.t === "number" ? { host: c.host, t: c.t } : null;
  } catch {
    return null;
  }
}

/** Pura: ¿lo tiene otro, y vivo? */
export function ocupadoPorOtro(c: Candado | null, host: string, ahora = Date.now()): boolean {
  return Boolean(c && c.host !== host && ahora - c.t < VENCE_MS);
}

export function escribirCandado(ruta: string, host = yo()): void {
  try {
    fs.writeFileSync(ruta, JSON.stringify({ host, t: Date.now() }));
  } catch {
    // Sin disco no hay candado: el puente sigue (como antes).
  }
}

export function soltarCandado(ruta: string, host = yo()): void {
  if (leerCandado(ruta)?.host !== host) return;
  try {
    fs.rmSync(ruta, { force: true });
  } catch {
    // ignorar
  }
}

/** Espera a que nadie más tenga la sesión y la toma. true si esperó a otro. */
export async function tomarCandado(
  ruta: string,
  avisar: (msg: string) => void,
  dormir = (ms: number) => new Promise((r) => setTimeout(r, ms))
): Promise<boolean> {
  const host = yo();
  const inicio = Date.now();
  let espero = false;
  while (ocupadoPorOtro(leerCandado(ruta), host)) {
    if (!espero) avisar("[wa] otro puente tiene la sesión (una actualización): espero a que se apague");
    espero = true;
    if (Date.now() - inicio > ESPERA_MAXIMA_MS) {
      avisar("[wa] el otro puente no soltó la sesión a tiempo: la tomo igual");
      break;
    }
    await dormir(1_000);
  }
  escribirCandado(ruta, host);
  return espero;
}
