const STORAGE_KEYS = {
    users: 'bomberos_users',
    session: 'bomberos_session',
    audit: 'bomberos_auditoria',
    chats: 'bomberos_chats',
    emergencies: 'bomberos_emergencias'
};

const DEFAULT_ADMIN = {
    username: 'secretario.gobierno',
    password: 'Bomberos123!',
    nombre: 'Secretario de Gobierno',
    rango: 'Supervisor General',
    cuerpo: 'SECRETARIA_GOBIERNO',
    role: 'admin',
    activo: true
};

const DEFAULT_SYSTEM_USERS = [
    DEFAULT_ADMIN,
    {
        username: 'benemerito@bomberos.com',
        password: 'Bomberos123!',
        nombre: 'Comandante Benemerito',
        rango: 'Comandante',
        cuerpo: 'BENEMERITO',
        role: 'user',
        activo: true
    },
    {
        username: 'fundadores@bomberos.com',
        password: 'Bomberos123!',
        nombre: 'Comandante Fundadores',
        rango: 'Comandante',
        cuerpo: 'FUNDADORES',
        role: 'user',
        activo: true
    },
    {
        username: 'tapao@bomberos.com',
        password: 'Bomberos123!',
        nombre: 'Comandante Pueblo Tapao',
        rango: 'Comandante',
        cuerpo: 'PUEBLO_TAPAO',
        role: 'user',
        activo: true
    },
    {
        username: 'defensa_civil_colombiana@bomberos.com',
        password: 'Bomberos123!',
        nombre: 'Comandante Defensa Civil Colombiana',
        rango: 'Comandante',
        cuerpo: 'DEFENSA_CIVIL_COLOMBIANA',
        role: 'user',
        activo: true
    },
    {
        username: 'cruz_roja_montenegro@bomberos.com',
        password: 'Bomberos123!',
        nombre: 'Comandante Cruz Roja Montenegro',
        rango: 'Comandante',
        cuerpo: 'CRUZ_ROJA_MONTENEGRO',
        role: 'user',
        activo: true
    }
];

const SECTION_BY_LINK = {
    'control-center': 'control-center-section',
    'view-records': 'records-section',
    'mensajeria-link': 'mensajeria-section',
    'legal-info': 'legal-section'
};

const MUNICIPALITIES_DATA_URL = 'https://raw.githubusercontent.com/marcovega/colombia-json/master/colombia.min.json';
const APP_RUNTIME_CONFIG = window.APP_CONFIG || {};
const APP_BASE_URL = new URL('./', window.location.href);
const API_BASE_URL = APP_RUNTIME_CONFIG.apiBaseUrl
    ? new URL(String(APP_RUNTIME_CONFIG.apiBaseUrl).replace(/\/+$/, '') + '/', window.location.href)
    : APP_BASE_URL;
const HAS_REMOTE_API = Boolean(APP_RUNTIME_CONFIG.apiBaseUrl);
const EMERGENCY_SYNC_BASE_URL = APP_RUNTIME_CONFIG.emergencySyncBaseUrl
    ? new URL(String(APP_RUNTIME_CONFIG.emergencySyncBaseUrl).replace(/\/+$/, '') + '/', window.location.href)
    : API_BASE_URL;
const HAS_REMOTE_EMERGENCY_SYNC = Boolean(APP_RUNTIME_CONFIG.emergencySyncBaseUrl || APP_RUNTIME_CONFIG.apiBaseUrl);
const EMERGENCY_SYNC_KEY = String(APP_RUNTIME_CONFIG.emergencySyncKey || '').trim();
const buildAppUrl = path => new URL(path.replace(/^\/+/, ''), API_BASE_URL).toString();
const buildEmergencySyncUrl = path => new URL(path.replace(/^\/+/, ''), EMERGENCY_SYNC_BASE_URL).toString();
const API_ENDPOINTS = {
    login: buildAppUrl('backend/login.php'),
    register: buildAppUrl('backend/register.php'),
    recoverPassword: buildAppUrl('backend/recover_password.php'),
    emergencies: buildAppUrl('backend/emergencias.php'),
    admin: buildAppUrl('backend/admin.php'),
    remoteEmergencySync: buildEmergencySyncUrl('api/public/emergencias'),
    remoteEmergencySupervisor: buildEmergencySyncUrl('api/public/supervision/emergencias')
};

const state = {
    currentUser: null,
    locationMap: null,
    locationMarker: null,
    controlMap: null,
    controlMarkersLayer: null,
    activeChatRoom: 'COORDINACION_GOBIERNO',
    emergencySearch: '',
    municipalityCatalog: new Map(),
    municipalityLookup: new Map()
};

const OPERATIONAL_BODIES = ['BENEMERITO', 'FUNDADORES', 'PUEBLO_TAPAO', 'DEFENSA_CIVIL_COLOMBIANA', 'CRUZ_ROJA_MONTENEGRO'];
const ADMIN_COORDINATION_ROOM = 'COORDINACION_GOBIERNO';
const CHAT_ROOMS = [...OPERATIONAL_BODIES, ADMIN_COORDINATION_ROOM];

const BODY_LABELS = {
    BENEMERITO: 'Benemerito',
    FUNDADORES: 'Fundadores',
    PUEBLO_TAPAO: 'Pueblo Tapao',
    DEFENSA_CIVIL_COLOMBIANA: 'Defensa Civil Colombiana',
    CRUZ_ROJA_MONTENEGRO: 'Cruz Roja Montenegro',
    SECRETARIA_GOBIERNO: 'Secretaria de Gobierno',
    COORDINACION_GOBIERNO: 'Coordinacion con Gobierno'
};

document.addEventListener('DOMContentLoaded', () => {
    initializeApp().catch(error => {
        console.error('Error al inicializar la aplicacion:', error);
        showMessage('error', 'No fue posible iniciar el modulo de acceso.');
    });
});

async function initializeApp() {
    if (!validateCoreDom()) {
        return;
    }

    await ensureDefaultUsers();
    await initializeMunicipalitySelectors();
    bindAuthEvents();
    bindNavigationEvents();
    bindUtilityButtons();
    bindDisplayEvents();
    bindWorkspaceFeatures();
    bindLocationEvents();
    bindEmergencyEvents();
    bindAdminEvents();
    exposeAppApi();
    restoreSession();
}

function getElement(id) {
    return document.getElementById(id);
}

function isGovernmentSupervisor(user = state.currentUser) {
    return Boolean(user?.cuerpo === 'SECRETARIA_GOBIERNO');
}

function normalizeApiUser(apiUser) {
    if (!apiUser) {
        return null;
    }

    return {
        id: apiUser.id,
        username: apiUser.usuario || apiUser.username,
        nombre: apiUser.nombre_completo || apiUser.nombre,
        rango: apiUser.rango,
        cuerpo: apiUser.cuerpo,
        role: apiUser.rol || apiUser.role || 'user',
        activo: apiUser.activo ?? true,
        createdAt: apiUser.fecha_registro || apiUser.createdAt || new Date().toISOString()
    };
}

function getStoredSession() {
    try {
        const rawSession = localStorage.getItem(STORAGE_KEYS.session);
        return rawSession ? JSON.parse(rawSession) : null;
    } catch (error) {
        console.warn('No fue posible leer la sesion almacenada:', error);
        return null;
    }
}

function getSessionToken() {
    return getStoredSession()?.token || '';
}

async function apiRequest(endpoint, { method = 'GET', body, auth = true } = {}) {
    const headers = {};

    if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
    }

    if (auth) {
        const token = getSessionToken();
        if (!token) {
            throw new Error('No existe una sesion web activa.');
        }
        headers.Authorization = `Bearer ${token}`;
    }

    let response;

    try {
        response = await fetch(endpoint, {
            method,
            headers,
            body: body !== undefined ? JSON.stringify(body) : undefined
        });
    } catch (error) {
        throw new Error(buildApiConnectionMessage(error));
    }

    const rawResponse = await response.text();
    const contentType = response.headers.get('content-type') || '';
    const trimmedResponse = rawResponse.trim();
    let payload = {};

    if (trimmedResponse) {
        try {
            payload = JSON.parse(trimmedResponse);
        } catch (error) {
            if (contentType.includes('text/html') || trimmedResponse.startsWith('<!DOCTYPE') || trimmedResponse.startsWith('<html')) {
                throw new Error(buildStaticHostingApiMessage(response.status));
            }
            throw new Error(`El servidor devolvio una respuesta invalida. Error HTTP ${response.status}`);
        }
    }

    if (!response.ok || payload.success === false) {
        throw new Error(payload.message || `Error HTTP ${response.status}`);
    }

    return payload;
}

function buildApiConnectionMessage(error) {
    const errorMessage = error instanceof Error ? error.message : String(error || '');
    const baseMessage = 'No fue posible conectar con el servidor.';

    if (!HAS_REMOTE_API) {
        return `${baseMessage} Configura js/runtime-config.js con la URL del backend antes de publicar el frontend.`;
    }

    return errorMessage ? `${baseMessage} ${errorMessage}` : baseMessage;
}

function buildStaticHostingApiMessage(statusCode) {
    const statusLabel = Number.isFinite(statusCode) && statusCode > 0 ? ` Error HTTP ${statusCode}.` : '';
    const deploymentHint = HAS_REMOTE_API
        ? ' Verifica que la URL del backend este activa y permita CORS.'
        : ' Configura js/runtime-config.js con la URL publica del backend.';
    return `El frontend se publico sin un backend API disponible.${statusLabel}${deploymentHint}`;
}

async function publicSyncRequest(endpoint, { method = 'GET', body } = {}) {
    if (!HAS_REMOTE_EMERGENCY_SYNC) {
        throw new Error('La sincronizacion remota de emergencias no esta configurada.');
    }

    if (!EMERGENCY_SYNC_KEY) {
        throw new Error('Falta configurar emergencySyncKey para sincronizar emergencias.');
    }

    const headers = {
        'X-Sync-Key': EMERGENCY_SYNC_KEY
    };

    if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
    }

    let response;

    try {
        response = await fetch(endpoint, {
            method,
            headers,
            body: body !== undefined ? JSON.stringify(body) : undefined
        });
    } catch (error) {
        throw new Error('No fue posible conectar con el servicio remoto de emergencias.');
    }

    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload.success === false) {
        throw new Error(payload.message || `Error HTTP ${response.status}`);
    }

    return payload;
}

function buildRemoteEmergencyPayload(emergency, user = state.currentUser) {
    return {
        ...emergency,
        usuario: user?.username || emergency.usuario || '',
        cuerpo: user?.cuerpo || emergency.cuerpo || ''
    };
}

async function syncEmergencyToSupervisor(emergency, user = state.currentUser) {
    return publicSyncRequest(API_ENDPOINTS.remoteEmergencySync, {
        method: 'POST',
        body: buildRemoteEmergencyPayload(emergency, user)
    });
}

async function readSupervisorEmergencies() {
    const response = await publicSyncRequest(API_ENDPOINTS.remoteEmergencySupervisor);
    return Array.isArray(response.emergencias)
        ? response.emergencias.map(mapRemoteEmergencyToLocal).sort(sortEmergenciesByDate)
        : [];
}

function upsertCachedUser(user) {
    if (!user?.username || !user?.cuerpo) {
        return;
    }

    const users = getUsers();
    const existingIndex = users.findIndex(item => item.username === user.username && item.cuerpo === user.cuerpo);
    const mergedUser = {
        ...users[existingIndex],
        ...user
    };

    if (existingIndex >= 0) {
        users[existingIndex] = mergedUser;
    } else {
        users.push(mergedUser);
    }

    saveUsers(users);
}

