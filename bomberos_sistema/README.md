# Sistema de Emergencias Bomberos

Proyecto preparado para:

- frontend estatico
- backend Node.js en `server.js`
- base de datos MySQL

## Archivos clave

- `index.html`
- `css/`
- `js/`
- `assets/`
- `server.js`
- `package.json`
- `.env`
- `backend/database.sql`

## Despliegue recomendado

- frontend en Netlify
- backend Node en Hostinger, Render, Railway o VPS
- MySQL en proveedor externo o servicio compatible

## Configuracion

1. Configura `.env` con `DB_HOST`, `DB_USER`, `DB_PASS`, `DB_NAME`, `JWT_SECRET`.
2. Publica el backend Node.js y confirma que responda en `/api/health` o `/backend/login.php`.
3. En `js/runtime-config.js` define la URL publica del backend:

```js
window.APP_CONFIG = window.APP_CONFIG || {
    apiBaseUrl: 'https://tu-backend.com/'
};
```

Si `apiBaseUrl` queda vacio y subes solo el frontend a Netlify, el hosting estatico no puede atender `login`, `register` ni las rutas `backend/*.php`. En ese caso la aplicacion entra en modo local para acceso basico, pero para produccion debes publicar tambien el backend.

## Modo Hibrido

Si quieres mantener `login` y `registro` locales pero enviar emergencias al supervisor por internet:

1. En el backend configura `SYNC_ACCESS_KEY`.
2. En `js/runtime-config.js` define:

```js
window.APP_CONFIG = window.APP_CONFIG || {
    apiBaseUrl: '',
    emergencySyncBaseUrl: 'https://tu-backend.com/',
    emergencySyncKey: 'tu_clave_privada'
};
```

3. El frontend enviara emergencias a:
- `POST /api/public/emergencias`
- `GET /api/public/supervision/emergencias`

Con esto, los usuarios operativos pueden iniciar sesion localmente en Netlify y las emergencias quedan sincronizadas para `Secretaria de Gobierno`.

## Inicio local

```bash
npm install
npm start
```

## Usuario base

- `secretario.gobierno`
- `Bomberos123!`
