import { PreguntasClient } from "@/components/agent/preguntas-client";

export const dynamic = "force-dynamic";

/** 085 — Lo que la IA no supo responder, para contestarlo una vez. */
export default function PreguntasPage() {
  return (
    <div className="h-full overflow-y-auto p-4 sm:p-8">
      <div className="mx-auto mb-6 max-w-3xl">
        <h1 className="text-2xl font-bold tracking-tight">Preguntas sin respuesta</h1>
        <p className="mt-1 text-sm text-text-2">
          Lo que tus clientes preguntaron y la IA no sabía. Respóndelo una vez: queda como pregunta frecuente, la IA lo
          usa desde ese momento y le llega a quien estaba esperando.
        </p>
      </div>
      <PreguntasClient />
    </div>
  );
}