function normalizeCatalogText(value) {
    return String(value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

async function initializeMunicipalitySelectors() {
    bindMunicipalityFieldEvents();
    await loadMunicipalityCatalog();
    refreshMunicipalityOptions('departamento', 'municipio', 'municipios-list');
    refreshMunicipalityOptions('modal-departamento', 'modal-municipio', 'modal-municipios-list');
}

function bindMunicipalityFieldEvents() {
    bindMunicipalityFieldPair('departamento', 'municipio', 'municipios-list');
    bindMunicipalityFieldPair('modal-departamento', 'modal-municipio', 'modal-municipios-list');
}

function bindMunicipalityFieldPair(departmentId, municipalityId, listId) {
    const departmentField = getElement(departmentId);
    const municipalityField = getElement(municipalityId);

    departmentField?.addEventListener('change', () => {
        refreshMunicipalityOptions(departmentId, municipalityId, listId);
    });

    municipalityField?.addEventListener('change', () => {
        syncDepartmentWithMunicipality(departmentId, municipalityId);
        refreshMunicipalityOptions(departmentId, municipalityId, listId);
    });

    municipalityField?.addEventListener('blur', () => {
        syncDepartmentWithMunicipality(departmentId, municipalityId);
    });
}

async function loadMunicipalityCatalog() {
    if (state.municipalityCatalog.size > 0) {
        return;
    }

    try {
        const response = await fetch(MUNICIPALITIES_DATA_URL);
        if (!response.ok) {
            throw new Error(`No se pudo cargar el catalogo (${response.status})`);
        }

        const payload = await response.json();
        if (!Array.isArray(payload)) {
            throw new Error('Formato de catalogo invalido');
        }

        payload.forEach(entry => {
            const departmentName = String(entry.departamento || entry.department || '').trim();
            const municipalities = Array.isArray(entry.ciudades)
                ? entry.ciudades
                : (Array.isArray(entry.cities) ? entry.cities : []);

            if (!departmentName || municipalities.length === 0) {
                return;
            }

            const normalizedDepartment = normalizeCatalogText(departmentName);
            const cleanedMunicipalities = municipalities
                .map(item => String(item || '').trim())
                .filter(Boolean);

            state.municipalityCatalog.set(normalizedDepartment, {
                name: departmentName,
                municipalities: cleanedMunicipalities
            });

            cleanedMunicipalities.forEach(municipality => {
                const normalizedMunicipality = normalizeCatalogText(municipality);
                const knownDepartments = state.municipalityLookup.get(normalizedMunicipality) || [];
                if (!knownDepartments.includes(departmentName)) {
                    knownDepartments.push(departmentName);
                }
                state.municipalityLookup.set(normalizedMunicipality, knownDepartments);
            });
        });
    } catch (error) {
        console.warn('No fue posible cargar el catalogo de municipios de Colombia:', error);
    }
}

function refreshMunicipalityOptions(departmentId, municipalityId, listId) {
    const list = getElement(listId);
    const departmentValue = getElement(departmentId)?.value || '';
    const municipalityField = getElement(municipalityId);

    if (!list) {
        return;
    }

    const normalizedDepartment = normalizeCatalogText(departmentValue);
    const catalogEntry = state.municipalityCatalog.get(normalizedDepartment);
    const municipalities = catalogEntry
        ? catalogEntry.municipalities
        : Array.from(state.municipalityCatalog.values()).flatMap(item => item.municipalities);

    list.innerHTML = municipalities
        .slice()
        .sort((left, right) => left.localeCompare(right, 'es-CO'))
        .map(municipality => `<option value="${escapeHtml(municipality)}"></option>`)
        .join('');

    if (municipalityField) {
        municipalityField.placeholder = departmentValue
            ? `Municipios de ${departmentValue}`
            : 'Seleccione o escriba un municipio';
    }
}

function syncDepartmentWithMunicipality(departmentId, municipalityId) {
    const departmentField = getElement(departmentId);
    const municipalityValue = getElement(municipalityId)?.value || '';
    const departmentMatches = state.municipalityLookup.get(normalizeCatalogText(municipalityValue)) || [];

    if (!departmentField || departmentMatches.length !== 1) {
        return;
    }

    if (!departmentField.value) {
        departmentField.value = departmentMatches[0];
    }
}

function validateCoreDom() {
    const requiredIds = [
        'login-section',
        'main-app',
        'login-form',
        'register-form',
        'login-messages',
        'login-success',
        'login-error',
        'login-loading',
        'success-text',
        'error-text',
        'user-info',
        'admin-panel-link'
    ];

    const missing = requiredIds.filter(id => !getElement(id));
    if (missing.length > 0) {
        console.error('Faltan elementos del DOM:', missing);
        return false;
    }

    return true;
}

function bindAuthEvents() {
    const loginForm = getElement('login-form');
    const registerForm = getElement('register-form');
    const loginTab = getElement('login-tab-login');
    const registerTab = getElement('login-tab-register');
    const switchToRegister = getElement('switch-to-register');
    const switchToLogin = getElement('switch-to-login');
    const forgotPasswordLink = getElement('forgot-password-link');
    const logoutButton = getElement('logout-btn');
    const loginPasswordToggle = getElement('login-password-toggle');
    const registerPasswordToggle = getElement('reg-password-toggle');
    const recoveryPasswordToggle = getElement('recovery-password-toggle');
    const recoveryForm = getElement('recovery-form');
    const recoveryClose = getElement('recovery-close');
    const recoveryModal = getElement('recovery-modal');

    if (loginForm) {
        loginForm.addEventListener('submit', handleLoginSubmit);
    }

    if (registerForm) {
        registerForm.addEventListener('submit', handleRegisterSubmit);
    }

    if (loginTab) {
        loginTab.addEventListener('click', event => {
            event.preventDefault();
            showLoginForm();
        });
    }

    if (registerTab) {
        registerTab.addEventListener('click', event => {
            event.preventDefault();
            showRegisterForm();
        });
    }

    if (switchToRegister) {
        switchToRegister.addEventListener('click', event => {
            event.preventDefault();
            showRegisterForm();
        });
    }

    if (switchToLogin) {
        switchToLogin.addEventListener('click', event => {
            event.preventDefault();
            showLoginForm();
        });
    }

    if (forgotPasswordLink) {
        forgotPasswordLink.addEventListener('click', event => {
            event.preventDefault();
            openRecoveryModal();
        });
    }

    if (logoutButton) {
        logoutButton.addEventListener('click', event => {
            event.preventDefault();
            logout();
        });
    }

    if (loginPasswordToggle) {
        loginPasswordToggle.addEventListener('click', () => togglePassword('login-password', 'login-password-toggle'));
    }

    if (registerPasswordToggle) {
        registerPasswordToggle.addEventListener('click', () => togglePassword('reg-password', 'reg-password-toggle'));
    }

    if (recoveryPasswordToggle) {
        recoveryPasswordToggle.addEventListener('click', () => togglePassword('recovery-password', 'recovery-password-toggle'));
    }

    if (recoveryForm) {
        recoveryForm.addEventListener('submit', handleRecoverySubmit);
    }

    if (recoveryClose) {
        recoveryClose.addEventListener('click', closeRecoveryModal);
    }

    if (recoveryModal) {
        recoveryModal.addEventListener('click', event => {
            if (event.target === recoveryModal) {
                closeRecoveryModal();
            }
        });
    }
}

function bindNavigationEvents() {
    const navLinks = document.querySelectorAll('nav a');

    navLinks.forEach(link => {
        link.addEventListener('click', event => {
            const linkId = link.id;

            if (linkId === 'logout-btn') {
                return;
            }

            if (linkId === 'admin-panel-link') {
                event.preventDefault();
                showAdminPanel();
                return;
            }

            const targetSection = SECTION_BY_LINK[linkId] || 'emergency-form-section';
            const isSectionNavigation = link.getAttribute('href') === '#' || SECTION_BY_LINK[linkId];

            if (isSectionNavigation) {
                event.preventDefault();
                showSection(targetSection);
            }
        });
    });
}

function bindUtilityButtons() {
    const exportExcelBtn = getElement('export-excel');
    const importExcelBtn = getElement('import-excel');
    const exportMonthlyBtn = getElement('export-monthly');
    const exportBackupBtn = getElement('export-backup');
    const importBackupBtn = getElement('import-backup');

    if (exportExcelBtn) {
        exportExcelBtn.addEventListener('click', event => {
            event.preventDefault();
            exportEmergenciesCsv();
        });
    }

    if (exportMonthlyBtn) {
        exportMonthlyBtn.addEventListener('click', event => {
            event.preventDefault();
            exportEmergenciesCsv({ monthlyOnly: true });
        });
    }

    if (importExcelBtn) {
        importExcelBtn.addEventListener('click', event => {
            event.preventDefault();
            importEmergenciesFromSpreadsheet();
        });
    }

    if (exportBackupBtn) {
        exportBackupBtn.addEventListener('click', event => {
            event.preventDefault();
            if (typeof exportBackup === 'function') {
                exportBackup();
                return;
            }

            alert('La funcion de copia de seguridad no esta disponible.');
        });
    }

    if (importBackupBtn) {
        importBackupBtn.addEventListener('click', event => {
            event.preventDefault();
            if (isGovernmentSupervisor()) {
                showMessage('error', 'Secretaria de Gobierno no puede importar emergencias.');
                return;
            }
            if (typeof importBackup === 'function') {
                importBackup();
                return;
            }

            alert('La funcion de importacion de copia de seguridad no esta disponible.');
        });
    }
}

function bindWorkspaceFeatures() {
    bindLegalTabs();
    bindAuditDownloadButtons();
    bindControlCenterEvents();
}

function bindAdminEvents() {
    const tabs = document.querySelectorAll('.admin-tab');

    tabs.forEach(tab => {
        tab.addEventListener('click', async event => {
            event.preventDefault();

            if (!isGovernmentSupervisor()) {
                showMessage('error', 'Solo Secretaria de Gobierno puede usar este panel.');
                return;
            }

            const target = tab.getAttribute('data-tab');
            if (!target) {
                return;
            }

            tabs.forEach(item => item.classList.remove('active'));
            document.querySelectorAll('.admin-section').forEach(section => {
                section.classList.remove('active');
                section.style.display = 'none';
            });

            tab.classList.add('active');
            const targetSection = getElement(`admin-${target}`);
            if (targetSection) {
                targetSection.classList.add('active');
                targetSection.style.display = 'block';
            }

            await loadAdminPanel(target);
        });
    });
}

function initializeLocationMap() {
    const mapContainer = getElement('mapa-ubicacion');

    if (!mapContainer || typeof L === 'undefined' || state.locationMap) {
        return;
    }

    const defaultCoordinates = [4.5349, -75.6757];

    state.locationMap = L.map(mapContainer, {
        zoomControl: true
    }).setView(defaultCoordinates, 13);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap'
    }).addTo(state.locationMap);

    state.locationMarker = L.marker(defaultCoordinates, {
        draggable: true
    }).addTo(state.locationMap);

    updateCoordinateInputs(defaultCoordinates[0], defaultCoordinates[1]);

    state.locationMarker.on('dragend', () => {
        const position = state.locationMarker.getLatLng();
        updateCoordinateInputs(position.lat, position.lng);
        centerLocationMap(position.lat, position.lng, false);
    });

    state.locationMap.on('click', event => {
        const { lat, lng } = event.latlng;
        setLocationOnMap(lat, lng);
    });

    window.setTimeout(() => {
        state.locationMap.invalidateSize();
    }, 250);
}

function syncMapFromInputs() {
    const latitude = Number.parseFloat(getElement('latitud')?.value || '');
    const longitude = Number.parseFloat(getElement('longitud')?.value || '');

    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        return;
    }

    setLocationOnMap(latitude, longitude, false);
}

async function useCurrentLocation() {
    if (!navigator.geolocation) {
        alert('Tu navegador no permite obtener la ubicacion.');
        return;
    }

    try {
        const position = await new Promise((resolve, reject) => {
            navigator.geolocation.getCurrentPosition(resolve, reject, {
                enableHighAccuracy: true,
                timeout: 10000,
                maximumAge: 0
            });
        });

        setLocationOnMap(position.coords.latitude, position.coords.longitude);
    } catch (error) {
        console.error('No fue posible obtener la ubicacion actual:', error);
        alert('No se pudo obtener tu ubicacion actual.');
    }
}

function bindDisplayEvents() {
    const fullscreenButton = getElement('fullscreen-btn');

    if (fullscreenButton) {
        fullscreenButton.addEventListener('click', async event => {
            event.preventDefault();
            await toggleFullscreen();
        });
    }

    document.addEventListener('fullscreenchange', syncFullscreenUi);
    syncFullscreenUi();
}

function bindControlCenterEvents() {
    const incidentFilter = getElement('incident-type-filter');

    if (incidentFilter) {
        incidentFilter.addEventListener('change', () => {
            updateDashboardStats();
        });
    }
}

function bindLocationEvents() {
    const latitudeInput = getElement('latitud');
    const longitudeInput = getElement('longitud');
    const useLocationButton = getElement('usar-ubicacion');

    initializeLocationMap();

    if (latitudeInput) {
        latitudeInput.addEventListener('input', syncMapFromInputs);
    }

    if (longitudeInput) {
        longitudeInput.addEventListener('input', syncMapFromInputs);
    }

    if (useLocationButton) {
        useLocationButton.addEventListener('click', async event => {
            event.preventDefault();
            await useCurrentLocation();
        });
    }
}

function bindEmergencyEvents() {
    const emergencyForm = getElement('emergency-form');
    const searchInput = getElement('records-search');
    const modalForm = getElement('emergencia-form');
    const newRecordButton = getElement('new-record-btn');
    const modalCloseButton = document.querySelector('.modal-close');
    const emergencyModal = getElement('emergencia-modal');

    if (emergencyForm) {
        emergencyForm.addEventListener('submit', handleEmergencySubmit);
        emergencyForm.addEventListener('reset', () => {
            window.setTimeout(resetEmergencyFormFeedback, 0);
        });
    }

    if (searchInput) {
        searchInput.addEventListener('input', event => {
            state.emergencySearch = event.target.value.trim().toLowerCase();
            loadRecords();
        });
    }

    if (modalForm) {
        modalForm.addEventListener('submit', handleEmergencyModalSubmit);
    }

    if (newRecordButton) {
        newRecordButton.addEventListener('click', event => {
            event.preventDefault();
            if (isGovernmentSupervisor()) {
                showMessage('error', 'Secretaria de Gobierno solo puede monitorear y supervisar emergencias.');
                showSection('records-section');
                return;
            }
            showSection('emergency-form-section');
            getElement('fecha')?.focus();
        });
    }

    if (modalCloseButton) {
        modalCloseButton.addEventListener('click', closeModal);
    }

    if (emergencyModal) {
        emergencyModal.addEventListener('click', event => {
            if (event.target === emergencyModal) {
                closeModal();
            }
        });
    }
}

function bindLegalTabs() {
    const tabs = document.querySelectorAll('.legal-tab');

    tabs.forEach(tab => {
        tab.addEventListener('click', event => {
            event.preventDefault();

            const target = tab.getAttribute('data-tab');
            if (!target) {
                return;
            }

            tabs.forEach(item => item.classList.remove('active'));
            document.querySelectorAll('.legal-content').forEach(content => {
                content.classList.remove('active');
            });

            tab.classList.add('active');
            getElement(`tab-${target}`)?.classList.add('active');
        });
    });
}

function bindAuditDownloadButtons() {
    const csvButton = getElement('download-audit');
    const jsonButton = getElement('download-audit-json');

    if (csvButton) {
        csvButton.addEventListener('click', event => {
            event.preventDefault();
            downloadAuditLog('csv');
        });
    }

    if (jsonButton) {
        jsonButton.addEventListener('click', event => {
            event.preventDefault();
            downloadAuditLog('json');
        });
    }
}

function initializeMessaging() {
    const container = getElement('mensajeria-container');

    if (!container || !state.currentUser) {
        return;
    }

    const availableRooms = getAvailableChatRooms();

    if (!availableRooms.includes(state.activeChatRoom)) {
        state.activeChatRoom = availableRooms.includes(state.currentUser.cuerpo)
            ? state.currentUser.cuerpo
            : ADMIN_COORDINATION_ROOM;
    }

    container.innerHTML = `
        <div class="mensajeria-layout mensajeria-layout--chat">
            <aside class="mensajeria-sidebar mensajeria-sidebar--rooms">
                <div class="mensajeria-rooms-header">
                    <h3>Canales de coordinacion</h3>
                    <p>${state.currentUser.nombre} | ${formatCuerpo(state.currentUser.cuerpo)}</p>
                </div>
                <div class="mensajes-list mensajes-list--rooms">
                    ${getChatRoomsMarkup()}
                </div>
            </aside>
            <div class="mensajeria-content mensajeria-content--chat">
                <div class="mensaje-view mensaje-view--chat">
                    <div class="chat-room-header">
                        <div>
                            <h3>${formatCuerpo(state.activeChatRoom)}</h3>
                            <p>${getChatRoomDescription(state.activeChatRoom)}</p>
                        </div>
                    </div>
                    <div id="chat-messages" class="chat-messages">
                        ${getChatMessagesMarkup(state.activeChatRoom)}
                    </div>
                    <form id="chat-form" class="chat-composer">
                        <label for="chat-input" class="chat-composer__label">Escribe un mensaje</label>
                        <div class="chat-composer__row">
                            <textarea id="chat-input" rows="3" maxlength="700" placeholder="Mensaje para el chat de ${formatCuerpo(state.activeChatRoom)}" required></textarea>
                            <button type="submit" class="btn btn-primary">Enviar</button>
                        </div>
                    </form>
                </div>
            </div>
        </div>
    `;

    bindMessagingEvents();
    scrollChatToBottom();
}

function bindMessagingEvents() {
    const roomButtons = document.querySelectorAll('[data-chat-room]');
    const chatForm = getElement('chat-form');

    roomButtons.forEach(button => {
        button.addEventListener('click', event => {
            event.preventDefault();
            const room = button.getAttribute('data-chat-room');
            if (!room) {
                return;
            }

            state.activeChatRoom = room;
            initializeMessaging();
        });
    });

    if (chatForm) {
        chatForm.addEventListener('submit', event => {
            event.preventDefault();
            sendChatMessage();
        });
    }
}

