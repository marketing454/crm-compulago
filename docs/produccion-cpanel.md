# Publicación de CRM Compulago

## cPanel

1. Crea `crm.compulago.com`, apunta su DNS al hosting, emite el certificado TLS y activa **Force HTTPS Redirect**. Mantén el directorio público separado del código y de los archivos privados.
2. Registra una aplicación Node.js con Passenger para `crm.compulago.com` en `/`, en modo **Production**. Usa un directorio privado como `/home/USUARIO/crm-compulago` y `app.js` como archivo de arranque. Elige Node.js 24 o 26. Guarda la ruta absoluta de la carpeta `bin` que contiene el `node` y el `npm` que usa la aplicación. El primer despliegue instala el archivo de arranque. Si el asistente de cPanel genera un `app.js` de ejemplo, reemplázalo por una copia de `deploy/cpanel-app.cjs` antes del despliegue.
3. Crea una base MariaDB exclusiva para el CRM y un usuario de aplicación con permisos de lectura y escritura de sus datos. Importa una copia autorizada del esquema de negocio con un usuario de migraciones. Deja fuera los datos y usuarios de demostración de `test/fixtures/`. Si importas datos del portal anterior, comprueba los administradores habilitados y revoca las credenciales de prueba.
4. Haz un respaldo privado de la base y verifica la restauración en una base separada. Aplica en una copia de preproducción `ticket-files.sql`, `cuentas-crm.sql`, `oportunidades.sql`, `password-resets.sql`, `portal-sessions.sql`, `perfiles-crm.sql`, `autoria-comercial-crm.sql`, `visibilidad-perfiles-crm.sql`, `metas-comerciales-crm.sql`, `cierre-opcional-oportunidades.sql` y `asignaciones-erp-crm.sql`, en ese orden. Comprueba si hay NIT históricos duplicados antes del índice de cuentas. Repite la migración verificada en producción con el usuario de migraciones, con un respaldo reciente. El despliegue de código conserva las tablas y los datos.
5. Si migras adjuntos, copia los archivos privados a `shared/uploads/` dentro de la aplicación y conserva la subcarpeta `seguimiento/`.

[Registrar una aplicación Node.js en cPanel](https://docs.cpanel.net/knowledge-base/web-services/how-to-install-a-node.js-application/) · [Respaldar MariaDB](https://mariadb.com/docs/server/clients-and-utilities/backup-restore-and-import-clients/mariadb-dump)

### Variables de la aplicación

| Variable | Valor |
| --- | --- |
| `CRM_PORTAL_URL` | `https://crm.compulago.com` |
| `CRM_SESSION_SECRET` | Secreto aleatorio de 32 bytes o más. Conserva el mismo valor entre despliegues para mantener las sesiones. |
| `CRM_DB_HOST`, `CRM_DB_PORT` | Servidor y puerto MariaDB que proporciona el hosting. |
| `CRM_DB_NAME`, `CRM_DB_USER`, `CRM_DB_PASSWORD` | Credenciales del usuario de aplicación. En cPanel, el nombre de la base y el usuario suelen incluir el prefijo de la cuenta. |
| `CRM_DB_TLS_CA` | Obligatoria si MariaDB está en otro servidor. Ruta privada al certificado CA con el que se verifica el servidor. |
| `CRM_SMTP_HOST`, `CRM_SMTP_PORT`, `CRM_SMTP_USER`, `CRM_SMTP_PASSWORD`, `CRM_MAIL_FROM` | Correo autenticado. Se usa TLS en 465 o STARTTLS en el puerto configurado, 587 por defecto. |

Si configuras un proxy distinto de Passenger, limita `CRM_TRUSTED_PROXIES` a las direcciones IP o redes de los proxies autorizados. La aplicación bloquea las solicitudes fuera del origen HTTPS configurado. Mantén los valores sensibles en cPanel. Para generar el secreto de sesión en una terminal privada puedes usar `node -p "require('node:crypto').randomBytes(48).toString('hex')"`.

Las variables `CRM_` tienen prioridad sobre las variables `PLP_` de instalaciones anteriores.

## GitHub Actions

En el repositorio abre **Settings → Secrets and variables → Actions**. El flujo solo publica desde la rama principal y funciona con los secretos de repositorio disponibles para repositorios privados en GitHub Free.

| Dónde | Nombre | Valor |
| --- | --- | --- |
| Variables del repositorio | `CPANEL_HOST`, `CPANEL_PORT`, `CPANEL_USER` | Servidor de SSH, puerto y usuario de cPanel. El puerto predeterminado es 22. |
| Variables del repositorio | `CPANEL_APP_ROOT`, `CPANEL_NODE_BIN` | Rutas absolutas de la aplicación privada y del `bin` de Node.js. |
| Secretos del repositorio | `CPANEL_SSH_KEY` | Llave privada de despliegue dedicada. Autoriza su llave pública en SSH Access de cPanel. |
| Secretos del repositorio | `CPANEL_KNOWN_HOSTS` | Línea `known_hosts` del servidor SSH, cotejada con la huella que confirma el proveedor. Para un puerto alterno usa el formato `[host]:puerto`. |
| Variable del repositorio | `CPANEL_AUTO_DEPLOY` | Déjala sin definir para la primera publicación. Ajusta a `true` cuando el primer despliegue y sus pruebas hayan pasado. |

Ejecuta **Validar y publicar CRM → Run workflow** en `main`. Actions instala las dependencias del lockfile, ejecuta las pruebas y el análisis de dependencias, compila y transfiere la versión por SSH. cPanel instala las dependencias de ejecución, cambia la versión activa y reinicia Passenger. El flujo verifica la versión, la conexión a MariaDB, el formulario de ingreso y HTTPS. Si falla alguna condición, restaura el enlace de la versión previa cuando existe. Las migraciones y las copias de respaldo se administran desde la base, fuera del proceso de publicación. [Secretos de repositorio de GitHub Actions](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets)

## Verificación del primer despliegue

- Abre `https://crm.compulago.com/health/ready` y verifica que el identificador coincida con el commit publicado.
- Entra con un administrador real y con un usuario limitado. Verifica el alcance de las cuentas, oportunidades e informes y el acceso al módulo PLP.
- Prueba crear una cuenta y crear, editar y mover una oportunidad en el entorno de preproducción con datos de prueba.
- Solicita un restablecimiento para una cuenta de verificación y comprueba la entrega y el uso único del enlace mediante SMTP.
