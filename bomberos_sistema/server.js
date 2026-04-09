const express = require('express');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const path = require('path');
require('dotenv').config();

const app = express();
const PORT = Number(process.env.PORT || 3000);
const JWT_SECRET = process.env.JWT_SECRET || 'sistema_bomberos_colombia_2026_seguro';
const SYNC_ACCESS_KEY = String(process.env.SYNC_ACCESS_KEY || '').trim();
const PASSWORD_MIN_LENGTH = Number(process.env.PASSWORD_MIN_LENGTH || 6);
const SYSTEM_DEFAULT_PASSWORD = process.env.SYSTEM_DEFAULT_PASSWORD || 'Bomberos123!';
const LEGACY_SEED_PASSWORD_HASH = '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi';
const ALLOWED_BODIES = [
    'BENEMERITO',
    'FUNDADORES',
    'PUEBLO_TAPAO',
    'DEFENSA_CIVIL_COLOMBIANA',
    'CRUZ_ROJA_MONTENEGRO',
    'SECRETARIA_GOBIERNO'
];

const INSTITUTIONAL_USERS = [
    {
        usuario: 'secretario.gobierno',
        nombre_completo: 'Secretario de Gobierno',
        rango: 'Supervisor General',
        cuerpo: 'SECRETARIA_GOBIERNO',
        activo: true
    },
    {
        usuario: 'benemerito@bomberos.com',
        nombre_completo: 'Comandante Benemerito',
        rango: 'Comandante',
        cuerpo: 'BENEMERITO',
        activo: true
    },
    {
        usuario: 'fundadores@bomberos.com',
        nombre_completo: 'Comandante Fundadores',
        rango: 'Comandante',
        cuerpo: 'FUNDADORES',
        activo: true
    },
    {
        usuario: 'tapao@bomberos.com',
        nombre_completo: 'Comandante Pueblo Tapao',
        rango: 'Comandante',
        cuerpo: 'PUEBLO_TAPAO',
        activo: true
    },
    {
        usuario: 'defensa_civil_colombiana@bomberos.com',
        nombre_completo: 'Comandante Defensa Civil Colombiana',
        rango: 'Comandante',
        cuerpo: 'DEFENSA_CIVIL_COLOMBIANA',
        activo: true
    },
    {
        usuario: 'cruz_roja_montenegro@bomberos.com',
        nombre_completo: 'Comandante Cruz Roja Montenegro',
        rango: 'Comandante',
        cuerpo: 'CRUZ_ROJA_MONTENEGRO',
        activo: true
    }
];

const dbConfig = {
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASS || '',
    database: process.env.DB_NAME || 'bomberos_sistema',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
};

let pool = null;

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100
});
app.use(['/api', '/backend'], limiter);

function asyncHandler(handler) {
    return (req, res, next) => {
        Promise.resolve(handler(req, res, next)).catch(next);
    };
}

function sanitizeText(value) {
    return String(value ?? '').trim();
}

function sanitizeNullableText(value) {
    const text = sanitizeText(value);
    return text === '' ? null : text;
}

function sanitizeNullableInt(value) {
    if (value === null || value === undefined || value === '') {
        return null;
    }
    return Number.isFinite(Number(value)) ? Number.parseInt(value, 10) : null;
}

function sanitizeNullableFloat(value) {
    if (value === null || value === undefined || value === '') {
        return null;
    }
    return Number.isFinite(Number(value)) ? Number.parseFloat(value) : null;
}

function isAdmin(user) {
    return user?.cuerpo === 'SECRETARIA_GOBIERNO';
}

function normalizeBcryptHash(hash) {
    return typeof hash === 'string' ? hash.replace(/^\$2y\$/, '$2a$') : '';
}

async function comparePassword(plainText, hash) {
    if (!hash) {
        return false;
    }
    return bcrypt.compare(plainText, normalizeBcryptHash(hash));
}

function buildToken(user) {
    return jwt.sign(
        {
            id: user.id,
            usuario: user.usuario,
            cuerpo: user.cuerpo,
            rol: isAdmin(user) ? 'admin' : 'user'
        },
        JWT_SECRET,
        { expiresIn: '24h' }
    );
}

function getRequestIp(req) {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.trim()) {
        return forwarded.split(',')[0].trim();
    }
    return req.ip || req.socket?.remoteAddress || null;
}

function normalizeUserForResponse(user) {
    return {
        id: Number(user.id),
        usuario: user.usuario,
        nombre_completo: user.nombre_completo,
        rango: user.rango,
        cuerpo: user.cuerpo,
        rol: isAdmin(user) ? 'admin' : 'user',
        activo: Boolean(user.activo),
        fecha_registro: user.fecha_registro,
        ultimo_acceso: user.ultimo_acceso
    };
}