function getAvailableChatRooms() {
    if (!state.currentUser) {
        return CHAT_ROOMS;
    }

    return CHAT_ROOMS;
}

function getChatRoomDescription(room) {
    if (room === ADMIN_COORDINATION_ROOM) {
        return 'Canal directo entre los tres cuerpos de bomberos y la Secretaria de Gobierno.';
    }

    return 'Canal operativo conectado con los cuerpos y con supervision del administrador.';
}

async function handleLoginSubmit(event) {
    event.preventDefault();

    const cuerpo = getElement('login-cuerpo')?.value || '';
    const username = normalizeUsername(getElement('login-usuario')?.value || '');
    const password = getElement('login-password')?.value || '';

    if (!cuerpo || !username || !password) {
        showMessage('error', 'Ingresa cuerpo, usuario y contrasena.');
        return;
    }

    showMessage('loading');

    if (!HAS_REMOTE_API) {
        try {
            const localUser = await authenticateLocalUser(username, password, cuerpo);
            upsertCachedUser(localUser);
            startSession(localUser);
            registerAudit('login', `Ingreso local exitoso de ${localUser.username}`);
            showMessage('success', `Bienvenido, ${localUser.nombre}.`);
            setTimeout(() => showMainApp(), 500);
            return;
        } catch (localError) {
            showMessage(
                'error',
                localError instanceof Error
                    ? localError.message
                    : 'No fue posible iniciar sesion en modo local.'
            );
            return;
        }
    }

    try {
        const response = await apiRequest(API_ENDPOINTS.login, {
            method: 'POST',
            auth: false,
            body: {
                usuario: username,
                password,
                cuerpo
            }
        });

        const user = normalizeApiUser(response.usuario);
        upsertCachedUser(user);
        startSession(user, response.token);
        registerAudit('login', `Ingreso exitoso de ${user.username}`);
        showMessage('success', `Bienvenido, ${user.nombre}.`);
        setTimeout(() => showMainApp(), 500);
        return;
    } catch (error) {
        console.warn('No fue posible iniciar sesion en la web:', error);

        if (shouldUseLocalLoginFallback(error)) {
            try {
                const localUser = await authenticateLocalUser(username, password, cuerpo);
                upsertCachedUser(localUser);
                startSession(localUser);
                registerAudit('login', `Ingreso local exitoso de ${localUser.username}`);
                showMessage('success', `Bienvenido, ${localUser.nombre}.`);
                setTimeout(() => showMainApp(), 500);
                return;
            } catch (localError) {
                showMessage(
                    'error',
                    localError instanceof Error
                        ? localError.message
                        : 'No fue posible iniciar sesion en modo local.'
                );
                return;
            }
        }

        showMessage(
            'error',
            error instanceof Error
                ? error.message
                : 'No fue posible iniciar sesion. Verifica la conexion con el servidor.'
        );
        return;
    }
}

function shouldUseLocalLoginFallback(error) {
    const message = error instanceof Error ? error.message : String(error || '');
    const normalized = message.toLowerCase();
    return normalized.includes('404')
        || normalized.includes('405')
        || normalized.includes('metodo no permitido')
        || normalized.includes('sin un backend api disponible')
        || normalized.includes('configura js/runtime-config.js')
        || normalized.includes('failed to fetch')
        || normalized.includes('no fue posible conectar con el servidor')
        || normalized.includes('respuesta invalida')
        || normalized.includes('unexpected token');
}

async function authenticateLocalUser(username, password, cuerpo) {
    const user = findUser(username, cuerpo);

    if (!user) {
        throw new Error('Usuario no encontrado en modo local.');
    }

    if (!user.activo) {
        throw new Error('Usuario inactivo.');
    }

    const passwordIsValid = await verifyPassword(password, user.password);
    if (!passwordIsValid) {
        throw new Error('Contrasena incorrecta.');
    }

    return sanitizeUser(user);
}

async function handleRegisterSubmit(event) {
    event.preventDefault();

    const nombre = (getElement('reg-nombre')?.value || '').trim();
    const rango = (getElement('reg-rango')?.value || '').trim();
    const username = normalizeUsername(getElement('reg-usuario')?.value || '');
    const password = getElement('reg-password')?.value || '';
    const cuerpo = getElement('reg-cuerpo')?.value || '';

    if (!nombre || !rango || !username || !password || !cuerpo) {
        showMessage('error', 'Completa todos los campos del registro.');
        return;
    }

    if (username.length < 4) {
        showMessage('error', 'El usuario debe tener minimo 4 caracteres.');
        return;
    }

    if (password.length < 6) {
        showMessage('error', 'La contrasena debe tener minimo 6 caracteres.');
        return;
    }

    showMessage('loading');

    if (!HAS_REMOTE_API) {
        try {
            await registerLocalUser({ username, password, nombre, rango, cuerpo });
            registerAudit('create', `Se creo el usuario ${username} en modo local`);
            clearRegisterForm();
            preloadLoginAfterRegister(username, cuerpo);
            showLoginForm();
            showMessage('success', 'Cuenta creada en modo local. Ya puedes iniciar sesion.');
            return;
        } catch (localError) {
            showMessage(
                'error',
                localError instanceof Error
                    ? localError.message
                    : 'No fue posible crear la cuenta en modo local.'
            );
            return;
        }
    }

    try {
        const response = await apiRequest(API_ENDPOINTS.register, {
            method: 'POST',
            auth: false,
            body: {
                usuario: username,
                password,
                nombre,
                rango,
                cuerpo
            }
        });

        const user = normalizeApiUser(response.usuario);
        upsertCachedUser(user);
        registerAudit('create', `Se creo el usuario ${username}`);
        clearRegisterForm();
        preloadLoginAfterRegister(username, cuerpo);
        showLoginForm();
        showMessage('success', 'Cuenta creada en la web. Ya puedes iniciar sesion.');
        return;
    } catch (error) {
        console.warn('No fue posible registrar el usuario en la web:', error);

        if (shouldUseLocalLoginFallback(error)) {
            try {
                await registerLocalUser({ username, password, nombre, rango, cuerpo });
                registerAudit('create', `Se creo el usuario ${username} en modo local`);
                clearRegisterForm();
                preloadLoginAfterRegister(username, cuerpo);
                showLoginForm();
                showMessage('success', 'Cuenta creada en modo local. Ya puedes iniciar sesion.');
                return;
            } catch (localError) {
                showMessage(
                    'error',
                    localError instanceof Error
                        ? localError.message
                        : 'No fue posible crear la cuenta en modo local.'
                );
                return;
            }
        }

        showMessage(
            'error',
            error instanceof Error
                ? error.message
                : 'No fue posible crear la cuenta. Verifica la conexion con el servidor.'
        );
        return;
    }
}

async function registerLocalUser({ username, password, nombre, rango, cuerpo }) {
    if (findUser(username, cuerpo)) {
        throw new Error('Ya existe una cuenta registrada con ese usuario y cuerpo.');
    }

    const users = getUsers();
    const localUser = {
        id: createId(),
        username,
        password: await hashPassword(password),
        nombre,
        rango,
        cuerpo,
        role: cuerpo === 'SECRETARIA_GOBIERNO' ? 'admin' : 'user',
        activo: true,
        createdAt: new Date().toISOString()
    };

    users.push(localUser);
    saveUsers(users);
    return sanitizeUser(localUser);
}

async function handleRecoverySubmit(event) {
    event.preventDefault();

    const cuerpo = getElement('recovery-cuerpo')?.value || '';
    const username = normalizeUsername(getElement('recovery-usuario')?.value || '');
    const nombre = (getElement('recovery-nombre')?.value || '').trim();
    const password = getElement('recovery-password')?.value || '';
    const confirmPassword = getElement('recovery-password-confirm')?.value || '';

    if (!cuerpo || !username || !nombre || !password || !confirmPassword) {
        showMessage('error', 'Completa todos los datos para recuperar la contraseña.');
        return;
    }

    if (password.length < 6) {
        showMessage('error', 'La contraseña debe tener mínimo 6 caracteres.');
        return;
    }

    if (password !== confirmPassword) {
        showMessage('error', 'La confirmación de contraseña no coincide.');
        return;
    }

    showMessage('loading');

    if (!HAS_REMOTE_API) {
        const user = findUser(username, cuerpo);
        if (!user) {
            showMessage('error', 'No se encontrÃ³ un usuario con esos datos.');
            return;
        }

        if (normalizeCatalogText(user.nombre) !== normalizeCatalogText(nombre)) {
            showMessage('error', 'Los datos de validaciÃ³n no coinciden.');
            return;
        }

        await updateLocalUserPassword(username, cuerpo, password, nombre);
        closeRecoveryModal();
        preloadLoginAfterRegister(username, cuerpo);
        showLoginForm();
        registerAudit('recovery', `Restablecimiento local de contraseÃ±a para ${username}`);
        showMessage('success', 'ContraseÃ±a actualizada correctamente.');
        return;
    }

    try {
        await apiRequest(API_ENDPOINTS.recoverPassword, {
            method: 'POST',
            auth: false,
            body: {
                usuario: username,
                nombre,
                cuerpo,
                password
            }
        });

        await updateLocalUserPassword(username, cuerpo, password, nombre);
        closeRecoveryModal();
        preloadLoginAfterRegister(username, cuerpo);
        showLoginForm();
        registerAudit('recovery', `Restablecimiento de contraseña para ${username}`);
        showMessage('success', 'Contraseña restablecida correctamente. Ya puedes iniciar sesión.');
        return;
    } catch (error) {
        console.warn('Recuperacion web no disponible, se intentara en modo local:', error);
        if (!shouldUseLocalLoginFallback(error)) {
            showMessage('error', error.message || 'No fue posible restablecer la contrasena. Verifica la conexion con el servidor.');
            return;
        }
    }

    const user = findUser(username, cuerpo);
    if (!user) {
        showMessage('error', 'No se encontró un usuario con esos datos.');
        return;
    }

    if (normalizeCatalogText(user.nombre) !== normalizeCatalogText(nombre)) {
        showMessage('error', 'Los datos de validación no coinciden.');
        return;
    }

    await updateLocalUserPassword(username, cuerpo, password, nombre);
    closeRecoveryModal();
    preloadLoginAfterRegister(username, cuerpo);
    showLoginForm();
    registerAudit('recovery', `Restablecimiento local de contraseña para ${username}`);
    showMessage('success', 'Contraseña actualizada correctamente.');
}

async function handleEmergencySubmit(event) {
    event.preventDefault();

    if (!state.currentUser) {
        showFormFeedback('Debes iniciar sesion para guardar emergencias.');
        return;
    }

    if (isGovernmentSupervisor()) {
        showFormFeedback('Secretaria de Gobierno solo puede monitorear y supervisar emergencias.');
        return;
    }

    const emergency = buildEmergencyFromForm();
    if (!emergency) {
        return;
    }

    let remoteSyncSucceeded = false;

    try {
        if (HAS_REMOTE_API && getSessionToken() && !String(getSessionToken()).startsWith('session_')) {
            await apiRequest(API_ENDPOINTS.emergencies, {
                method: 'POST',
                body: emergency
            });
            remoteSyncSucceeded = true;
            registerAudit('create', `Emergencia ${emergency.codigoEmergencia} registrada en web`);
        } else if (HAS_REMOTE_EMERGENCY_SYNC) {
            await syncEmergencyToSupervisor(emergency);
            remoteSyncSucceeded = true;
            registerAudit('create', `Emergencia ${emergency.codigoEmergencia} sincronizada con supervisor`);
        }
    } catch (error) {
        console.warn('Sincronizacion remota no disponible, se usara almacenamiento local:', error);
        showFormFeedback('No fue posible sincronizar la emergencia por internet. Se guardara localmente.');
    }

    const emergencies = await readUserEmergencies(state.currentUser);
    emergencies.unshift(emergency);
    await saveUserEmergencies(state.currentUser, emergencies);

    registerAudit('create', `Emergencia ${emergency.codigoEmergencia} registrada`);
    resetEmergencyFormAfterSave();
    await loadRecords();
    await updateDashboardStats();
    showSystemStatus('Emergencia guardada correctamente');
    showMessage(
        'success',
        remoteSyncSucceeded
            ? 'Emergencia guardada y enviada al supervisor.'
            : 'Emergencia guardada localmente.'
    );
}

async function handleEmergencyModalSubmit(event) {
    event.preventDefault();

    if (!state.currentUser) {
        showMessage('error', 'Debes iniciar sesion para editar emergencias.');
        return;
    }

    if (isGovernmentSupervisor()) {
        showMessage('error', 'Secretaria de Gobierno no puede modificar emergencias.');
        return;
    }

    const emergency = buildEmergencyFromModal();
    if (!emergency) {
        showMessage('error', 'Completa los datos obligatorios para actualizar la emergencia.');
        return;
    }

    try {
        await apiRequest(`${API_ENDPOINTS.emergencies}?id=${encodeURIComponent(emergency.id)}`, {
            method: 'PUT',
            body: emergency
        });
        registerAudit('update', `Emergencia ${emergency.codigoEmergencia} actualizada en web`);
        closeModal();
        await loadRecords();
        await updateDashboardStats();
        showSystemStatus('Emergencia actualizada');
        showMessage('success', 'Emergencia actualizada correctamente.');
        return;
    } catch (error) {
        console.warn('Actualizacion web no disponible, se usara almacenamiento local:', error);
        showMessage('error', 'No fue posible actualizar la emergencia en el servidor. Se aplicara el cambio localmente.');
    }

    const ownerUser = {
        username: emergency.usuario,
        cuerpo: emergency.cuerpo
    };

    const emergencies = await readUserEmergencies(ownerUser);
    const targetIndex = emergencies.findIndex(item => item.id === emergency.id);

    if (targetIndex === -1) {
        showMessage('error', 'No se encontro la emergencia que deseas editar.');
        return;
    }

    emergencies[targetIndex] = {
        ...emergencies[targetIndex],
        ...emergency,
        updatedAt: new Date().toISOString(),
        updatedBy: state.currentUser.username
    };

    await saveUserEmergencies(ownerUser, emergencies);
    registerAudit('update', `Emergencia ${emergency.codigoEmergencia} actualizada`);
    closeModal();
    await loadRecords();
    await updateDashboardStats();
    showSystemStatus('Emergencia actualizada');
    showMessage('success', 'Emergencia actualizada correctamente.');
}

function startSession(user, token = createToken()) {
    state.currentUser = sanitizeUser(user);
    state.activeChatRoom = isGovernmentSupervisor(user) ? ADMIN_COORDINATION_ROOM : user.cuerpo;

    localStorage.setItem(STORAGE_KEYS.session, JSON.stringify({
        token,
        userId: user.id,
        user: sanitizeUser(user),
        startedAt: new Date().toISOString()
    }));
}

