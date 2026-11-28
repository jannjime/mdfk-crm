CREATE TABLE "aviso_preguntas" (
	"organization_id" text PRIMARY KEY NOT NULL,
	"telefono" text,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pregunta_conversacion" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"pregunta_id" text NOT NULL,
	"conversation_id" text NOT NULL,
	"mensaje_cliente" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"enviada_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "pregunta_pendiente" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"pregunta" text NOT NULL,
	"clave" text NOT NULL,
	"estado" text DEFAULT 'pendiente' NOT NULL,
	"respuesta" text,
	"kb_entry_id" text,
	"veces" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"respondida_at" timestamp
);
--> statement-breakpoint
ALTER TABLE "aviso_preguntas" ADD CONSTRAINT "aviso_preguntas_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pregunta_conversacion" ADD CONSTRAINT "pregunta_conversacion_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pregunta_conversacion" ADD CONSTRAINT "pregunta_conversacion_pregunta_id_pregunta_pendiente_id_fk" FOREIGN KEY ("pregunta_id") REFERENCES "public"."pregunta_pendiente"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pregunta_conversacion" ADD CONSTRAINT "pregunta_conversacion_conversation_id_conversation_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pregunta_pendiente" ADD CONSTRAINT "pregunta_pendiente_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pregunta_pendiente" ADD CONSTRAINT "pregunta_pendiente_kb_entry_id_kb_entry_id_fk" FOREIGN KEY ("kb_entry_id") REFERENCES "public"."kb_entry"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "pregunta_conversacion_uq" ON "pregunta_conversacion" USING btree ("pregunta_id","conversation_id");--> statement-breakpoint
CREATE INDEX "pregunta_pendiente_org_idx" ON "pregunta_pendiente" USING btree ("organization_id","estado","updated_at");--> statement-breakpoint
CREATE UNIQUE INDEX "pregunta_pendiente_clave_uq" ON "pregunta_pendiente" USING btree ("organization_id","clave") WHERE estado = 'pendiente';