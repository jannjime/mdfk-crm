# Un CRM VENTA nuevo para un cliente

Cada negocio recibe **su propio CRM**, vacío, llamado «CRM VENTA» hasta que
lo personalice (tipo de negocio, marca, colores, agente). Todos viven en el
VPS de Hostinger (Easypanel), un **proyecto por negocio**, y todos usan la
misma imagen que GitHub publica en cada cambio de `main`. El VPS no compila nada.

- Repositorio: `jannjime/mdfk-crm` (rama `main`)
- Imágenes: `ghcr.io/jannjime/mdfk-crm:latest` y `ghcr.io/jannjime/mdfk-puente:latest`
  (usuario `jannjime` + token de GitHub con `read:packages`)

## Quién es quién

| Rol | Quién | Qué puede |
|---|---|---|
| **Propietario** | Jannick (IA Perú MDFK), en todos los CRM | Todo. Es el **único** que elimina cuentas y cambia roles. |
| **Administrador** | El dueño del negocio | Configura su CRM y **crea** cuentas de Miembro. No elimina a nadie. |
| **Miembro** | Su equipo | Atiende la Bandeja. |

## 1. Crear el proyecto en Easypanel

1. **+ Proyecto** con el nombre del negocio en minúsculas (ej. `donpepe`).
2. **+ Servicio → Postgres**, nombre `postgres`.
3. **+ Servicio → App**, nombre `crm`:
   - Fuente: **Imagen de Docker** `ghcr.io/jannjime/mdfk-crm:latest`.
   - Entorno: el mismo esquema que el crm de la clínica, cambiando
     `APP_BASE_URL` (su dominio) y `DATABASE_URL` (su Postgres), con
     `BRAND_NAME=CRM VENTA` y **secretos nuevos** (`BETTER_AUTH_SECRET`,
     `ENCRYPTION_KEY`, `BOT_API_KEY`, `META_WEBHOOK_VERIFY_TOKEN`). Claude los
     prepara al pedir «un CRM nuevo».
   - `WA_QR_BRIDGE_URL=http://<proyecto>_puente:3001` y
     `BRAIN_DISPATCH_URL=http://<proyecto>_puente:3001/cerebro/despacho`.
   - Montajes: volumen en `/data`. Dominio → puerto `3000`.
4. **+ Servicio → App**, nombre `puente`:
   - Fuente: **Imagen de Docker** `ghcr.io/jannjime/mdfk-puente:latest`.
   - Entorno: `CRM_URL=http://<proyecto>_crm:3000`, la misma `BOT_API_KEY`,
     `PORT=3001`, `DATA_DIR=/data`.
   - Montajes: volumen en `/data`. Sin dominio.
5. **Implementar** postgres, crm y puente.

## 2. Entregarlo

1. Abre el dominio (dice **CRM VENTA**) y **crea la cuenta inicial con tu
   correo**: tú quedas como Propietario.
2. **Configuración → Equipo → Crear cuenta**, rol **Administrador**, para el
   dueño del negocio. Pásale su correo y la contraseña temporal.
3. Él entra, sigue la guía de inicio, lo personaliza a su manera y crea las
   cuentas de su equipo.

## 3. Que se actualice solo

Copia la **URL de activación de implementación** del `crm` y del `puente`
(pestaña Implementaciones) y agrégalas, una por línea, al secreto de GitHub
`EASYPANEL_DEPLOY_URLS` (Settings → Secrets → Actions).

## Antes de sumar un negocio

Cada CRM usa ~300–500 MB de RAM (crm + postgres + puente). Revisa la memoria
libre del VPS en Hostinger y sube de plan si queda poca.