function restoreSession() {
    const rawSession = localStorage.getItem(STORAGE_KEYS.session);

    if (!rawSession) {
        showLoginForm();
        return;
    }

    try {
        const session = JSON.parse(rawSession);
        const user = getUsers().find(item => item.id === session.userId && item.activo) || session.user;

        if (!user) {
            clearSession();
            showLoginForm();
            return;
        }

        state.currentUser = sanitizeUser(user);
        upsertCachedUser(state.currentUser);
        state.activeChatRoom = isGovernmentSupervisor(user) ? ADMIN_COORDINATION_ROOM : user.cuerpo;
        showMainApp();
    } catch (error) {
        console.warn('No fue posible restaurar la sesion:', error);
        clearSession();
        showLoginForm();
    }
}

function logout() {
    if (state.currentUser) {
        registerAudit('logout', `Cierre de sesion de ${state.currentUser.username}`);
    }

    state.currentUser = null;
    clearSession();
    showLoginForm();
    clearLoginForm();
    showMessage('success', 'Sesion cerrada correctamente.');
}

function clearSession() {
    localStorage.removeItem(STORAGE_KEYS.session);
}

function showLoginForm() {
    const loginSection = getElement('login-section');
    const mainApp = getElement('main-app');
    const adminPanel = getElement('admin-panel');
    const loginForm = getElement('login-form');
    const registerForm = getElement('register-form');
    const loginTab = getElement('login-tab-login');
    const registerTab = getElement('login-tab-register');

    if (loginSection) {
        loginSection.style.display = 'flex';
    }

    if (mainApp) {
        mainApp.style.display = 'none';
    }

    if (adminPanel) {
        adminPanel.style.display = 'none';
    }

    loginForm?.classList.add('active');
    registerForm?.classList.remove('active');
    loginTab?.classList.add('active');
    registerTab?.classList.remove('active');
    closeRecoveryModal();
    hideMessages();
}

function showRegisterForm() {
    const loginSection = getElement('login-section');
    const mainApp = getElement('main-app');
    const adminPanel = getElement('admin-panel');
    const loginForm = getElement('login-form');
    const registerForm = getElement('register-form');
    const loginTab = getElement('login-tab-login');
    const registerTab = getElement('login-tab-register');

    if (loginSection) {
        loginSection.style.display = 'flex';
    }

    if (mainApp) {
        mainApp.style.display = 'none';
    }

    if (adminPanel) {
        adminPanel.style.display = 'none';
    }

    registerForm?.classList.add('active');
    loginForm?.classList.remove('active');
    registerTab?.classList.add('active');
    loginTab?.classList.remove('active');
    closeRecoveryModal();
    hideMessages();
}

function showMainApp() {
    const loginSection = getElement('login-section');
    const mainApp = getElement('main-app');
    const userInfo = getElement('user-info');
    const adminLink = getElement('admin-panel-link');
    const adminPanel = getElement('admin-panel');
    const newRecordButton = getElement('new-record-btn');
    const emergencyFormSection = getElement('emergency-form-section');

    if (!state.currentUser) {
        showLoginForm();
        return;
    }

    if (loginSection) {
        loginSection.style.display = 'none';
    }

    if (mainApp) {
        mainApp.style.display = 'block';
    }

    if (adminPanel) {
        adminPanel.style.display = 'none';
    }

    if (userInfo) {
        userInfo.textContent = `${state.currentUser.nombre} | ${state.currentUser.rango} | ${formatCuerpo(state.currentUser.cuerpo)}`;
    }

    if (adminLink) {
        adminLink.style.display = isGovernmentSupervisor() ? 'block' : 'none';
    }

    if (newRecordButton) {
        newRecordButton.style.display = isGovernmentSupervisor() ? 'none' : 'inline-flex';
    }

    if (emergencyFormSection) {
        emergencyFormSection.style.display = isGovernmentSupervisor() ? 'none' : '';
    }

    loadRecords();
    updateDashboardStats();
    if (isGovernmentSupervisor()) {
        showAdminPanel();
    } else {
        showSection('emergency-form-section');
    }
    showSystemStatus(`Bienvenido, ${state.currentUser.nombre}`);
    if (state.locationMap) {
        window.setTimeout(() => state.locationMap.invalidateSize(), 250);
    }
    syncFullscreenUi();
    hideMessages();
}

function showSection(sectionId) {
    if (sectionId === 'emergency-form-section' && isGovernmentSupervisor()) {
        sectionId = 'records-section';
    }

    const sections = document.querySelectorAll('main section');
    const adminPanel = getElement('admin-panel');

    sections.forEach(section => {
        section.classList.remove('active-section');
        section.style.display = 'none';
    });

    if (adminPanel) {
        adminPanel.style.display = 'none';
    }

    const targetSection = getElement(sectionId);
    if (targetSection) {
        targetSection.classList.add('active-section');
        targetSection.style.display = 'block';
    }

    document.querySelectorAll('nav a').forEach(link => link.classList.remove('active'));

    if (sectionId === 'emergency-form-section') {
        const firstLink = document.querySelector('nav a:not(#logout-btn):not(#admin-panel-link)');
        firstLink?.classList.add('active');
        return;
    }

    const matchingLink = Object.entries(SECTION_BY_LINK).find(([, section]) => section === sectionId);
    if (matchingLink) {
        getElement(matchingLink[0])?.classList.add('active');
    }

    if (sectionId === 'emergency-form-section' && state.locationMap) {
        window.setTimeout(() => state.locationMap.invalidateSize(), 200);
    }

    if (sectionId === 'control-center-section') {
        window.setTimeout(() => {
            initializeControlMap();
            updateDashboardStats();
        }, 150);
    }

    if (sectionId === 'mensajeria-section') {
        initializeMessaging();
    }
}

function showAdminPanel() {
    if (!isGovernmentSupervisor()) {
        showMessage('error', 'Solo Secretaria de Gobierno puede abrir el panel.');
        return;
    }

    showSection('records-section');
    const adminPanel = getElement('admin-panel');
    const adminLink = getElement('admin-panel-link');

    if (adminPanel) {
        adminPanel.style.display = 'block';
    }

    document.querySelectorAll('.admin-tab').forEach((tab, index) => {
        tab.classList.toggle('active', index === 0);
    });

    document.querySelectorAll('.admin-section').forEach((section, index) => {
        section.classList.toggle('active', index === 0);
        section.style.display = index === 0 ? 'block' : 'none';
    });

    document.querySelectorAll('nav a').forEach(link => link.classList.remove('active'));
    adminLink?.classList.add('active');
    loadAdminPanel('dashboard');
}

async function loadAdminPanel(activeTab = 'dashboard') {
    if (!isGovernmentSupervisor()) {
        return;
    }

    const emergencies = await readAllEmergencies();
    const users = (await readAdminUsers()).sort((left, right) => new Date(right.createdAt || 0) - new Date(left.createdAt || 0));
    const auditEntries = (await readAdminAuditEntries()).sort((left, right) => new Date(right.timestamp || 0) - new Date(left.timestamp || 0));
    const operationalUsers = users.filter(user => user.cuerpo !== 'SECRETARIA_GOBIERNO');

    renderAdminDashboard(emergencies, operationalUsers, auditEntries);
    renderAdminEmergencies(emergencies);
    renderAdminStatistics(emergencies);
    renderAdminAudit(auditEntries);
    renderAdminUsers(users);

    const activeSection = getElement(`admin-${activeTab}`);
    if (activeSection) {
        activeSection.style.display = 'block';
    }
}

function renderAdminDashboard(emergencies, operationalUsers, auditEntries) {
    const container = getElement('admin-dashboard');

    if (!container) {
        return;
    }

    const today = new Date().toISOString().slice(0, 10);
    const emergenciesToday = emergencies.filter(item => item.fecha === today).length;
    const recentEmergencies = emergencies.slice(0, 8);
    const geolocatedCount = emergencies.filter(item => Number.isFinite(item.latitud) && Number.isFinite(item.longitud)).length;
    const totalAffected = emergencies.reduce((sum, item) => sum + Number(item.totalAfectados || 0), 0);
    const byBody = countBy(emergencies, item => formatCuerpo(item.cuerpo || 'SIN_CUERPO'));
    const byIncident = countBy(emergencies, item => formatIncidentType(item.tipoIncidente || 'otro'));
    const byMunicipio = countBy(emergencies, item => item.municipio || 'Sin municipio');
    const topBodies = getTopEntries(byBody, 5);
    const topIncidents = getTopEntries(byIncident, 5);
    const topMunicipalities = getTopEntries(byMunicipio, 5);
    const usersByBody = OPERATIONAL_BODIES.map(body => {
        const activeUsers = operationalUsers.filter(user => user.cuerpo === body && user.activo).length;
        return `
            <div class="summary-card">
                <span class="summary-card__label">${formatCuerpo(body)}</span>
                <strong class="summary-card__value">${activeUsers}</strong>
            </div>
        `;
    }).join('');

    container.innerHTML = `
        <div class="admin-hero">
            <div>
                <h3>Centro de Supervisión Institucional</h3>
                <p>Vista consolidada de las emergencias registradas por los 5 usuarios operativos del sistema.</p>
            </div>
            <div class="admin-hero__badge">Monitoreo total</div>
        </div>
        <div class="header-summary">
            <div class="summary-card">
                <span class="summary-card__label">Emergencias registradas</span>
                <strong class="summary-card__value">${emergencies.length}</strong>
            </div>
            <div class="summary-card">
                <span class="summary-card__label">Emergencias hoy</span>
                <strong class="summary-card__value">${emergenciesToday}</strong>
            </div>
            <div class="summary-card">
                <span class="summary-card__label">Usuarios operativos</span>
                <strong class="summary-card__value">${operationalUsers.filter(user => user.activo).length}</strong>
            </div>
            <div class="summary-card">
                <span class="summary-card__label">Eventos de auditoría</span>
                <strong class="summary-card__value">${auditEntries.length}</strong>
            </div>
        </div>
        <div class="admin-executive-grid">
            <article class="admin-executive-card">
                <span class="admin-executive-card__label">Afectados reportados</span>
                <strong class="admin-executive-card__value">${totalAffected}</strong>
            </article>
            <article class="admin-executive-card">
                <span class="admin-executive-card__label">Registros georreferenciados</span>
                <strong class="admin-executive-card__value">${geolocatedCount}</strong>
            </article>
            <article class="admin-executive-card">
                <span class="admin-executive-card__label">Municipios con actividad</span>
                <strong class="admin-executive-card__value">${Object.keys(byMunicipio).length}</strong>
            </article>
            <article class="admin-executive-card">
                <span class="admin-executive-card__label">Tipos de incidente</span>
                <strong class="admin-executive-card__value">${Object.keys(byIncident).length}</strong>
            </article>
        </div>
        <div class="header-summary">
            ${usersByBody}
        </div>
        <div class="admin-insight-grid">
            <section class="admin-insight-card">
                <h4>Cuerpos con más actividad</h4>
                ${renderInsightList(topBodies, 'Sin actividad registrada')}
            </section>
            <section class="admin-insight-card">
                <h4>Incidentes más frecuentes</h4>
                ${renderInsightList(topIncidents, 'Sin incidentes registrados')}
            </section>
            <section class="admin-insight-card">
                <h4>Municipios con más casos</h4>
                ${renderInsightList(topMunicipalities, 'Sin municipios reportados')}
            </section>
        </div>
        <div class="table-container">
            <table>
                <thead>
                    <tr>
                        <th>Codigo</th>
                        <th>Fecha</th>
                        <th>Cuerpo</th>
                        <th>Municipio</th>
                        <th>Incidente</th>
                        <th>Registrado por</th>
                    </tr>
                </thead>
                <tbody>
                    ${recentEmergencies.length > 0 ? recentEmergencies.map(item => `
                        <tr>
                            <td>${escapeHtml(item.codigoEmergencia || '-')}</td>
                            <td>${escapeHtml(`${item.fecha || '-'} ${item.hora || ''}`.trim())}</td>
                            <td>${escapeHtml(formatCuerpo(item.cuerpo))}</td>
                            <td>${escapeHtml(item.municipio || '-')}</td>
                            <td>${escapeHtml(formatIncidentType(item.tipoIncidente || 'otro'))}</td>
                            <td>${escapeHtml(item.creadoPor || item.usuario || '-')}</td>
                        </tr>
                    `).join('') : `
                        <tr>
                            <td colspan="6">No hay emergencias registradas todavia.</td>
                        </tr>
                    `}
                </tbody>
            </table>
        </div>
    `;
}

function renderAdminEmergencies(emergencies) {
    const container = getElement('admin-emergencias');

    if (!container) {
        return;
    }

    container.innerHTML = `
        <h3>Todas las Emergencias del Sistema</h3>
        <p>Consolidado completo de las emergencias registradas por los usuarios operativos para seguimiento institucional.</p>
        <div class="table-container">
            <table>
                <thead>
                    <tr>
                        <th>Fecha</th>
                        <th>Codigo</th>
                        <th>Cuerpo</th>
                        <th>Usuario</th>
                        <th>Municipio</th>
                        <th>Incidente</th>
                        <th>Paciente</th>
                        <th>Afectados</th>
                    </tr>
                </thead>
                <tbody>
                    ${emergencies.length > 0 ? emergencies.map(item => `
                        <tr>
                            <td>${escapeHtml(`${item.fecha || '-'} ${item.hora || ''}`.trim())}</td>
                            <td>${escapeHtml(item.codigoEmergencia || '-')}</td>
                            <td>${escapeHtml(formatCuerpo(item.cuerpo))}</td>
                            <td>${escapeHtml(item.creadoPor || item.usuario || '-')}</td>
                            <td>${escapeHtml(item.municipio || '-')}</td>
                            <td>${escapeHtml(formatIncidentType(item.tipoIncidente || 'otro'))}</td>
                            <td>${escapeHtml(item.nombrePaciente || '-')}</td>
                            <td>${escapeHtml(String(item.totalAfectados || 0))}</td>
                        </tr>
                    `).join('') : `
                        <tr>
                            <td colspan="8">No hay emergencias para supervisar.</td>
                        </tr>
                    `}
                </tbody>
            </table>
        </div>
    `;
}

function renderAdminStatistics(emergencies) {
    const container = getElement('admin-estadisticas');

    if (!container) {
        return;
    }

    const byBody = countBy(emergencies, item => formatCuerpo(item.cuerpo || 'SIN_CUERPO'));
    const byIncident = countBy(emergencies, item => formatIncidentType(item.tipoIncidente || 'otro'));
    const byMunicipio = countBy(emergencies, item => item.municipio || 'Sin municipio');

    container.innerHTML = `
        <h3>Estadísticas Globales</h3>
        <div class="header-summary">
            ${renderCountCards(byBody)}
        </div>
        <div class="table-container">
            <table>
                <thead>
                    <tr>
                        <th>Categoria</th>
                        <th>Detalle</th>
                        <th>Total</th>
                    </tr>
                </thead>
                <tbody>
                    ${renderStatsRows('Incidente', byIncident)}
                    ${renderStatsRows('Municipio', byMunicipio)}
                </tbody>
            </table>
        </div>
    `;
}

