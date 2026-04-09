# Inicio Rapido

1. Configura `.env`
2. Importa `backend/database.sql` en MySQL
3. Ejecuta:

```bash
npm install
npm start
```

4. Publica el backend Node.js en Hostinger, Render, Railway o VPS
5. Verifica que el backend responda por URL publica
6. Publica el frontend en Netlify o Hostinger
7. Pon la URL del backend en `js/runtime-config.js`

Importante:

- Netlify solo sirve el frontend estatico
- si no configuras `js/runtime-config.js`, las rutas de acceso pueden dar `404`
- el frontend ya puede trabajar en modo local mientras terminas de publicar el backend

Usuario inicial:

- `secretario.gobierno`
- `Bomberos123!`