function normalizeEmergencyInput(input = {}, usuarioActual, cuerpoActual) {
    return {
        cuerpo: sanitizeText(input.cuerpo || cuerpoActual) || cuerpoActual,
        usuario: sanitizeText(input.usuario || usuarioActual) || usuarioActual,
        fecha: sanitizeText(input.fecha),
        hora: sanitizeText(input.hora),
        municipio: sanitizeText(input.municipio),
        tipo_incidente: sanitizeText(input.tipoIncidente || input.tipo_incidente),
        entidad_apoyo: sanitizeNullableText(input.entidadApoyo || input.entidad_apoyo),
        nombre_atendio: sanitizeNullableText(input.nombreAtendio || input.nombre_atendio),
        rango_atendio: sanitizeNullableText(input.rangoAtendio || input.rango_atendio),
        nombre_paciente: sanitizeNullableText(input.nombrePaciente || input.nombre_paciente),
        identificacion_paciente: sanitizeNullableText(input.identificacionPaciente || input.identificacion_paciente),
        edad: sanitizeNullableInt(input.edad),
        sexo: sanitizeNullableText(input.sexo),
        barrio_vereda: sanitizeNullableText(input.barrioVereda || input.barrio_vereda),
        direccion: sanitizeNullableText(input.direccion),
        latitud: sanitizeNullableFloat(input.latitud),
        longitud: sanitizeNullableFloat(input.longitud),
        telefono: sanitizeNullableText(input.telefono),
        total_afectados: sanitizeNullableInt(input.totalAfectados || input.total_afectados),
        perdidas: sanitizeNullableText(input.perdidas),
        unidades: sanitizeNullableText(input.unidades),
        vehiculos: sanitizeNullableText(input.vehiculos),
        departamento: sanitizeText(input.departamento),
        codigo_emergencia: sanitizeText(input.codigoEmergencia || input.codigo_emergencia),
        observaciones: sanitizeNullableText(input.observaciones)
    };
}

function validateEmergency(emergency) {
    const errors = [];
    for (const field of ['fecha', 'hora', 'municipio', 'tipo_incidente', 'departamento']) {
        if (!emergency[field]) {
            errors.push(`El campo ${field} es obligatorio`);
        }
    }
    return errors;
}

async function registerAudit(req, usuarioId, accion, entidad, entidadId = null, datosAnteriores = null, datosNuevos = null) {
    try {
        await pool.execute(
            `INSERT INTO auditoria
            (usuario_id, accion, entidad, entidad_id, datos_anteriores, datos_nuevos, ip_address, fecha_accion)
            VALUES (?, ?, ?, ?, ?, ?, ?, NOW())`,
            [
                usuarioId,
                accion,
                entidad,
                entidadId,
                datosAnteriores ? JSON.stringify(datosAnteriores) : null,
                datosNuevos ? JSON.stringify(datosNuevos) : null,
                getRequestIp(req)
            ]
        );
    } catch (error) {
        console.error('Error registrando auditoria:', error.message);
    }
}

async function findUserByUsername(usuario) {
    const [rows] = await pool.execute('SELECT * FROM usuarios WHERE usuario = ? LIMIT 1', [usuario]);
    return rows[0] || null;
}

async function findEmergencyById(id) {
    const [rows] = await pool.execute('SELECT * FROM emergencias WHERE id = ? LIMIT 1', [id]);
    return rows[0] || null;
}