function renderAdminAudit(auditEntries) {
    const container = getElement('admin-auditoria');

    if (!container) {
        return;
    }

    container.innerHTML = `
        <h3>Registro de Auditoria</h3>
        <div class="table-container">
            <table>
                <thead>
                    <tr>
                        <th>Fecha</th>
                        <th>Usuario</th>
                        <th>Accion</th>
                        <th>Detalle</th>
                    </tr>
                </thead>
                <tbody>
                    ${auditEntries.length > 0 ? auditEntries.slice(0, 100).map(entry => `
                        <tr>
                            <td>${escapeHtml(formatChatDate(entry.timestamp))}</td>
                            <td>${escapeHtml(entry.user || 'sistema')}</td>
                            <td>${escapeHtml(String(entry.action || '-').toUpperCase())}</td>
                            <td>${escapeHtml(entry.description || '-')}</td>
                        </tr>
                    `).join('') : `
                        <tr>
                            <td colspan="4">No hay movimientos auditados.</td>
                        </tr>
                    `}
                </tbody>
            </table>
        </div>
    `;
}

function renderAdminUsers(users) {
    const container = getElement('admin-usuarios');

    if (!container) {
        return;
    }

    container.innerHTML = `
        <h3>Gestión de Usuarios</h3>
        <p>Relación completa de cuentas registradas, con foco en los cinco usuarios operativos supervisados por Secretaría de Gobierno.</p>
        <div class="table-container">
            <table>
                <thead>
                    <tr>
                        <th>Nombre</th>
                        <th>Usuario</th>
                        <th>Rango</th>
                        <th>Cuerpo</th>
                        <th>Rol</th>
                        <th>Estado</th>
                    </tr>
                </thead>
                <tbody>
                    ${users.length > 0 ? users.map(user => `
                        <tr>
                            <td>${escapeHtml(user.nombre || '-')}</td>
                            <td>${escapeHtml(user.username || '-')}</td>
                            <td>${escapeHtml(user.rango || '-')}</td>
                            <td>${escapeHtml(formatCuerpo(user.cuerpo))}</td>
                            <td>${escapeHtml(user.cuerpo === 'SECRETARIA_GOBIERNO' ? 'Administrador' : 'Usuario operativo')}</td>
                            <td>${escapeHtml(user.activo ? 'Activo' : 'Inactivo')}</td>
                        </tr>
                    `).join('') : `
                        <tr>
                            <td colspan="6">No hay usuarios registrados.</td>
                        </tr>
                    `}
                </tbody>
            </table>
        </div>
    `;
}

function countBy(items, getKey) {
    return items.reduce((accumulator, item) => {
        const key = getKey(item);
        accumulator[key] = (accumulator[key] || 0) + 1;
        return accumulator;
    }, {});
}

function renderCountCards(counts) {
    const entries = Object.entries(counts);

    if (entries.length === 0) {
        return `
            <div class="summary-card">
                <span class="summary-card__label">Sin datos</span>
                <strong class="summary-card__value">0</strong>
            </div>
        `;
    }

    return entries.map(([label, total]) => `
        <div class="summary-card">
            <span class="summary-card__label">${escapeHtml(label)}</span>
            <strong class="summary-card__value">${escapeHtml(String(total))}</strong>
        </div>
    `).join('');
}

function getTopEntries(counts, limit = 5) {
    return Object.entries(counts)
        .sort((left, right) => right[1] - left[1])
        .slice(0, limit);
}

function renderInsightList(entries, emptyLabel) {
    if (!entries.length) {
        return `<p class="admin-insight-card__empty">${escapeHtml(emptyLabel)}</p>`;
    }

    return `
        <div class="admin-insight-list">
            ${entries.map(([label, total]) => `
                <div class="admin-insight-item">
                    <span>${escapeHtml(label)}</span>
                    <strong>${escapeHtml(String(total))}</strong>
                </div>
            `).join('')}
        </div>
    `;
}

function renderStatsRows(category, counts) {
    const entries = Object.entries(counts).sort((left, right) => right[1] - left[1]);

    if (entries.length === 0) {
        return `
            <tr>
                <td>${escapeHtml(category)}</td>
                <td>Sin datos</td>
                <td>0</td>
            </tr>
        `;
    }

    return entries.map(([label, total]) => `
        <tr>
            <td>${escapeHtml(category)}</td>
            <td>${escapeHtml(label)}</td>
            <td>${escapeHtml(String(total))}</td>
        </tr>
    `).join('');
}

function showMessage(type, text = '') {
    const container = getElement('login-messages');
    const success = getElement('login-success');
    const error = getElement('login-error');
    const loading = getElement('login-loading');
    const successText = getElement('success-text');
    const errorText = getElement('error-text');

    if (!container || !success || !error || !loading) {
        return;
    }

    [success, error, loading].forEach(item => {
        item.style.display = 'none';
    });

    container.style.display = 'block';

    if (type === 'success') {
        if (successText) {
            successText.textContent = text;
        }
        success.style.display = 'flex';
    }

    if (type === 'error') {
        if (errorText) {
            errorText.textContent = text;
        }
        error.style.display = 'flex';
    }

    if (type === 'loading') {
        loading.style.display = 'flex';
    }

    if (type !== 'loading') {
        window.setTimeout(() => {
            if (container.style.display === 'block') {
                container.style.display = 'none';
            }
        }, 4000);
    }
}

function hideMessages() {
    const container = getElement('login-messages');
    if (container) {
        container.style.display = 'none';
    }
}

function togglePassword(inputId, toggleId) {
    const input = getElement(inputId);
    const toggle = getElement(toggleId);
    const icon = toggle?.querySelector('.eye-icon');

    if (!input || !toggle || !icon) {
        return;
    }

    const isHidden = input.type === 'password';
    input.type = isHidden ? 'text' : 'password';
    icon.textContent = isHidden ? 'Ocultar' : 'Ver';
    toggle.setAttribute('aria-label', isHidden ? 'Ocultar contrasena' : 'Mostrar contrasena');
}

async function ensureDefaultUsers() {
    const users = getUsers();
    let didChange = false;

    for (const defaultUser of DEFAULT_SYSTEM_USERS) {
        const existingUser = users.find(user =>
            user.username === defaultUser.username && user.cuerpo === defaultUser.cuerpo
        );

        if (existingUser) {
            if (!isHashedPassword(existingUser.password)) {
                existingUser.password = await hashPassword(defaultUser.password);
                didChange = true;
            }
            continue;
        }

        users.push({
            id: createId(),
            username: defaultUser.username,
            password: await hashPassword(defaultUser.password),
            nombre: defaultUser.nombre,
            rango: defaultUser.rango,
            cuerpo: defaultUser.cuerpo,
            role: defaultUser.role,
            activo: defaultUser.activo,
            createdAt: new Date().toISOString()
        });
        didChange = true;
    }

    if (didChange) {
        saveUsers(users);
    }
}

function getUsers() {
    try {
        const rawData = localStorage.getItem(STORAGE_KEYS.users);
        return rawData ? JSON.parse(rawData) : [];
    } catch (error) {
        console.warn('No fue posible leer usuarios almacenados:', error);
        return [];
    }
}

function saveUsers(users) {
    localStorage.setItem(STORAGE_KEYS.users, JSON.stringify(users));
}

function findUser(username, cuerpo) {
    return getUsers().find(user =>
        normalizeUsername(user.username) === normalizeUsername(username) && user.cuerpo === cuerpo
    );
}

function sanitizeUser(user) {
    const { password, ...safeUser } = user;
    return safeUser;
}

function clearLoginForm() {
    const loginForm = getElement('login-form');
    loginForm?.reset();
}

function clearRegisterForm() {
    const registerForm = getElement('register-form');
    registerForm?.reset();
}

function clearRecoveryForm() {
    const recoveryForm = getElement('recovery-form');
    recoveryForm?.reset();
}

function openRecoveryModal() {
    const recoveryModal = getElement('recovery-modal');
    const recoveryCuerpo = getElement('recovery-cuerpo');
    const recoveryUsuario = getElement('recovery-usuario');
    const loginCuerpo = getElement('login-cuerpo');
    const loginUsuario = getElement('login-usuario');

    if (!recoveryModal) {
        return;
    }

    clearRecoveryForm();
    if (recoveryCuerpo && loginCuerpo?.value) {
        recoveryCuerpo.value = loginCuerpo.value;
    }
    if (recoveryUsuario && loginUsuario?.value) {
        recoveryUsuario.value = normalizeUsername(loginUsuario.value);
    }

    recoveryModal.classList.add('is-open');
    recoveryModal.style.display = 'flex';
    getElement('recovery-nombre')?.focus();
}

function closeRecoveryModal() {
    const recoveryModal = getElement('recovery-modal');
    if (!recoveryModal) {
        return;
    }

    clearRecoveryForm();
    recoveryModal.classList.remove('is-open');
    recoveryModal.style.display = 'none';
}

async function updateLocalUserPassword(username, cuerpo, password, nombre = '') {
    const users = getUsers();
    const userIndex = users.findIndex(item =>
        normalizeUsername(item.username) === normalizeUsername(username) && item.cuerpo === cuerpo
    );

    if (userIndex < 0) {
        return false;
    }

    if (nombre && normalizeCatalogText(users[userIndex].nombre) !== normalizeCatalogText(nombre)) {
        return false;
    }

    users[userIndex].password = await hashPassword(password);
    saveUsers(users);
    return true;
}

function preloadLoginAfterRegister(username, cuerpo) {
    const loginUser = getElement('login-usuario');
    const loginCuerpo = getElement('login-cuerpo');
    const loginPassword = getElement('login-password');

    if (loginUser) {
        loginUser.value = username;
    }

    if (loginCuerpo) {
        loginCuerpo.value = cuerpo;
    }

    if (loginPassword) {
        loginPassword.value = '';
        loginPassword.focus();
    }
}

function registerAudit(action, description) {
    const entries = getAuditEntries();
    entries.push({
        id: createId(),
        action,
        description,
        user: state.currentUser?.username || 'sistema',
        timestamp: new Date().toISOString()
    });

    localStorage.setItem(STORAGE_KEYS.audit, JSON.stringify(entries));
}

function getPersistenceLayer() {
    return window.dataPersistence || null;
}

function getChatMessages() {
    try {
        const raw = localStorage.getItem(STORAGE_KEYS.chats);
        return raw ? JSON.parse(raw) : [];
    } catch (error) {
        console.warn('No fue posible leer los chats:', error);
        return [];
    }
}

function saveChatMessages(messages) {
    localStorage.setItem(STORAGE_KEYS.chats, JSON.stringify(messages));
}

async function readAllEmergencies() {
    if (isGovernmentSupervisor() && HAS_REMOTE_EMERGENCY_SYNC) {
        try {
            return await readSupervisorEmergencies();
        } catch (error) {
            console.warn('Lectura remota para supervision no disponible, se usara almacenamiento local:', error);
        }
    }

    try {
        const response = await apiRequest(API_ENDPOINTS.emergencies);
        if (Array.isArray(response.emergencias)) {
            return response.emergencias.map(mapRemoteEmergencyToLocal).sort(sortEmergenciesByDate);
        }
    } catch (error) {
        console.warn('Lectura web no disponible, se usara almacenamiento local:', error);
    }

    const persistence = getPersistenceLayer();

    if (persistence?.getAllEmergencies) {
        try {
            const indexedDbItems = await persistence.getAllEmergencies();
            if (Array.isArray(indexedDbItems) && indexedDbItems.length > 0) {
                return indexedDbItems.sort(sortEmergenciesByDate);
            }
        } catch (error) {
            console.warn('No fue posible leer todas las emergencias desde IndexedDB:', error);
        }
    }

    const collected = [];
    const ownerKeys = new Set();

    for (let index = 0; index < localStorage.length; index += 1) {
        const key = localStorage.key(index);
        if (key && key.startsWith(`${STORAGE_KEYS.emergencies}|`)) {
            ownerKeys.add(key);
        }
    }

    getUsers().forEach(user => ownerKeys.add(getEmergencyStorageKey(user)));

    for (const ownerKey of ownerKeys) {
        const [, cuerpo = '', username = ''] = ownerKey.split('|');
        const emergencies = await readUserEmergencies({ username, cuerpo });
        emergencies.forEach(emergency => {
            collected.push(emergency);
        });
    }

    return collected.sort(sortEmergenciesByDate);
}

async function readUserEmergencies(user = state.currentUser) {
    if (!user?.username || !user?.cuerpo) {
        return [];
    }

    const isCurrentSessionUser =
        Boolean(state.currentUser) &&
        user.username === state.currentUser.username &&
        user.cuerpo === state.currentUser.cuerpo;

    if (isCurrentSessionUser) {
        try {
            const response = await apiRequest(API_ENDPOINTS.emergencies);
            if (Array.isArray(response.emergencias)) {
                return response.emergencias.map(mapRemoteEmergencyToLocal).sort(sortEmergenciesByDate);
            }
        } catch (error) {
            console.warn('Lectura web por usuario no disponible, se usara almacenamiento local:', error);
        }
    }

    const ownerKey = getEmergencyStorageKey(user);
    const persistence = getPersistenceLayer();

    if (persistence?.getEmergenciesByOwner) {
        try {
            const indexedDbItems = await persistence.getEmergenciesByOwner(ownerKey);
            if (Array.isArray(indexedDbItems) && indexedDbItems.length > 0) {
                return indexedDbItems.sort(sortEmergenciesByDate);
            }
        } catch (error) {
            console.warn('No fue posible leer emergencias desde IndexedDB:', error);
        }
    }

    try {
        const raw = localStorage.getItem(ownerKey);
        return raw ? JSON.parse(raw) : [];
    } catch (error) {
        console.warn('No fue posible leer las emergencias del usuario:', error);
        return [];
    }
}

async function saveEmergencies(emergencies, ownerUser = state.currentUser) {
    return saveUserEmergencies(ownerUser, emergencies);
}

async function saveUserEmergencies(user, emergencies) {
    if (!user?.username || !user?.cuerpo) {
        return;
    }

    const ownerKey = getEmergencyStorageKey(user);
    const normalizedEmergencies = (emergencies || []).map(item => ({
        ...item,
        ownerKey: item.ownerKey || ownerKey
    }));
    const persistence = getPersistenceLayer();

    if (persistence?.replaceEmergenciesByOwner) {
        try {
            await persistence.replaceEmergenciesByOwner(ownerKey, normalizedEmergencies);
        } catch (error) {
            console.warn('No fue posible guardar emergencias en IndexedDB:', error);
        }
    }

    localStorage.setItem(ownerKey, JSON.stringify(normalizedEmergencies));
}

