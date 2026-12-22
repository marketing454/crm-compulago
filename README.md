# PLP Compulago 2.0

Migración del portal Compulago VIP a Node.js y TypeScript. La versión local incluye ingreso, cierre de sesión, una primera vista de los paneles de cliente, administración y soporte, consulta de tickets y consulta de beneficios de cliente. El cálculo VIP se migró desde `models/LevelConfig.php` del PLP original.

Los tickets admiten hasta cinco archivos de 5 MB por envío. `ticket-files.sql` crea la tabla de archivos nuevos. Para consultar evidencias de PHP usa una copia privada de `uploads/` y `uploads/seguimiento/` en la raíz del proyecto. Las descargas requieren permiso sobre el ticket.

Los avisos se guardan en el portal. El correo opcional usa `PLP_SMTP_HOST`, `PLP_SMTP_PORT`, `PLP_SMTP_USER`, `PLP_SMTP_PASSWORD`, `PLP_MAIL_FROM` y `PLP_PORTAL_URL`. En la demostración local el correo está desactivado.

## Desarrollo local

Usa Node.js 24 o 26 LTS. Desde esta carpeta ejecuta `npm ci`, `npm test` y `npm start`. El servidor escucha en `127.0.0.1:3000` por defecto y admite las variables `HOST` y `PORT`.

Abre `http://localhost:3000/` para ingresar. El portal lee una copia de MySQL o MariaDB configurada mediante variables de entorno o un archivo `.env.local`. Para una base de demostración vacía, carga `test/fixtures/portal.sql`, `test/fixtures/modules.sql`, `test/fixtures/operations.sql`, `test/fixtures/tickets.sql`, `ticket-files.sql`, `cuentas-crm.sql`, `oportunidades.sql` y `password-resets.sql` en ese orden. Los usuarios se configuran aparte con contraseñas bcrypt, usando los identificadores 1 y 4 para clientes, 2 para administración y 3 para soporte. Asigna al cliente 1 el agente 3.

En una base local existente, vuelve a aplicar `cuentas-crm.sql` para habilitar el alta por ID / NIT. El índice de documentos requiere resolver los duplicados históricos antes de instalarlo. La consulta trae datos de cuentas, oportunidades o prospectos del CRM. El ID interno se asigna al guardar y el acceso al portal es opcional.

Vuelve a aplicar `oportunidades.sql` en una base existente para habilitar los campos de orden de compra y facturación del CRM. La probabilidad se calcula con los días calendario transcurridos desde la creación, en hora de Colombia.

El módulo PLP inicia en hibernación. Para reactivarlo, define `PLP_HIBERNATION=false` en el entorno del servidor y reinicia el proceso.

```dotenv
PLP_DB_HOST=127.0.0.1
PLP_DB_PORT=3306
PLP_DB_NAME=plp_pruebas
PLP_DB_USER=plp_pruebas
PLP_DB_PASSWORD=
```

El perfil permite editar el nombre. Los clientes con asesor pueden crear tickets y enviar seguimientos. Los agentes asignados y los administradores pueden responder y actualizar el estado. Las operaciones de solicitudes, beneficios, noticias, clientes, agentes y departamentos requieren permisos de escritura en sus respectivas tablas y en la auditoría. El contacto comercial guarda prospectos en la base local. El proceso escucha en la interfaz local y mantiene las sesiones en memoria durante esta etapa. Quedan por migrar las acciones de los módulos, las pantallas del portal original que aún faltan y la validación contra una copia de sus datos.

`GET /health` comprueba que el proceso responde. `POST /fidelizacion/progreso` calcula el avance para las ventas acumuladas de un semestre, en pesos colombianos. Usa datos de entrada y no requiere una conexión a MySQL.

```powershell
Invoke-RestMethod http://127.0.0.1:3000/fidelizacion/progreso `
  -Method Post -ContentType 'application/json' `
  -Body '{"ventas":150000000,"nivel":"ORO"}'
```

Este ejemplo devuelve 50 % de avance hacia Diamante y un faltante de 30 millones. El nivel vigente proviene del dato de entrada, igual que en el PHP. Alcanzar la meta completa el progreso del semestre.

## Producción

Consulta la [guía de despliegue en cPanel](docs/produccion-cpanel.md) para publicar `crm.compulago.com` desde GitHub Actions.
