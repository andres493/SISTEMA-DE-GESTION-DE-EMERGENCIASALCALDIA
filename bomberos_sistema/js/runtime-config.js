window.APP_CONFIG = window.APP_CONFIG || {
    // Define aqui la URL publica del backend cuando el frontend se despliegue
    // en Netlify, Hostinger u otro hosting estatico.
    // Ejemplo: apiBaseUrl: 'https://tu-backend.com/'
    apiBaseUrl: '',
    // Usa estas opciones si quieres login local y solo sincronizar emergencias
    // con el supervisor por internet.
    // Ejemplo: emergencySyncBaseUrl: 'https://tu-backend.com/'
    emergencySyncBaseUrl: '',
    emergencySyncKey: ''
};