async function loadRecords() {
    const tableBody = getElement('records-table-body');
    const countLabel = getElement('records-count-label');

    if (!tableBody) {
        return;
    }

    const emergencies = await getVisibleEmergencies();
    const filteredEmergencies = filterEmergencies(emergencies, state.emergencySearch);

    if (countLabel) {
        countLabel.textContent = `${filteredEmergencies.length} registros`;
    }

    if (filteredEmergencies.length === 0) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="10">
                    <div class="empty-state">
                        <div class="empty-state-icon">📋</div>
                        <h3>Sin registros guardados</h3>
                        <p>Las emergencias que registres apareceran aqui.</p>
                    </div>
                </td>
            </tr>
        `;
        return;
    }

    tableBody.innerHTML = filteredEmergencies.map(emergency => {
        const canManage = canManageEmergency(emergency);

        return `
        <tr>
            <td>${escapeHtml(emergency.fecha)}</td>
            <td>${escapeHtml(emergency.codigoEmergencia)}</td>
            <td>${escapeHtml(emergency.hora)}</td>
            <td>${escapeHtml(emergency.municipio)}</td>
            <td>${escapeHtml(emergency.departamento)}</td>
            <td>${escapeHtml(formatIncidentType(emergency.tipoIncidente))}</td>
            <td>${escapeHtml(emergency.entidadApoyo || '-')}</td>
            <td>${escapeHtml(emergency.nombrePaciente || '-')}</td>
            <td>${escapeHtml(String(emergency.totalAfectados || 0))}</td>
            <td class="actions-cell">
                <button type="button" class="actions-btn view-btn" data-pdf-emergency="${emergency.id}">PDF</button>
                ${canManage ? `<button type="button" class="actions-btn edit-btn" data-edit-emergency="${emergency.id}">Editar</button>` : ''}
                ${canManage ? `<button type="button" class="actions-btn delete-btn" data-delete-emergency="${emergency.id}">Eliminar</button>` : ''}
            </td>
        </tr>
    `;
    }).join('');

    tableBody.querySelectorAll('[data-pdf-emergency]').forEach(button => {
        button.addEventListener('click', async () => {
            const emergencyId = Number(button.getAttribute('data-pdf-emergency'));
            await downloadEmergencyPdf(emergencyId);
        });
    });

    tableBody.querySelectorAll('[data-edit-emergency]').forEach(button => {
        button.addEventListener('click', async () => {
            const emergencyId = Number(button.getAttribute('data-edit-emergency'));
            await openEmergencyEditor(emergencyId);
        });
    });

    tableBody.querySelectorAll('[data-delete-emergency]').forEach(button => {
        button.addEventListener('click', async () => {
            const emergencyId = Number(button.getAttribute('data-delete-emergency'));
            await deleteEmergency(emergencyId);
        });
    });

    renderAuditLog();
}

async function getVisibleEmergencies() {
    if (!state.currentUser) {
        return [];
    }

    if (isGovernmentSupervisor()) {
        return readAllEmergencies();
    }

    return readUserEmergencies(state.currentUser).then(items => items.sort(sortEmergenciesByDate));
}

function filterEmergencies(emergencies, searchTerm) {
    if (!searchTerm) {
        return emergencies;
    }

    return emergencies.filter(emergency => {
        const haystack = [
            emergency.codigoEmergencia,
            emergency.municipio,
            emergency.nombrePaciente,
            emergency.tipoIncidente,
            emergency.departamento
        ].join(' ').toLowerCase();

        return haystack.includes(searchTerm);
    });
}

async function deleteEmergency(emergencyId) {
    if (!confirm('¿Deseas eliminar esta emergencia?')) {
        return;
    }

    const emergency = await findEmergencyById(emergencyId);
    if (!emergency || !canManageEmergency(emergency)) {
        showMessage('error', 'No tienes permisos para eliminar esta emergencia.');
        return;
    }

    try {
        await apiRequest(`${API_ENDPOINTS.emergencies}?id=${encodeURIComponent(emergencyId)}`, {
            method: 'DELETE'
        });
        registerAudit('delete', `Emergencia ${emergency.codigoEmergencia} eliminada en web`);
        await loadRecords();
        await updateDashboardStats();
        showSystemStatus('Emergencia eliminada');
        return;
    } catch (error) {
        console.warn('Eliminacion web no disponible, se usara almacenamiento local:', error);
        showMessage('error', 'No fue posible eliminar la emergencia en el servidor. Se eliminara localmente.');
    }

    const ownerUser = { username: emergency.usuario, cuerpo: emergency.cuerpo };
    const emergencies = await readUserEmergencies(ownerUser);
    const filtered = emergencies.filter(item => item.id !== emergencyId);
    await saveUserEmergencies(ownerUser, filtered);
    registerAudit('delete', `Emergencia ${emergency.codigoEmergencia} eliminada`);
    await loadRecords();
    await updateDashboardStats();
    showSystemStatus('Emergencia eliminada');
}

function buildEmergencyFromForm() {
    const fecha = getElement('fecha')?.value || '';
    const hora = getElement('hora')?.value || '';
    const municipio = (getElement('municipio')?.value || '').trim();
    const tipoIncidente = getElement('tipo-incidente')?.value || '';
    const departamento = getElement('departamento')?.value || '';

    if (!fecha || !hora || !municipio || !tipoIncidente || !departamento) {
        showFormFeedback('Completa fecha, hora, municipio, tipo de incidente y departamento.');
        return null;
    }

    resetEmergencyFormFeedback();

    const latitude = Number.parseFloat(getElement('latitud')?.value || '');
    const longitude = Number.parseFloat(getElement('longitud')?.value || '');

    return {
        id: createId(),
        fecha,
        hora,
        municipio,
        tipoIncidente,
        entidadApoyo: (getElement('entidad-apoyo')?.value || '').trim(),
        nombreAtendio: (getElement('nombre-atendio')?.value || '').trim(),
        rangoAtendio: (getElement('rango-atendio')?.value || '').trim(),
        nombrePaciente: (getElement('nombre-paciente')?.value || '').trim(),
        identificacionPaciente: (getElement('identificacion-paciente')?.value || '').trim(),
        edad: getElement('edad')?.value || '',
        sexo: getElement('sexo')?.value || '',
        barrioVereda: (getElement('barrio-vereda')?.value || '').trim(),
        direccion: (getElement('direccion')?.value || '').trim(),
        latitud: Number.isFinite(latitude) ? latitude : null,
        longitud: Number.isFinite(longitude) ? longitude : null,
        telefono: (getElement('telefono')?.value || '').trim(),
        totalAfectados: Number(getElement('total-afectados')?.value || 0),
        perdidas: (getElement('perdidas')?.value || '').trim(),
        unidades: (getElement('unidades')?.value || '').trim(),
        departamento,
        codigoEmergencia: (getElement('codigo-emergencia')?.value || '').trim() || generateEmergencyCode(fecha),
        vehiculos: (getElement('vehiculos')?.value || '').trim(),
        observaciones: (getElement('observaciones')?.value || '').trim(),
        cuerpo: state.currentUser.cuerpo,
        usuario: state.currentUser.username,
        creadoPor: state.currentUser.nombre,
        createdAt: new Date().toISOString(),
        ownerKey: getEmergencyStorageKey(state.currentUser)
    };
}

function buildEmergencyFromModal() {
    const id = Number(getElement('emergencia-id')?.value || 0);
    const fecha = getElement('modal-fecha')?.value || '';
    const hora = getElement('modal-hora')?.value || '';
    const municipio = (getElement('modal-municipio')?.value || '').trim();
    const tipoIncidente = getElement('modal-tipo-incidente')?.value || '';
    const departamento = getElement('modal-departamento')?.value || '';

    if (!id || !fecha || !hora || !municipio || !tipoIncidente || !departamento) {
        return null;
    }

    const existingOwner = getElement('emergencia-id')?.dataset.ownerKey || '';
    const [prefix, cuerpo = state.currentUser.cuerpo, username = state.currentUser.username] = existingOwner.split('|');
    void prefix;

    return {
        id,
        fecha,
        hora,
        municipio,
        tipoIncidente,
        entidadApoyo: (getElement('modal-entidad-apoyo')?.value || '').trim(),
        nombreAtendio: (getElement('modal-nombre-atendio')?.value || '').trim(),
        rangoAtendio: (getElement('modal-rango-atendio')?.value || '').trim(),
        nombrePaciente: (getElement('modal-nombre-paciente')?.value || '').trim(),
        identificacionPaciente: (getElement('modal-identificacion-paciente')?.value || '').trim(),
        edad: getElement('modal-edad')?.value || '',
        sexo: getElement('modal-sexo')?.value || '',
        direccion: (getElement('modal-direccion')?.value || '').trim(),
        telefono: (getElement('modal-telefono')?.value || '').trim(),
        departamento,
        codigoEmergencia: (getElement('modal-codigo-emergencia')?.value || '').trim() || generateEmergencyCode(fecha),
        observaciones: (getElement('modal-observaciones')?.value || '').trim(),
        cuerpo,
        usuario: username,
        ownerKey: existingOwner || getEmergencyStorageKey({ username, cuerpo })
    };
}

function resetEmergencyFormAfterSave() {
    const form = getElement('emergency-form');
    form?.reset();
    resetEmergencyFormFeedback();
    setLocationOnMap(4.5349, -75.6757);
}

async function findEmergencyById(emergencyId) {
    const emergencies = await getVisibleEmergencies();
    return emergencies.find(item => item.id === emergencyId) || null;
}

function canViewEmergency(emergency) {
    if (!state.currentUser || !emergency) {
        return false;
    }

    if (isGovernmentSupervisor()) {
        return true;
    }

    return emergency.usuario === state.currentUser.username && emergency.cuerpo === state.currentUser.cuerpo;
}

function canManageEmergency(emergency) {
    if (!state.currentUser || !emergency) {
        return false;
    }

    return emergency.usuario === state.currentUser.username && emergency.cuerpo === state.currentUser.cuerpo;
}

async function openEmergencyEditor(emergencyId) {
    const emergency = await findEmergencyById(emergencyId);

    if (!emergency || !canManageEmergency(emergency)) {
        showMessage('error', 'No tienes permisos para editar esta emergencia.');
        return;
    }

    setModalValue('emergencia-id', String(emergency.id));
    getElement('emergencia-id').dataset.ownerKey = emergency.ownerKey || getEmergencyStorageKey(emergency);
    setModalValue('modal-fecha', emergency.fecha);
    setModalValue('modal-hora', emergency.hora);
    setModalValue('modal-departamento', emergency.departamento);
    refreshMunicipalityOptions('modal-departamento', 'modal-municipio', 'modal-municipios-list');
    setModalValue('modal-municipio', emergency.municipio);
    setModalValue('modal-tipo-incidente', emergency.tipoIncidente);
    setModalValue('modal-entidad-apoyo', emergency.entidadApoyo);
    setModalValue('modal-nombre-atendio', emergency.nombreAtendio);
    setModalValue('modal-rango-atendio', emergency.rangoAtendio);
    setModalValue('modal-nombre-paciente', emergency.nombrePaciente);
    setModalValue('modal-identificacion-paciente', emergency.identificacionPaciente);
    setModalValue('modal-edad', emergency.edad);
    setModalValue('modal-sexo', emergency.sexo);
    setModalValue('modal-direccion', emergency.direccion);
    setModalValue('modal-telefono', emergency.telefono);
    setModalValue('modal-codigo-emergencia', emergency.codigoEmergencia);
    setModalValue('modal-observaciones', emergency.observaciones);
    setText('modal-title', `Editar ${emergency.codigoEmergencia}`);

    const modal = getElement('emergencia-modal');
    if (modal) {
        modal.style.display = 'flex';
    }
}

function closeModal() {
    const modal = getElement('emergencia-modal');
    const form = getElement('emergencia-form');
    const hiddenId = getElement('emergencia-id');

    form?.reset();
    if (hiddenId) {
        hiddenId.value = '';
        delete hiddenId.dataset.ownerKey;
    }

    if (modal) {
        modal.style.display = 'none';
    }
}

async function downloadEmergencyPdf(emergencyId) {
    const emergency = await findEmergencyById(emergencyId);

    if (!emergency || !canViewEmergency(emergency)) {
        showMessage('error', 'No tienes permisos para descargar esta emergencia.');
        return;
    }

    const jsPdfLibrary = window.jspdf?.jsPDF;
    if (!jsPdfLibrary) {
        showMessage('error', 'La libreria de PDF no esta disponible.');
        return;
    }

    const doc = new jsPdfLibrary({ unit: 'mm', format: 'a4' });
    const rows = [
        ['Codigo', emergency.codigoEmergencia],
        ['Fecha', emergency.fecha],
        ['Hora', emergency.hora],
        ['Municipio', emergency.municipio],
        ['Departamento', emergency.departamento],
        ['Tipo de incidente', formatIncidentType(emergency.tipoIncidente)],
        ['Entidad de apoyo', emergency.entidadApoyo || '-'],
        ['Atendio', emergency.nombreAtendio || '-'],
        ['Rango', emergency.rangoAtendio || '-'],
        ['Paciente', emergency.nombrePaciente || '-'],
        ['Identificacion', emergency.identificacionPaciente || '-'],
        ['Telefono', emergency.telefono || '-'],
        ['Direccion', emergency.direccion || '-'],
        ['Afectados', String(emergency.totalAfectados || 0)],
        ['Coordenadas', formatCoordinates(emergency.latitud, emergency.longitud)],
        ['Registrado por', `${emergency.creadoPor || emergency.usuario} | ${formatCuerpo(emergency.cuerpo)}`]
    ];

    let y = 18;
    doc.setFillColor(0, 51, 102);
    doc.rect(0, 0, 210, 24, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text('Reporte de Emergencia', 14, 15);
    doc.setFontSize(10);
    doc.text('Sistema de Gestion de Emergencias - Bomberos Colombia', 14, 21);

    doc.setTextColor(33, 37, 41);
    y = 34;
    rows.forEach(([label, value]) => {
        doc.setFont('helvetica', 'bold');
        doc.text(`${label}:`, 14, y);
        doc.setFont('helvetica', 'normal');
        const lines = doc.splitTextToSize(String(value || '-'), 125);
        doc.text(lines, 58, y);
        y += Math.max(7, lines.length * 5);
    });

    doc.setFont('helvetica', 'bold');
    doc.text('Observaciones:', 14, y + 4);
    doc.setFont('helvetica', 'normal');
    const notes = doc.splitTextToSize(emergency.observaciones || 'Sin observaciones registradas.', 180);
    doc.text(notes, 14, y + 10);

    doc.save(`${emergency.codigoEmergencia}.pdf`);
    registerAudit('pdf', `PDF descargado para ${emergency.codigoEmergencia}`);
    showSystemStatus('PDF generado correctamente');
}

function showFormFeedback(message) {
    const feedback = getElement('form-feedback');
    if (!feedback) {
        return;
    }

    feedback.hidden = false;
    feedback.textContent = message;
}

function resetEmergencyFormFeedback() {
    const feedback = getElement('form-feedback');
    if (!feedback) {
        return;
    }

    feedback.hidden = true;
    feedback.textContent = '';
}

async function updateDashboardStats() {
    const emergencies = await getVisibleEmergencies();
    const today = new Date().toISOString().slice(0, 10);
    const geolocated = emergencies.filter(item => Number.isFinite(item.latitud) && Number.isFinite(item.longitud));
    const latest = emergencies[0];
    const incidentTypes = new Set(emergencies.map(item => item.tipoIncidente).filter(Boolean));
    const incidentsToday = emergencies.filter(item => item.fecha === today);

    setText('stat-total', emergencies.length);
    setText('stat-today', incidentsToday.length);
    setText('stat-geolocated', geolocated.length);
    setText('stat-last', latest ? latest.codigoEmergencia : 'Sin datos');
    setText('active-emergencies', emergencies.length);
    setText('emergencies-today', incidentsToday.length);
    setText('with-coords', geolocated.length);
    setText('incident-types', incidentTypes.size);

    renderIncidentsList(emergencies);
    renderAuditLog();
    refreshControlMap(emergencies);
}

function renderIncidentsList(emergencies) {
    const container = getElement('incidents-list');
    const selectedType = getElement('incident-type-filter')?.value || '';

    if (!container) {
        return;
    }

    const visibleEmergencies = selectedType
        ? emergencies.filter(emergency => emergency.tipoIncidente === selectedType)
        : emergencies;

    if (visibleEmergencies.length === 0) {
        container.innerHTML = '<div class="empty-state"><p>Sin emergencias registradas.</p></div>';
        return;
    }

    container.innerHTML = visibleEmergencies.slice(0, 8).map(emergency => `
        <article class="incident-card">
            <div class="incident-card-header">
                <span class="incident-card-type">${escapeHtml(formatIncidentType(emergency.tipoIncidente))}</span>
                <span class="incident-card-time">${escapeHtml(emergency.fecha)} ${escapeHtml(emergency.hora)}</span>
            </div>
            <strong>${escapeHtml(emergency.codigoEmergencia)}</strong>
            <p>${escapeHtml(emergency.municipio)}, ${escapeHtml(emergency.departamento)}</p>
        </article>
    `).join('');
}

function setText(id, value) {
    const element = getElement(id);
    if (element) {
        element.textContent = String(value);
    }
}

function renderAuditLog() {
    const container = getElement('audit-log');
    if (!container) {
        return;
    }

    const entries = getAuditEntries()
        .sort((left, right) => new Date(right.timestamp) - new Date(left.timestamp))
        .slice(0, 10);

    if (entries.length === 0) {
        container.innerHTML = '<div class="audit-entry-placeholder">Sin actividades registradas</div>';
        return;
    }

    container.innerHTML = entries.map(entry => `
        <article class="audit-entry">
            <div class="audit-entry__top">
                <strong>${escapeHtml(entry.action.toUpperCase())}</strong>
                <time>${escapeHtml(formatChatDate(entry.timestamp))}</time>
            </div>
            <p>${escapeHtml(entry.description)}</p>
            <span>${escapeHtml(entry.user)}</span>
        </article>
    `).join('');
}

function sendChatMessage() {
    const input = getElement('chat-input');
    const text = input?.value.trim();

    if (!input || !text || !state.currentUser) {
        return;
    }

    const messages = getChatMessages();
    messages.push({
        id: createId(),
        room: state.activeChatRoom,
        body: state.currentUser.cuerpo,
        user: state.currentUser.nombre,
        username: state.currentUser.username,
        text,
        createdAt: new Date().toISOString()
    });

    saveChatMessages(messages);
    registerAudit('chat', `Mensaje enviado al chat ${state.activeChatRoom}`);
    input.value = '';
    initializeMessaging();
}

function getChatRoomsMarkup() {
    return getAvailableChatRooms().map(room => {
        const label = BODY_LABELS[room];
        const unreadCount = getUnreadChatCount(room);
        const isActive = room === state.activeChatRoom;
        const roomMeta = getChatRoomMeta(room);

        return `
            <button type="button" class="chat-room-item ${isActive ? 'active' : ''}" data-chat-room="${room}">
                <span class="chat-room-item__name">${label}</span>
                <span class="chat-room-item__meta">${roomMeta}</span>
                <span class="chat-room-item__count">${unreadCount}</span>
            </button>
        `;
    }).join('');
}

function getChatRoomMeta(room) {
    if (!state.currentUser) {
        return 'Canal operativo';
    }

    if (room === ADMIN_COORDINATION_ROOM) {
        return 'Cuerpos y administrador';
    }

    if (room === state.currentUser.cuerpo) {
        return 'Tu cuerpo conectado';
    }

    if (isGovernmentSupervisor()) {
        return 'Supervision directa';
    }

    return 'Coordinacion interinstitucional';
}

function getChatMessagesMarkup(room) {
    const messages = getChatMessages()
        .filter(message => message.room === room)
        .sort((left, right) => new Date(left.createdAt) - new Date(right.createdAt));

    if (messages.length === 0) {
        return `
            <div class="chat-empty-state">
                <div class="placeholder-icon">💬</div>
                <h3>Sin mensajes todavía</h3>
                <p>El canal ${formatCuerpo(room)} aun no tiene conversaciones registradas.</p>
            </div>
        `;
    }

    return messages.map(message => {
        const ownMessage = message.username === state.currentUser.username && message.body === state.currentUser.cuerpo;

        return `
            <article class="chat-bubble ${ownMessage ? 'chat-bubble--own' : ''}">
                <div class="chat-bubble__meta">
                    <strong>${message.user}</strong>
                    <span>${formatCuerpo(message.body)}</span>
                    <time>${formatChatDate(message.createdAt)}</time>
                </div>
                <p>${escapeHtml(message.text).replace(/\n/g, '<br>')}</p>
            </article>
        `;
    }).join('');
}

function getUnreadChatCount(room) {
    return getChatMessages().filter(message => message.room === room).length;
}

function scrollChatToBottom() {
    const container = getElement('chat-messages');
    if (container) {
        container.scrollTop = container.scrollHeight;
    }
}

function getAuditEntries() {
    try {
        const raw = localStorage.getItem(STORAGE_KEYS.audit);
        return raw ? JSON.parse(raw) : [];
    } catch (error) {
        console.warn('No fue posible leer la auditoria:', error);
        return [];
    }
}

function normalizeUsername(value) {
    return String(value).trim().toLowerCase();
}

function getEmergencyStorageKey(user) {
    const username = normalizeUsername(user?.username || '');
    const cuerpo = String(user?.cuerpo || '').trim().toUpperCase();
    return `${STORAGE_KEYS.emergencies}|${cuerpo}|${username}`;
}

function formatCuerpo(value) {
    return BODY_LABELS[value] || value;
}

function formatChatDate(value) {
    return new Date(value).toLocaleString('es-CO', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
}

function escapeHtml(value) {
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function formatIncidentType(value) {
    return String(value || '')
        .split('-')
        .map(word => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');
}

function generateEmergencyCode(dateValue) {
    const compactDate = String(dateValue || new Date().toISOString().slice(0, 10)).replaceAll('-', '');
    return `EMRG-${compactDate}-${Math.floor(Math.random() * 900 + 100)}`;
}

function formatCoordinates(latitude, longitude) {
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        return 'Sin coordenadas';
    }

    return `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`;
}

function mapRemoteEmergencyToLocal(item) {
    return {
        id: Number(item.id),
        fecha: item.fecha || '',
        hora: item.hora || '',
        municipio: item.municipio || '',
        tipoIncidente: item.tipo_incidente || item.tipoIncidente || '',
        entidadApoyo: item.entidad_apoyo || item.entidadApoyo || '',
        nombreAtendio: item.nombre_atendio || item.nombreAtendio || '',
        rangoAtendio: item.rango_atendio || item.rangoAtendio || '',
        nombrePaciente: item.nombre_paciente || item.nombrePaciente || '',
        identificacionPaciente: item.identificacion_paciente || item.identificacionPaciente || '',
        edad: item.edad || '',
        sexo: item.sexo || '',
        barrioVereda: item.barrio_vereda || item.barrioVereda || '',
        direccion: item.direccion || '',
        latitud: item.latitud !== null ? Number(item.latitud) : null,
        longitud: item.longitud !== null ? Number(item.longitud) : null,
        telefono: item.telefono || '',
        totalAfectados: Number(item.total_afectados || item.totalAfectados || 0),
        perdidas: item.perdidas || '',
        unidades: item.unidades || '',
        vehiculos: item.vehiculos || '',
        departamento: item.departamento || '',
        codigoEmergencia: item.codigo_emergencia || item.codigoEmergencia || '',
        observaciones: item.observaciones || '',
        cuerpo: item.cuerpo || '',
        usuario: item.usuario || '',
        createdAt: item.fecha_creacion || item.createdAt || '',
        updatedAt: item.fecha_actualizacion || item.updatedAt || '',
        ownerKey: getEmergencyStorageKey({ username: item.usuario || '', cuerpo: item.cuerpo || '' })
    };
}

async function readAdminUsers() {
    try {
        const response = await apiRequest(`${API_ENDPOINTS.admin}?action=usuarios`);
        return Array.isArray(response.usuarios) ? response.usuarios.map(mapRemoteUserToLocal) : [];
    } catch (error) {
        console.warn('Usuarios admin no disponibles en web, se usara almacenamiento local:', error);
        return getUsers().map(mapLocalUserToAdminUser);
    }
}

async function readAdminAuditEntries() {
    try {
        const response = await apiRequest(`${API_ENDPOINTS.admin}?action=auditoria`);
        return Array.isArray(response.auditoria) ? response.auditoria.map(mapRemoteAuditEntryToLocal) : [];
    } catch (error) {
        console.warn('Auditoria admin no disponible en web, se usara almacenamiento local:', error);
        return getAuditEntries().map(mapLocalAuditEntryToAdminAudit);
    }
}

function mapRemoteUserToLocal(item) {
    return {
        id: Number(item.id),
        username: item.usuario || '',
        nombre: item.nombre_completo || '',
        rango: item.rango || '',
        cuerpo: item.cuerpo || '',
        role: item.cuerpo === 'SECRETARIA_GOBIERNO' ? 'admin' : 'user',
        activo: item.activo === true || Number(item.activo) === 1,
        createdAt: item.fecha_registro || '',
        ultimoAcceso: item.ultimo_acceso || ''
    };
}

function mapLocalUserToAdminUser(item) {
    return {
        id: Number(item.id || 0),
        username: item.username || '',
        nombre: item.nombre || '',
        rango: item.rango || '',
        cuerpo: item.cuerpo || '',
        role: item.role || (item.cuerpo === 'SECRETARIA_GOBIERNO' ? 'admin' : 'user'),
        activo: item.activo !== false,
        createdAt: item.createdAt || '',
        ultimoAcceso: item.ultimoAcceso || ''
    };
}

function mapRemoteAuditEntryToLocal(item) {
    const action = String(item.accion || '').toLowerCase();
    const entity = item.entidad || 'sistema';
    const entityId = item.entidad_id ? ` #${item.entidad_id}` : '';

    return {
        id: Number(item.id),
        action,
        user: item.usuario_id ? `usuario_${item.usuario_id}` : 'sistema',
        description: `${String(item.accion || '').toUpperCase()} en ${entity}${entityId}`,
        timestamp: item.fecha_accion || new Date().toISOString(),
        ipAddress: item.ip_address || ''
    };
}

