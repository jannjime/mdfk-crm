CREATE TABLE "menu_item" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"nombre" text NOT NULL,
	"descripcion" text,
	"categoria" text,
	"precio_cents" integer NOT NULL,
	"disponible" boolean DEFAULT true NOT NULL,
	"orden" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pedido" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"numero" integer NOT NULL,
	"contact_id" text,
	"conversation_id" text,
	"cliente_nombre" text,
	"cliente_telefono" text,
	"estado" text DEFAULT 'nuevo' NOT NULL,
	"entrega" text NOT NULL,
	"direccion" text,
	"zona" text,
	"referencia" text,
	"pago" text,
	"pagado" boolean DEFAULT false NOT NULL,
	"notas" text,
	"subtotal_cents" integer NOT NULL,
	"delivery_cents" integer DEFAULT 0 NOT NULL,
	"total_cents" integer NOT NULL,
	"currency" text NOT NULL,
	"origen" text DEFAULT 'agente' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pedido_item" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"pedido_id" text NOT NULL,
	"menu_item_id" text,
	"nombre" text NOT NULL,
	"precio_unit_cents" integer NOT NULL,
	"cantidad" integer NOT NULL,
	"notas" text
);
--> statement-breakpoint
CREATE TABLE "zona_delivery" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"nombre" text NOT NULL,
	"costo_cents" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "menu_item" ADD CONSTRAINT "menu_item_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pedido" ADD CONSTRAINT "pedido_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pedido" ADD CONSTRAINT "pedido_contact_id_contact_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contact"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pedido" ADD CONSTRAINT "pedido_conversation_id_conversation_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversation"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pedido_item" ADD CONSTRAINT "pedido_item_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pedido_item" ADD CONSTRAINT "pedido_item_pedido_id_pedido_id_fk" FOREIGN KEY ("pedido_id") REFERENCES "public"."pedido"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pedido_item" ADD CONSTRAINT "pedido_item_menu_item_id_menu_item_id_fk" FOREIGN KEY ("menu_item_id") REFERENCES "public"."menu_item"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "zona_delivery" ADD CONSTRAINT "zona_delivery_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "menu_item_org_idx" ON "menu_item" USING btree ("organization_id","orden");--> statement-breakpoint
CREATE UNIQUE INDEX "pedido_org_numero_uq" ON "pedido" USING btree ("organization_id","numero");--> statement-breakpoint
CREATE INDEX "pedido_org_estado_idx" ON "pedido" USING btree ("organization_id","estado","created_at");--> statement-breakpoint
CREATE INDEX "pedido_item_pedido_idx" ON "pedido_item" USING btree ("pedido_id");--> statement-breakpoint
CREATE INDEX "zona_delivery_org_idx" ON "zona_delivery" USING btree ("organization_id");