async function ensureDatabaseExists() {
    const connection = await mysql.createConnection({
        host: dbConfig.host,
        user: dbConfig.user,
        password: dbConfig.password
    });

    try {
        const escapedDatabaseName = String(dbConfig.database).replace(/`/g, '``');
        await connection.query(
            `CREATE DATABASE IF NOT EXISTS \`${escapedDatabaseName}\`
             CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
        );
    } finally {
        await connection.end();
    }
}

function createDatabasePool() {
    pool = mysql.createPool(dbConfig);
}

async function columnExists(tableName, columnName) {
    const [rows] = await pool.execute(
        `SELECT 1
         FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = ?
           AND TABLE_NAME = ?
           AND COLUMN_NAME = ?
         LIMIT 1`,
        [dbConfig.database, tableName, columnName]
    );

    return rows.length > 0;
}

async function indexExists(tableName, indexName) {
    const [rows] = await pool.execute(
        `SELECT 1
         FROM information_schema.STATISTICS
         WHERE TABLE_SCHEMA = ?
           AND TABLE_NAME = ?
           AND INDEX_NAME = ?
         LIMIT 1`,
        [dbConfig.database, tableName, indexName]
    );

    return rows.length > 0;
}

async function ensureColumn(tableName, columnName, definition) {
    if (await columnExists(tableName, columnName)) {
        return;
    }

    await pool.execute(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definition}`);
}

async function ensureSchemaCompatibility() {
    await pool.execute(`
        ALTER TABLE usuarios
        MODIFY COLUMN cuerpo ENUM(
            'BENEMERITO',
            'FUNDADORES',
            'PUEBLO_TAPAO',
            'DEFENSA_CIVIL_COLOMBIANA',
            'CRUZ_ROJA_MONTENEGRO',
            'SECRETARIA_GOBIERNO'
        ) NOT NULL
    `);

    await pool.execute(`
        ALTER TABLE emergencias
        MODIFY COLUMN cuerpo ENUM(
            'BENEMERITO',
            'FUNDADORES',
            'PUEBLO_TAPAO',
            'DEFENSA_CIVIL_COLOMBIANA',
            'CRUZ_ROJA_MONTENEGRO',
            'SECRETARIA_GOBIERNO'
        ) NOT NULL
    `);

    await ensureColumn('usuarios', 'fecha_registro', 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP');
    await ensureColumn('usuarios', 'ultimo_acceso', 'TIMESTAMP NULL');
    await ensureColumn('usuarios', 'activo', 'BOOLEAN DEFAULT TRUE');

    await ensureColumn('emergencias', 'entidad_apoyo', 'VARCHAR(80) NULL');
    await ensureColumn('emergencias', 'nombre_atendio', 'VARCHAR(80) NULL');
    await ensureColumn('emergencias', 'rango_atendio', 'VARCHAR(50) NULL');
    await ensureColumn('emergencias', 'nombre_paciente', 'VARCHAR(80) NULL');
    await ensureColumn('emergencias', 'identificacion_paciente', 'VARCHAR(20) NULL');
    await ensureColumn('emergencias', 'edad', 'INT NULL');
    await ensureColumn('emergencias', 'sexo', "ENUM('masculino', 'femenino', 'otro') NULL");
    await ensureColumn('emergencias', 'barrio_vereda', 'VARCHAR(80) NULL');
    await ensureColumn('emergencias', 'direccion', 'VARCHAR(120) NULL');
    await ensureColumn('emergencias', 'latitud', 'DECIMAL(10,8) NULL');
    await ensureColumn('emergencias', 'longitud', 'DECIMAL(11,8) NULL');
    await ensureColumn('emergencias', 'telefono', 'VARCHAR(20) NULL');
    await ensureColumn('emergencias', 'total_afectados', 'INT NULL');
    await ensureColumn('emergencias', 'perdidas', 'VARCHAR(120) NULL');
    await ensureColumn('emergencias', 'unidades', 'VARCHAR(120) NULL');
    await ensureColumn('emergencias', 'vehiculos', 'VARCHAR(120) NULL');
    await ensureColumn('emergencias', 'departamento', "VARCHAR(50) NOT NULL DEFAULT ''");
    await ensureColumn('emergencias', 'codigo_emergencia', 'VARCHAR(30) NULL');
    await ensureColumn('emergencias', 'observaciones', 'TEXT NULL');
    await ensureColumn('emergencias', 'timestamp', 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP');
    await ensureColumn('emergencias', 'fecha_creacion', 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP');
    await ensureColumn('emergencias', 'fecha_actualizacion', 'TIMESTAMP NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP');

    await ensureColumn('auditoria', 'usuario_id', 'INT NULL');
    await ensureColumn('auditoria', 'accion', 'VARCHAR(100) NOT NULL DEFAULT \'\'');
    await ensureColumn('auditoria', 'entidad', 'VARCHAR(50) NOT NULL DEFAULT \'\'');
    await ensureColumn('auditoria', 'entidad_id', 'INT NULL');
    await ensureColumn('auditoria', 'datos_anteriores', 'JSON NULL');
    await ensureColumn('auditoria', 'datos_nuevos', 'JSON NULL');
    await ensureColumn('auditoria', 'ip_address', 'VARCHAR(45) NULL');
    await ensureColumn('auditoria', 'fecha_accion', 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP');

    if (!(await indexExists('usuarios', 'idx_cuerpo'))) {
        await pool.execute('CREATE INDEX idx_cuerpo ON usuarios(cuerpo)');
    }

    if (!(await indexExists('usuarios', 'idx_usuario'))) {
        await pool.execute('CREATE INDEX idx_usuario ON usuarios(usuario)');
    }

    if (!(await indexExists('emergencias', 'idx_cuerpo_fecha'))) {
        await pool.execute('CREATE INDEX idx_cuerpo_fecha ON emergencias(cuerpo, fecha)');
    }

    if (!(await indexExists('emergencias', 'idx_tipo_incidente'))) {
        await pool.execute('CREATE INDEX idx_tipo_incidente ON emergencias(tipo_incidente)');
    }

    if (!(await indexExists('emergencias', 'idx_codigo_emergencia'))) {
        await pool.execute('CREATE INDEX idx_codigo_emergencia ON emergencias(codigo_emergencia)');
    }

    if (!(await indexExists('emergencias', 'idx_usuario'))) {
        await pool.execute('CREATE INDEX idx_usuario ON emergencias(usuario)');
    }

    if (!(await indexExists('auditoria', 'idx_accion'))) {
        await pool.execute('CREATE INDEX idx_accion ON auditoria(accion)');
    }

    if (!(await indexExists('auditoria', 'idx_entidad'))) {
        await pool.execute('CREATE INDEX idx_entidad ON auditoria(entidad)');
    }

    if (!(await indexExists('auditoria', 'idx_fecha'))) {
        await pool.execute('CREATE INDEX idx_fecha ON auditoria(fecha_accion)');
    }
}

async function ensureBaseSchema() {
    await pool.execute(`
        CREATE TABLE IF NOT EXISTS usuarios (
            id INT AUTO_INCREMENT PRIMARY KEY,
            usuario VARCHAR(50) NOT NULL UNIQUE,
            password VARCHAR(255) NOT NULL,
            nombre_completo VARCHAR(100) NOT NULL,
            rango VARCHAR(50) NOT NULL,
            cuerpo ENUM('BENEMERITO', 'FUNDADORES', 'PUEBLO_TAPAO', 'DEFENSA_CIVIL_COLOMBIANA', 'CRUZ_ROJA_MONTENEGRO', 'SECRETARIA_GOBIERNO') NOT NULL,
            fecha_registro TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            ultimo_acceso TIMESTAMP NULL,
            activo BOOLEAN DEFAULT TRUE,
            INDEX idx_cuerpo (cuerpo),
            INDEX idx_usuario (usuario)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await pool.execute(`
        CREATE TABLE IF NOT EXISTS emergencias (
            id INT AUTO_INCREMENT PRIMARY KEY,
            cuerpo ENUM('BENEMERITO', 'FUNDADORES', 'PUEBLO_TAPAO', 'DEFENSA_CIVIL_COLOMBIANA', 'CRUZ_ROJA_MONTENEGRO', 'SECRETARIA_GOBIERNO') NOT NULL,
            usuario VARCHAR(50) NOT NULL,
            fecha DATE NOT NULL,
            hora TIME NOT NULL,
            municipio VARCHAR(80) NOT NULL,
            tipo_incidente VARCHAR(50) NOT NULL,
            entidad_apoyo VARCHAR(80),
            nombre_atendio VARCHAR(80),
            rango_atendio VARCHAR(50),
            nombre_paciente VARCHAR(80),
            identificacion_paciente VARCHAR(20),
            edad INT,
            sexo ENUM('masculino', 'femenino', 'otro'),
            barrio_vereda VARCHAR(80),
            direccion VARCHAR(120),
            latitud DECIMAL(10,8),
            longitud DECIMAL(11,8),
            telefono VARCHAR(20),
            total_afectados INT,
            perdidas VARCHAR(120),
            unidades VARCHAR(120),
            vehiculos VARCHAR(120),
            departamento VARCHAR(50) NOT NULL,
            codigo_emergencia VARCHAR(30),
            observaciones TEXT,
            timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            fecha_creacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            fecha_actualizacion TIMESTAMP NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_cuerpo_fecha (cuerpo, fecha),
            INDEX idx_tipo_incidente (tipo_incidente),
            INDEX idx_codigo_emergencia (codigo_emergencia),
            INDEX idx_usuario (usuario)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await pool.execute(`
        CREATE TABLE IF NOT EXISTS auditoria (
            id INT AUTO_INCREMENT PRIMARY KEY,
            usuario_id INT NULL,
            accion VARCHAR(100) NOT NULL,
            entidad VARCHAR(50) NOT NULL,
            entidad_id INT NULL,
            datos_anteriores JSON NULL,
            datos_nuevos JSON NULL,
            ip_address VARCHAR(45),
            fecha_accion TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE SET NULL,
            INDEX idx_accion (accion),
            INDEX idx_entidad (entidad),
            INDEX idx_fecha (fecha_accion)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
}

async function ensureInstitutionalUsers() {
    for (const defaultUser of INSTITUTIONAL_USERS) {
        const existing = await findUserByUsername(defaultUser.usuario);
        const passwordHash =
            existing && existing.password !== LEGACY_SEED_PASSWORD_HASH
                ? existing.password
                : await bcrypt.hash(SYSTEM_DEFAULT_PASSWORD, 10);

        if (existing) {
            await pool.execute(
                `UPDATE usuarios
                 SET password = ?, nombre_completo = ?, rango = ?, cuerpo = ?, activo = ?
                 WHERE id = ?`,
                [
                    passwordHash,
                    defaultUser.nombre_completo,
                    defaultUser.rango,
                    defaultUser.cuerpo,
                    defaultUser.activo ? 1 : 0,
                    existing.id
                ]
            );
            continue;
        }

        await pool.execute(
            `INSERT INTO usuarios (usuario, password, nombre_completo, rango, cuerpo, fecha_registro, activo)
             VALUES (?, ?, ?, ?, ?, NOW(), ?)`,
            [
                defaultUser.usuario,
                passwordHash,
                defaultUser.nombre_completo,
                defaultUser.rango,
                defaultUser.cuerpo,
                defaultUser.activo ? 1 : 0
            ]
        );
    }
}

function authenticateRequest(req, res, next) {
    const authorization = req.headers.authorization || '';
    const token = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : '';

    if (!token) {
        return res.status(401).json({ success: false, message: 'Token de autenticacion requerido' });
    }

    try {
        req.auth = jwt.verify(token, JWT_SECRET);
        return next();
    } catch (error) {
        return res.status(401).json({ success: false, message: 'Token invalido' });
    }
}

function authenticateSyncRequest(req, res, next) {
    if (!SYNC_ACCESS_KEY) {
        return res.status(503).json({ success: false, message: 'La sincronizacion remota no esta configurada' });
    }

    const syncKey = String(req.headers['x-sync-key'] || '').trim();
    if (!syncKey || syncKey !== SYNC_ACCESS_KEY) {
        return res.status(401).json({ success: false, message: 'Clave de sincronizacion invalida' });
    }

    return next();
}

function requireAdmin(req, res, next) {
    if (req.auth?.cuerpo !== 'SECRETARIA_GOBIERNO') {
        return res.status(403).json({ success: false, message: 'Acceso denegado. Solo Secretaria de Gobierno.' });
    }
    return next();
}

async function handleLogin(req, res) {
    const usuario = sanitizeText(req.body.usuario);
    const password = String(req.body.password || '');
    const cuerpo = sanitizeText(req.body.cuerpo);

    if (!usuario || !password) {
        return res.status(400).json({ success: false, message: 'Usuario y contrasena son requeridos' });
    }

    const user = await findUserByUsername(usuario);
    if (!user) {
        return res.status(401).json({ success: false, message: 'Usuario no encontrado' });
    }

    if (!user.activo) {
        return res.status(401).json({ success: false, message: 'Usuario inactivo' });
    }

    if (cuerpo && user.cuerpo !== cuerpo) {
        return res.status(401).json({ success: false, message: 'El usuario no pertenece al cuerpo seleccionado' });
    }

    const validPassword = await comparePassword(password, user.password);
    if (!validPassword) {
        return res.status(401).json({ success: false, message: 'Contrasena incorrecta' });
    }

    await pool.execute('UPDATE usuarios SET ultimo_acceso = NOW() WHERE id = ?', [user.id]);
    await registerAudit(req, user.id, 'LOGIN', 'usuarios', user.id, null, { cuerpo: user.cuerpo });

    return res.json({
        success: true,
        token: buildToken(user),
        usuario: normalizeUserForResponse(user),
        message: 'Login exitoso'
    });
}

async function handleRegister(req, res) {
    const usuario = sanitizeText(req.body.usuario);
    const password = String(req.body.password || '');
    const nombre = sanitizeText(req.body.nombre);
    const rango = sanitizeText(req.body.rango);
    const cuerpo = sanitizeText(req.body.cuerpo);
    const errors = [];

    if (!nombre) {
        errors.push('El nombre es obligatorio');
    }
    if (!rango) {
        errors.push('El rango es obligatorio');
    }
    if (!usuario) {
        errors.push('El usuario es obligatorio');
    }
    if (usuario.length < 4) {
        errors.push('El usuario debe tener minimo 4 caracteres');
    }
    if (password.length < PASSWORD_MIN_LENGTH) {
        errors.push(`La contrasena debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres`);
    }
    if (!ALLOWED_BODIES.includes(cuerpo)) {
        errors.push('El cuerpo de bomberos es invalido');
    }

    if (errors.length > 0) {
        return res.status(400).json({ success: false, message: 'Errores de validacion', detalles: errors });
    }

    const existing = await findUserByUsername(usuario);
    if (existing) {
        return res.status(409).json({ success: false, message: 'El usuario ya existe' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const [result] = await pool.execute(
        `INSERT INTO usuarios (usuario, password, nombre_completo, rango, cuerpo, fecha_registro, activo)
         VALUES (?, ?, ?, ?, ?, NOW(), TRUE)`,
        [usuario, passwordHash, nombre, rango, cuerpo]
    );

    const createdUser = await findUserByUsername(usuario);
    await registerAudit(req, result.insertId, 'REGISTRO', 'usuarios', result.insertId, null, { usuario, cuerpo });

    return res.status(201).json({
        success: true,
        message: 'Usuario registrado exitosamente',
        usuario: normalizeUserForResponse(createdUser)
    });
}

async function handleRecoverPassword(req, res) {
    const usuario = sanitizeText(req.body.usuario);
    const nombre = sanitizeText(req.body.nombre);
    const cuerpo = sanitizeText(req.body.cuerpo);
    const password = String(req.body.password || '');
    const errors = [];

    if (!usuario) {
        errors.push('El usuario es obligatorio');
    }
    if (!nombre) {
        errors.push('El nombre completo es obligatorio');
    }
    if (!cuerpo) {
        errors.push('El cuerpo es obligatorio');
    }
    if (password.length < PASSWORD_MIN_LENGTH) {
        errors.push(`La contrasena debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres`);
    }

    if (errors.length > 0) {
        return res.status(400).json({ success: false, message: 'Errores de validacion', detalles: errors });
    }

    const user = await findUserByUsername(usuario);
    if (!user || !user.activo) {
        return res.status(404).json({ success: false, message: 'Usuario no encontrado o inactivo' });
    }

    if (user.cuerpo !== cuerpo) {
        return res.status(400).json({ success: false, message: 'El usuario no pertenece al cuerpo seleccionado' });
    }

    if (sanitizeText(user.nombre_completo).toLowerCase() !== nombre.toLowerCase()) {
        return res.status(400).json({ success: false, message: 'El nombre completo no coincide con el usuario' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    await pool.execute('UPDATE usuarios SET password = ? WHERE id = ?', [passwordHash, user.id]);
    await registerAudit(req, user.id, 'RECUPERAR_PASSWORD', 'usuarios', user.id, null, { usuario, cuerpo });

    return res.json({
        success: true,
        message: 'Contrasena restablecida correctamente'
    });
}

async function handleListEmergencies(req, res) {
    const search = sanitizeText(req.query.search);
    const limit = Math.max(1, Math.min(500, Number.parseInt(req.query.limit || '200', 10) || 200));
    const offset = Math.max(0, Number.parseInt(req.query.offset || '0', 10) || 0);
    const isGovernment = isAdmin(req.auth);
    const where = [];
    const params = [];

    if (!isGovernment) {
        where.push('cuerpo = ?');
        params.push(req.auth.cuerpo);
    }

    if (search) {
        where.push('(codigo_emergencia LIKE ? OR municipio LIKE ? OR nombre_paciente LIKE ? OR tipo_incidente LIKE ?)');
        const term = `%${search}%`;
        params.push(term, term, term, term);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const [rows] = await pool.execute(
        `SELECT *
         FROM emergencias
         ${whereSql}
         ORDER BY fecha DESC, hora DESC, id DESC
         LIMIT ? OFFSET ?`,
        [...params, limit, offset]
    );

    await registerAudit(req, req.auth.id || null, 'CONSULTA', 'emergencias', null, null, { total: rows.length, search });
    return res.json({
        success: true,
        emergencias: rows,
        total: rows.length,
        limit,
        offset
    });
}

async function persistEmergencyRecord(emergency) {
    const [result] = await pool.execute(
        `INSERT INTO emergencias (
            cuerpo, usuario, fecha, hora, municipio, tipo_incidente, entidad_apoyo,
            nombre_atendio, rango_atendio, nombre_paciente, identificacion_paciente,
            edad, sexo, barrio_vereda, direccion, latitud, longitud, telefono,
            total_afectados, perdidas, unidades, vehiculos, departamento,
            codigo_emergencia, observaciones, fecha_creacion
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
        [
            emergency.cuerpo,
            emergency.usuario,
            emergency.fecha,
            emergency.hora,
            emergency.municipio,
            emergency.tipo_incidente,
            emergency.entidad_apoyo,
            emergency.nombre_atendio,
            emergency.rango_atendio,
            emergency.nombre_paciente,
            emergency.identificacion_paciente,
            emergency.edad,
            emergency.sexo,
            emergency.barrio_vereda,
            emergency.direccion,
            emergency.latitud,
            emergency.longitud,
            emergency.telefono,
            emergency.total_afectados,
            emergency.perdidas,
            emergency.unidades,
            emergency.vehiculos,
            emergency.departamento,
            emergency.codigo_emergencia,
            emergency.observaciones
        ]
    );

    return result.insertId;
}

async function handleCreateEmergency(req, res) {
    if (isAdmin(req.auth)) {
        return res.status(403).json({ success: false, message: 'Secretaria de Gobierno solo puede monitorear y supervisar emergencias' });
    }

    const emergency = normalizeEmergencyInput(req.body, req.auth.usuario, req.auth.cuerpo);
    emergency.cuerpo = req.auth.cuerpo;
    emergency.usuario = req.auth.usuario;
    const errors = validateEmergency(emergency);

    if (errors.length > 0) {
        return res.status(400).json({ success: false, message: 'Datos invalidos', detalles: errors });
    }

    const insertId = await persistEmergencyRecord(emergency);
    await registerAudit(req, req.auth.id || null, 'CREAR', 'emergencias', insertId, null, emergency);
    return res.status(201).json({
        success: true,
        message: 'Emergencia creada exitosamente',
        id: insertId
    });
}

async function handlePublicCreateEmergency(req, res) {
    const emergency = normalizeEmergencyInput(req.body, sanitizeText(req.body.usuario), sanitizeText(req.body.cuerpo));
    const errors = validateEmergency(emergency);

    if (!emergency.usuario || !emergency.cuerpo) {
        errors.push('Los campos usuario y cuerpo son obligatorios');
    }

    if (emergency.cuerpo === 'SECRETARIA_GOBIERNO') {
        errors.push('Secretaria de Gobierno no puede registrar emergencias operativas');
    }

    if (errors.length > 0) {
        return res.status(400).json({ success: false, message: 'Datos invalidos', detalles: errors });
    }

    const insertId = await persistEmergencyRecord(emergency);
    await registerAudit(req, null, 'CREAR_PUBLICO', 'emergencias', insertId, null, emergency);
    return res.status(201).json({
        success: true,
        message: 'Emergencia sincronizada correctamente',
        id: insertId
    });
}

async function handlePublicSupervisorEmergencies(req, res) {
    const limit = Math.max(1, Math.min(500, Number.parseInt(req.query.limit || '500', 10) || 500));
    const [rows] = await pool.execute(
        `SELECT *
         FROM emergencias
         ORDER BY fecha DESC, hora DESC, id DESC
         LIMIT ?`,
        [limit]
    );

    await registerAudit(req, null, 'CONSULTA_PUBLICA_SUPERVISION', 'emergencias', null, null, { total: rows.length });
    return res.json({
        success: true,
        emergencias: rows,
        total: rows.length
    });
}

async function handleUpdateEmergency(req, res) {
    if (isAdmin(req.auth)) {
        return res.status(403).json({ success: false, message: 'Secretaria de Gobierno solo puede monitorear y supervisar emergencias' });
    }

    const id = Number.parseInt(req.query.id || req.params.id || '0', 10);
    if (!id) {
        return res.status(400).json({ success: false, message: 'ID invalido' });
    }

    const existing = await findEmergencyById(id);
    if (!existing) {
        return res.status(404).json({ success: false, message: 'Emergencia no encontrada' });
    }

    if (existing.cuerpo !== req.auth.cuerpo || existing.usuario !== req.auth.usuario) {
        return res.status(403).json({ success: false, message: 'No autorizado para editar esta emergencia' });
    }

    const emergency = normalizeEmergencyInput(req.body, existing.usuario, existing.cuerpo);
    emergency.cuerpo = existing.cuerpo;
    emergency.usuario = existing.usuario;
    const errors = validateEmergency(emergency);

    if (errors.length > 0) {
        return res.status(400).json({ success: false, message: 'Datos invalidos', detalles: errors });
    }

    await pool.execute(
        `UPDATE emergencias
         SET cuerpo = ?, usuario = ?, fecha = ?, hora = ?, municipio = ?, tipo_incidente = ?,
             entidad_apoyo = ?, nombre_atendio = ?, rango_atendio = ?, nombre_paciente = ?,
             identificacion_paciente = ?, edad = ?, sexo = ?, barrio_vereda = ?, direccion = ?,
             latitud = ?, longitud = ?, telefono = ?, total_afectados = ?, perdidas = ?,
             unidades = ?, vehiculos = ?, departamento = ?, codigo_emergencia = ?, observaciones = ?,
             fecha_actualizacion = NOW()
         WHERE id = ?`,
        [
            emergency.cuerpo,
            emergency.usuario,
            emergency.fecha,
            emergency.hora,
            emergency.municipio,
            emergency.tipo_incidente,
            emergency.entidad_apoyo,
            emergency.nombre_atendio,
            emergency.rango_atendio,
            emergency.nombre_paciente,
            emergency.identificacion_paciente,
            emergency.edad,
            emergency.sexo,
            emergency.barrio_vereda,
            emergency.direccion,
            emergency.latitud,
            emergency.longitud,
            emergency.telefono,
            emergency.total_afectados,
            emergency.perdidas,
            emergency.unidades,
            emergency.vehiculos,
            emergency.departamento,
            emergency.codigo_emergencia,
            emergency.observaciones,
            id
        ]
    );

    await registerAudit(req, req.auth.id || null, 'ACTUALIZAR', 'emergencias', id, existing, emergency);
    return res.json({ success: true, message: 'Emergencia actualizada correctamente' });
}

async function handleDeleteEmergency(req, res) {
    if (isAdmin(req.auth)) {
        return res.status(403).json({ success: false, message: 'Secretaria de Gobierno solo puede monitorear y supervisar emergencias' });
    }

    const id = Number.parseInt(req.query.id || req.params.id || '0', 10);
    if (!id) {
        return res.status(400).json({ success: false, message: 'ID invalido' });
    }

    const existing = await findEmergencyById(id);
    if (!existing) {
        return res.status(404).json({ success: false, message: 'Emergencia no encontrada' });
    }

    if (existing.cuerpo !== req.auth.cuerpo || existing.usuario !== req.auth.usuario) {
        return res.status(403).json({ success: false, message: 'No autorizado para eliminar esta emergencia' });
    }

    await pool.execute('DELETE FROM emergencias WHERE id = ?', [id]);
    await registerAudit(req, req.auth.id || null, 'ELIMINAR', 'emergencias', id, existing, null);
    return res.json({ success: true, message: 'Emergencia eliminada correctamente' });
}

async function handleAdmin(req, res) {
    const action = sanitizeText(req.query.action || 'dashboard');

    if (action === 'usuarios') {
        const [rows] = await pool.execute(
            `SELECT id, usuario, nombre_completo, rango, cuerpo, fecha_registro, ultimo_acceso, activo
             FROM usuarios
             ORDER BY fecha_registro DESC`
        );
        await registerAudit(req, req.auth.id || null, 'USUARIOS_ADMIN', 'usuarios', null, null, { total: rows.length });
        return res.json({ success: true, usuarios: rows });
    }

    if (action === 'auditoria') {
        const [rows] = await pool.execute(
            `SELECT id, usuario_id, accion, entidad, entidad_id, datos_anteriores, datos_nuevos, ip_address, fecha_accion
             FROM auditoria
             ORDER BY fecha_accion DESC
             LIMIT 300`
        );
        await registerAudit(req, req.auth.id || null, 'AUDITORIA_ADMIN', 'admin', null, null, { total: rows.length });
        return res.json({ success: true, auditoria: rows });
    }

    if (action === 'emergencias') {
        const [rows] = await pool.execute(
            `SELECT *
             FROM emergencias
             ORDER BY fecha DESC, hora DESC, id DESC
             LIMIT 500`
        );
        await registerAudit(req, req.auth.id || null, 'CONSULTA_ADMIN', 'emergencias', null, null, { total: rows.length });
        return res.json({ success: true, emergencias: rows });
    }

    if (action === 'estadisticas') {
        const [rows] = await pool.execute(
            `SELECT cuerpo, COUNT(*) AS total, COUNT(DISTINCT tipo_incidente) AS tipos
             FROM emergencias
             WHERE fecha >= DATE_SUB(CURDATE(), INTERVAL 30 DAY)
             GROUP BY cuerpo
             ORDER BY total DESC`
        );
        await registerAudit(req, req.auth.id || null, 'ESTADISTICAS_ADMIN', 'admin', null, null, { total: rows.length });
        return res.json({ success: true, estadisticas: rows });
    }

    if (action === 'dashboard') {
        const [[stats]] = await pool.execute(
            `SELECT
                COUNT(*) AS total_emergencias,
                COUNT(CASE WHEN fecha = CURDATE() THEN 1 END) AS emergencias_hoy,
                COUNT(CASE WHEN latitud IS NOT NULL AND longitud IS NOT NULL THEN 1 END) AS con_coordenadas,
                COUNT(DISTINCT cuerpo) AS cuerpos_activos,
                COUNT(DISTINCT tipo_incidente) AS tipos_incidente
             FROM emergencias`
        );
        const [[users]] = await pool.execute('SELECT COUNT(*) AS total FROM usuarios');
        await registerAudit(req, req.auth.id || null, 'ACCESO_ADMIN', 'admin', null, null, { action: 'dashboard' });
        return res.json({
            success: true,
            dashboard: {
                total_usuarios: Number(users.total || 0),
                total_emergencias: Number(stats.total_emergencias || 0),
                emergencias_hoy: Number(stats.emergencias_hoy || 0),
                cuerpos_activos: Number(stats.cuerpos_activos || 0),
                con_coordenadas: Number(stats.con_coordenadas || 0),
                tipos_incidente: Number(stats.tipos_incidente || 0)
            }
        });
    }

    return res.status(400).json({ success: false, message: 'Accion no valida' });
}

app.get('/health', (req, res) => {
    res.json({ success: true, service: 'bomberos-node-api' });
});

app.post(['/backend/login.php', '/api/login'], asyncHandler(handleLogin));
app.post(['/backend/register.php', '/api/register'], asyncHandler(handleRegister));
app.post(['/backend/recover_password.php', '/api/recover-password'], asyncHandler(handleRecoverPassword));
app.post('/api/public/emergencias', authenticateSyncRequest, asyncHandler(handlePublicCreateEmergency));
app.get('/api/public/supervision/emergencias', authenticateSyncRequest, asyncHandler(handlePublicSupervisorEmergencies));
app.get(['/backend/emergencias.php', '/api/emergencias'], authenticateRequest, asyncHandler(handleListEmergencies));
app.post(['/backend/emergencias.php', '/api/emergencias'], authenticateRequest, asyncHandler(handleCreateEmergency));
app.put(['/backend/emergencias.php', '/api/emergencias/:id'], authenticateRequest, asyncHandler(handleUpdateEmergency));
app.delete(['/backend/emergencias.php', '/api/emergencias/:id'], authenticateRequest, asyncHandler(handleDeleteEmergency));
app.get(['/backend/admin.php', '/api/admin'], authenticateRequest, requireAdmin, asyncHandler(handleAdmin));

app.use('/backend', (req, res) => {
    res.status(404).json({ success: false, message: 'Ruta backend no disponible' });
});

app.use('/assets', express.static(path.join(__dirname, 'assets')));
app.use('/css', express.static(path.join(__dirname, 'css')));
app.use('/js', express.static(path.join(__dirname, 'js')));
app.use(express.static(__dirname, { index: ['index.html'] }));

app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

app.use((error, req, res, next) => {
    void next;
    console.error('Error interno:', error);
    res.status(500).json({ success: false, message: 'Error interno del servidor' });
});

async function startServer() {
    await ensureDatabaseExists();
    createDatabasePool();
    await ensureBaseSchema();
    await ensureSchemaCompatibility();
    await ensureInstitutionalUsers();

    app.listen(PORT, () => {
        console.log(`Servidor Node.js corriendo en http://localhost:${PORT}`);
    });
}

startServer().catch(error => {
    console.error('No fue posible iniciar el servidor:', error);
    process.exit(1);
});
