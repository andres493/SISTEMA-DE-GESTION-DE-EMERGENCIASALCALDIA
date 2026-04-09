-- ========================================
-- BASE DE DATOS: Sistema de Gestión de Emergencias
-- Bomberos Colombia
-- ========================================

CREATE DATABASE IF NOT EXISTS bomberos_sistema
CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

USE bomberos_sistema;

-- Tabla de usuarios registrados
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
);

-- Tabla de emergencias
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
    fecha_actualizacion TIMESTAMP NULL ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_cuerpo_fecha (cuerpo, fecha),
    INDEX idx_tipo_incidente (tipo_incidente),
    INDEX idx_codigo_emergencia (codigo_emergencia),
    INDEX idx_usuario (usuario)
);

-- Tabla de auditoría
CREATE TABLE IF NOT EXISTS auditoria (
    id INT AUTO_INCREMENT PRIMARY KEY,
    usuario_id INT,
    accion VARCHAR(100) NOT NULL,
    entidad VARCHAR(50) NOT NULL,
    entidad_id INT,
    datos_anteriores JSON,
    datos_nuevos JSON,
    ip_address VARCHAR(45),
    fecha_accion TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE SET NULL,
    INDEX idx_accion (accion),
    INDEX idx_entidad (entidad),
    INDEX idx_fecha (fecha_accion)
);

-- Insertar usuarios de prueba con emails realistas
INSERT IGNORE INTO usuarios (usuario, password, nombre_completo, rango, cuerpo, activo) VALUES
('secretario.gobierno', '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 'Secretario de Gobierno', 'Supervisor General', 'SECRETARIA_GOBIERNO', TRUE),
('benemerito@bomberos.com', '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 'Comandante Benemérito', 'Comandante', 'BENEMERITO', TRUE),
('fundadores@bomberos.com', '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 'Comandante Fundadores', 'Comandante', 'FUNDADORES', TRUE),
('tapao@bomberos.com', '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 'Comandante Pueblo Tapao', 'Comandante', 'PUEBLO_TAPAO', TRUE),
('defensa_civil_colombiana@bomberos.com', '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 'Comandante Defensa Civil Colombiana', 'Comandante', 'DEFENSA_CIVIL_COLOMBIANA', TRUE),
('cruz_roja_montenegro@bomberos.com', '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 'Comandante Cruz Roja Montenegro', 'Comandante', 'CRUZ_ROJA_MONTENEGRO', TRUE);

-- Crear índices adicionales para mejor rendimiento
CREATE INDEX idx_emergencias_fecha_hora ON emergencias(fecha, hora);
CREATE INDEX idx_emergencias_municipio ON emergencias(municipio);
CREATE INDEX idx_auditoria_fecha ON auditoria(fecha_accion);

-- Vista para estadísticas rápidas
CREATE OR REPLACE VIEW estadisticas_emergencias AS
SELECT
    cuerpo,
    COUNT(*) as total_emergencias,
    COUNT(CASE WHEN DATE(fecha) = CURDATE() THEN 1 END) as emergencias_hoy,
    COUNT(CASE WHEN latitud IS NOT NULL AND longitud IS NOT NULL THEN 1 END) as con_coordenadas,
    COUNT(DISTINCT tipo_incidente) as tipos_incidente
FROM emergencias
WHERE fecha >= DATE_SUB(CURDATE(), INTERVAL 30 DAY)
GROUP BY cuerpo;

-- Vista para emergencias activas (últimas 24 horas)
CREATE OR REPLACE VIEW emergencias_activas AS
SELECT * FROM emergencias
WHERE timestamp >= DATE_SUB(NOW(), INTERVAL 24 HOUR)
ORDER BY timestamp DESC;