function mapLocalAuditEntryToAdminAudit(item) {
    return {
        id: Number(item.id || 0),
        action: String(item.action || '').toLowerCase(),
        user: item.user || 'sistema',
        description: item.description || '-',
        timestamp: item.timestamp || new Date().toISOString(),
        ipAddress: item.ipAddress || ''
    };
}

function setModalValue(id, value) {
    const element = getElement(id);
    if (element) {
        element.value = value || '';
    }
}

function sortEmergenciesByDate(left, right) {
    const leftDate = new Date(`${left.fecha}T${left.hora || '00:00'}`).getTime();
    const rightDate = new Date(`${right.fecha}T${right.hora || '00:00'}`).getTime();
    return rightDate - leftDate;
}

function showSystemStatus(message) {
    const status = getElement('system-status');
    if (status) {
        status.textContent = message;
    }
}

function exposeAppApi() {
    window.bomberosApp = {
        readAllEmergencies: getVisibleEmergencies,
        saveEmergencies,
        importBackupData,
        loadRecords,
        showSection: sectionName => {
            const target = sectionName === 'records' ? 'records-section' : 'emergency-form-section';
            showSection(target);
        },
        updateSystemStatus: showSystemStatus
    };
}

function createId() {
    return Date.now() + Math.floor(Math.random() * 1000);
}

function createToken() {
    return `session_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function setLocationOnMap(latitude, longitude, centerMap = true) {
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        return;
    }

    updateCoordinateInputs(latitude, longitude);

    if (!state.locationMap || !state.locationMarker) {
        return;
    }

    state.locationMarker.setLatLng([latitude, longitude]);
    centerLocationMap(latitude, longitude, centerMap);
}

function initializeControlMap() {
    const mapContainer = getElement('control-map-container');

    if (!mapContainer || typeof L === 'undefined' || state.controlMap) {
        return;
    }

    state.controlMap = L.map(mapContainer, {
        zoomControl: true
    }).setView([4.5349, -75.6757], 10);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap'
    }).addTo(state.controlMap);

    state.controlMarkersLayer = L.layerGroup().addTo(state.controlMap);

    window.setTimeout(() => {
        state.controlMap?.invalidateSize();
    }, 250);
}

function refreshControlMap(emergencies) {
    if (!state.controlMap || !state.controlMarkersLayer) {
        return;
    }

    state.controlMarkersLayer.clearLayers();

    const geolocatedEmergencies = emergencies.filter(item =>
        Number.isFinite(item.latitud) && Number.isFinite(item.longitud)
    );

    if (geolocatedEmergencies.length === 0) {
        state.controlMap.setView([4.5349, -75.6757], 10);
        return;
    }

    const bounds = [];

    geolocatedEmergencies.forEach(emergency => {
        const point = [emergency.latitud, emergency.longitud];
        bounds.push(point);

        L.marker(point)
            .bindPopup(`
                <strong>${escapeHtml(emergency.codigoEmergencia)}</strong><br>
                ${escapeHtml(formatIncidentType(emergency.tipoIncidente))}<br>
                ${escapeHtml(emergency.municipio)}, ${escapeHtml(emergency.departamento)}
            `)
            .addTo(state.controlMarkersLayer);
    });

    if (bounds.length === 1) {
        state.controlMap.setView(bounds[0], 13);
        return;
    }

    state.controlMap.fitBounds(bounds, { padding: [20, 20] });
}

function updateCoordinateInputs(latitude, longitude) {
    const latitudeInput = getElement('latitud');
    const longitudeInput = getElement('longitud');

    if (latitudeInput) {
        latitudeInput.value = latitude.toFixed(6);
    }

    if (longitudeInput) {
        longitudeInput.value = longitude.toFixed(6);
    }
}

function centerLocationMap(latitude, longitude, animate = true) {
    if (!state.locationMap) {
        return;
    }

    state.locationMap.setView([latitude, longitude], 16, { animate });
}

async function exportEmergenciesCsv({ monthlyOnly = false } = {}) {
    if (!state.currentUser) {
        showMessage('error', 'Debes iniciar sesion para exportar informacion.');
        return;
    }

    const allEmergencies = await getVisibleEmergencies();
    const targetMonth = new Date().toISOString().slice(0, 7);
    const emergencies = monthlyOnly
        ? allEmergencies.filter(item => String(item.fecha).startsWith(targetMonth))
        : allEmergencies;

    if (emergencies.length === 0) {
        showSystemStatus(monthlyOnly ? 'No hay registros del mes actual para exportar' : 'No hay registros para exportar');
        return;
    }

    const headers = [
        'Codigo',
        'Fecha',
        'Hora',
        'Municipio',
        'Departamento',
        'Tipo',
        'Paciente',
        'Afectados',
        'Cuerpo',
        'Usuario'
    ];

    const rows = emergencies.map(item => [
        item.codigoEmergencia,
        item.fecha,
        item.hora,
        item.municipio,
        item.departamento,
        formatIncidentType(item.tipoIncidente),
        item.nombrePaciente || '',
        item.totalAfectados || 0,
        formatCuerpo(item.cuerpo),
        item.usuario
    ]);

    const csvContent = [headers, ...rows]
        .map(row => row.map(value => `"${String(value ?? '').replace(/"/g, '""')}"`).join(','))
        .join('\n');

    const dateLabel = new Date().toISOString().slice(0, 10);
    const fileName = monthlyOnly
        ? `reporte_mensual_bomberos_${dateLabel}.csv`
        : `emergencias_bomberos_${dateLabel}.csv`;

    downloadFile(new Blob([`\uFEFF${csvContent}`], { type: 'text/csv;charset=utf-8;' }), fileName);
    registerAudit('export', monthlyOnly ? 'Reporte mensual exportado en CSV' : 'Registros exportados en CSV');
    showSystemStatus(monthlyOnly ? 'Reporte mensual exportado' : 'Registros exportados correctamente');
}

async function importEmergenciesFromSpreadsheet() {
    if (!state.currentUser) {
        showMessage('error', 'Debes iniciar sesion para importar informacion.');
        return;
    }

    if (isGovernmentSupervisor()) {
        showMessage('error', 'Secretaria de Gobierno no puede importar emergencias.');
        return;
    }

    if (typeof window.XLSX === 'undefined') {
        showMessage('error', 'La libreria para importar Excel no esta disponible.');
        return;
    }

    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.xlsx,.xls,.csv';
    fileInput.style.display = 'none';

    fileInput.addEventListener('change', async event => {
        const [file] = event.target.files || [];
        if (!file) {
            fileInput.remove();
            return;
        }

        try {
            showMessage('loading');
            const buffer = await file.arrayBuffer();
            const workbook = window.XLSX.read(buffer, { type: 'array' });
            const firstSheetName = workbook.SheetNames[0];
            const worksheet = workbook.Sheets[firstSheetName];
            const rows = window.XLSX.utils.sheet_to_json(worksheet, { defval: '', raw: false });

            if (!Array.isArray(rows) || rows.length === 0) {
                showMessage('error', 'El archivo no contiene filas para importar.');
                return;
            }

            const importedEmergencies = rows
                .map(row => mapSpreadsheetRowToEmergency(row))
                .filter(Boolean);

            if (importedEmergencies.length === 0) {
                showMessage('error', 'No se encontraron registros validos en el archivo.');
                return;
            }

            await persistImportedEmergencies(importedEmergencies);
            await loadRecords();
            await updateDashboardStats();
            registerAudit('import', `Se importaron ${importedEmergencies.length} emergencias desde Excel`);
            showMessage('success', `Importacion completada: ${importedEmergencies.length} registros cargados.`);
            showSystemStatus(`Excel importado: ${importedEmergencies.length} registros`);
        } catch (error) {
            console.error('No fue posible importar el archivo de Excel:', error);
            showMessage('error', 'No fue posible importar el archivo. Verifica el formato de columnas.');
        } finally {
            fileInput.remove();
        }
    });

    document.body.appendChild(fileInput);
    fileInput.click();
}

function mapSpreadsheetRowToEmergency(row) {
    const fecha = normalizeImportedDate(getSpreadsheetValue(row, ['fecha', 'fecha de atencion']));
    const hora = normalizeImportedTime(getSpreadsheetValue(row, ['hora']));
    const municipio = String(getSpreadsheetValue(row, ['municipio', 'ciudad']) || '').trim();
    const tipoIncidente = normalizeImportedIncidentType(getSpreadsheetValue(row, ['tipo de incidente', 'tipo incidente', 'tipo', 'tipo_incidente']));
    const departamentoOriginal = String(getSpreadsheetValue(row, ['departamento', 'depto']) || '').trim();
    const departamento = departamentoOriginal || inferDepartmentByMunicipality(municipio);

    if (!fecha || !hora || !municipio || !tipoIncidente || !departamento) {
        return null;
    }

    const latitude = parseNullableNumber(getSpreadsheetValue(row, ['latitud', 'latitude']));
    const longitude = parseNullableNumber(getSpreadsheetValue(row, ['longitud', 'longitude']));

    return {
        id: createId(),
        fecha,
        hora,
        municipio,
        tipoIncidente,
        entidadApoyo: String(getSpreadsheetValue(row, ['entidad de apoyo', 'entidad apoyo', 'entidad_apoyo']) || '').trim(),
        nombreAtendio: String(getSpreadsheetValue(row, ['nombre del que atiende', 'nombre atendio', 'nombre_atendio']) || '').trim(),
        rangoAtendio: String(getSpreadsheetValue(row, ['rango', 'rango atiende', 'rango_atendio']) || '').trim(),
        nombrePaciente: String(getSpreadsheetValue(row, ['nombre del paciente', 'nombre paciente', 'paciente', 'nombre_paciente']) || '').trim(),
        identificacionPaciente: String(getSpreadsheetValue(row, ['identificacion', 'identificacion del paciente', 'identificacion_paciente']) || '').trim(),
        edad: String(getSpreadsheetValue(row, ['edad']) || '').trim(),
        sexo: String(getSpreadsheetValue(row, ['sexo', 'genero']) || '').trim().toLowerCase(),
        barrioVereda: String(getSpreadsheetValue(row, ['barrio o vereda', 'barrio/vereda', 'barrio_vereda']) || '').trim(),
        direccion: String(getSpreadsheetValue(row, ['direccion']) || '').trim(),
        latitud: latitude,
        longitud: longitude,
        telefono: String(getSpreadsheetValue(row, ['telefono', 'teléfono']) || '').trim(),
        totalAfectados: parseNullableNumber(getSpreadsheetValue(row, ['total de afectados', 'total afectados', 'afectados', 'total_afectados'])) || 0,
        perdidas: String(getSpreadsheetValue(row, ['perdidas', 'pérdidas']) || '').trim(),
        unidades: String(getSpreadsheetValue(row, ['unidades']) || '').trim(),
        departamento,
        codigoEmergencia: String(getSpreadsheetValue(row, ['codigo', 'codigo de emergencia', 'codigo_emergencia']) || '').trim() || generateEmergencyCode(fecha),
        vehiculos: String(getSpreadsheetValue(row, ['vehiculos', 'vehículos']) || '').trim(),
        observaciones: String(getSpreadsheetValue(row, ['observaciones', 'descripcion', 'descripción']) || '').trim(),
        cuerpo: state.currentUser.cuerpo,
        usuario: state.currentUser.username,
        creadoPor: state.currentUser.nombre,
        createdAt: new Date().toISOString(),
        ownerKey: getEmergencyStorageKey(state.currentUser)
    };
}

function getSpreadsheetValue(row, aliases) {
    const normalizedRow = new Map(
        Object.entries(row || {}).map(([key, value]) => [normalizeCatalogText(key), value])
    );

    for (const alias of aliases) {
        const normalizedAlias = normalizeCatalogText(alias);
        if (normalizedRow.has(normalizedAlias)) {
            return normalizedRow.get(normalizedAlias);
        }
    }

    return '';
}

function normalizeImportedDate(value) {
    const rawValue = String(value || '').trim();
    if (!rawValue) {
        return '';
    }

    if (/^\d{4}-\d{2}-\d{2}$/.test(rawValue)) {
        return rawValue;
    }

    const match = rawValue.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/);
    if (match) {
        const day = match[1].padStart(2, '0');
        const month = match[2].padStart(2, '0');
        const year = match[3].length === 2 ? `20${match[3]}` : match[3];
        return `${year}-${month}-${day}`;
    }

    const parsed = new Date(rawValue);
    if (Number.isNaN(parsed.getTime())) {
        return '';
    }

    return parsed.toISOString().slice(0, 10);
}

function normalizeImportedTime(value) {
    const rawValue = String(value || '').trim();
    if (!rawValue) {
        return '';
    }

    const match = rawValue.match(/^(\d{1,2}):(\d{2})/);
    if (match) {
        return `${match[1].padStart(2, '0')}:${match[2]}`;
    }

    const parsed = new Date(`1970-01-01T${rawValue}`);
    if (Number.isNaN(parsed.getTime())) {
        return '';
    }

    return `${String(parsed.getHours()).padStart(2, '0')}:${String(parsed.getMinutes()).padStart(2, '0')}`;
}

function normalizeImportedIncidentType(value) {
    const normalized = normalizeCatalogText(value).replace(/\s+/g, '-');
    const allowedTypes = new Set([
        'incendio',
        'explosion',
        'inspeccion',
        'despeje-vial',
        'control-hidrocarburos',
        'control-abejas',
        'accidente-transito',
        'atencion-paciente',
        'rescate',
        'fuga',
        'derrame',
        'deslizamiento',
        'desfile',
        'simulacro',
        'suministro-agua',
        'entrega-ayudas',
        'censo',
        'otro'
    ]);

    return allowedTypes.has(normalized) ? normalized : (normalized ? 'otro' : '');
}

function inferDepartmentByMunicipality(municipality) {
    const matches = state.municipalityLookup.get(normalizeCatalogText(municipality)) || [];
    return matches.length === 1 ? matches[0] : '';
}

function parseNullableNumber(value) {
    const normalized = String(value ?? '').replace(',', '.').trim();
    if (!normalized) {
        return null;
    }

    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : null;
}

function downloadAuditLog(format) {
    const entries = getAuditEntries().sort((left, right) => new Date(right.timestamp) - new Date(left.timestamp));

    if (entries.length === 0) {
        showSystemStatus('No hay auditoria disponible para descargar');
        return;
    }

    const dateLabel = new Date().toISOString().slice(0, 10);

    if (format === 'json') {
        downloadFile(
            new Blob([JSON.stringify(entries, null, 2)], { type: 'application/json' }),
            `auditoria_bomberos_${dateLabel}.json`
        );
    } else {
        const headers = ['Fecha', 'Accion', 'Usuario', 'Descripcion'];
        const rows = entries.map(entry => [
            formatChatDate(entry.timestamp),
            entry.action,
            entry.user,
            entry.description
        ]);
        const csvContent = [headers, ...rows]
            .map(row => row.map(value => `"${String(value ?? '').replace(/"/g, '""')}"`).join(','))
            .join('\n');

        downloadFile(
            new Blob([`\uFEFF${csvContent}`], { type: 'text/csv;charset=utf-8;' }),
            `auditoria_bomberos_${dateLabel}.csv`
        );
    }

    showSystemStatus(`Auditoria descargada en formato ${format.toUpperCase()}`);
}

function downloadFile(blob, fileName) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(link.href);
}

async function importBackupData(emergencies) {
    if (isGovernmentSupervisor()) {
        throw new Error('Secretaria de Gobierno no puede importar emergencias.');
    }

    if (!Array.isArray(emergencies) || emergencies.length === 0) {
        return;
    }

    await persistImportedEmergencies(emergencies);

    await loadRecords();
    await updateDashboardStats();
}

async function persistImportedEmergencies(emergencies) {
    if (!state.currentUser) {
        throw new Error('No existe una sesion activa para importar emergencias.');
    }

    const normalizedEmergencies = (emergencies || [])
        .map(item => ({
            ...item,
            cuerpo: state.currentUser.cuerpo,
            usuario: state.currentUser.username,
            creadoPor: state.currentUser.nombre,
            ownerKey: getEmergencyStorageKey(state.currentUser)
        }))
        .filter(item => item.fecha && item.hora && item.municipio && item.tipoIncidente && item.departamento);

    if (normalizedEmergencies.length === 0) {
        return;
    }

    let syncedCount = 0;

    try {
        for (const emergency of normalizedEmergencies) {
            await apiRequest(API_ENDPOINTS.emergencies, {
                method: 'POST',
                body: emergency
            });
            syncedCount += 1;
        }

        const refreshedEmergencies = await readUserEmergencies(state.currentUser);
        await saveUserEmergencies(state.currentUser, refreshedEmergencies);
        return;
    } catch (error) {
        console.warn('No fue posible sincronizar la importacion con la web, se guardara localmente:', error);
        throw error;
    }
}

async function toggleFullscreen() {
    try {
        if (!document.fullscreenEnabled) {
            alert('Tu navegador no permite pantalla completa en este contexto.');
            return;
        }

        if (document.fullscreenElement) {
            await document.exitFullscreen();
            return;
        }

        await document.documentElement.requestFullscreen();
    } catch (error) {
        console.error('No fue posible cambiar a pantalla completa:', error);
        alert('No se pudo activar la pantalla completa.');
    } finally {
        syncFullscreenUi();
    }
}

function syncFullscreenUi() {
    const fullscreenButton = getElement('fullscreen-btn');
    const isFullscreen = Boolean(document.fullscreenElement);

    document.body.classList.toggle('is-fullscreen', isFullscreen);

    if (fullscreenButton) {
        fullscreenButton.textContent = isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa';
        fullscreenButton.setAttribute(
            'aria-label',
            isFullscreen ? 'Salir de pantalla completa' : 'Activar pantalla completa'
        );
    }
}

function isHashedPassword(value) {
    return typeof value === 'string' && value.startsWith('sha256:');
}

async function verifyPassword(plainPassword, storedPassword) {
    if (!isHashedPassword(storedPassword)) {
        return plainPassword === storedPassword;
    }

    return storedPassword === await hashPassword(plainPassword);
}

async function hashPassword(value) {
    if (!window.crypto?.subtle) {
        return `fallback:${basicHash(value)}`;
    }

    const data = new TextEncoder().encode(value);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const hashHex = hashArray.map(byte => byte.toString(16).padStart(2, '0')).join('');
    return `sha256:${hashHex}`;
}

function basicHash(value) {
    let hash = 0;

    for (let index = 0; index < value.length; index += 1) {
        hash = (hash << 5) - hash + value.charCodeAt(index);
        hash |= 0;
    }

    return Math.abs(hash).toString(16);
}
