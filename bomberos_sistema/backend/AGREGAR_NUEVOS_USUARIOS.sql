-- ========================================
-- Script para agregar Defensa Civil y Cruz Roja
-- Seccionales del Quindío
-- ========================================

USE bomberos_sistema;

-- ========================================
-- PASO 1: Actualizar ENUM en tabla usuarios
-- ========================================
ALTER TABLE usuarios 
MODIFY COLUMN cuerpo ENUM('BENEMERITO', 'FUNDADORES', 'PUEBLO_TAPAO', 'DEFENSA_CIVIL_COLOMBIANA', 'CRUZ_ROJA_MONTENEGRO', 'SECRETARIA_GOBIERNO') NOT NULL;

-- ========================================
-- PASO 2: Actualizar ENUM en tabla emergencias
-- ========================================
ALTER TABLE emergencias 
MODIFY COLUMN cuerpo ENUM('BENEMERITO', 'FUNDADORES', 'PUEBLO_TAPAO', 'DEFENSA_CIVIL_COLOMBIANA', 'CRUZ_ROJA_MONTENEGRO', 'SECRETARIA_GOBIERNO') NOT NULL;

-- ========================================
-- PASO 3: Insertar nuevos usuarios
-- Contraseña por defecto: Bomberos123! 
-- ($2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi)
-- ========================================

INSERT IGNORE INTO usuarios (usuario, password, nombre_completo, rango, cuerpo, activo) VALUES
('secretario.gobierno', '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 'Secretario de Gobierno', 'Supervisor General', 'SECRETARIA_GOBIERNO', TRUE);

INSERT IGNORE INTO usuarios (usuario, password, nombre_completo, rango, cuerpo, activo) VALUES
('defensa_civil_colombiana@bomberos.com', '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 'Comandante Defensa Civil Colombiana', 'Comandante', 'DEFENSA_CIVIL_COLOMBIANA', TRUE);

INSERT IGNORE INTO usuarios (usuario, password, nombre_completo, rango, cuerpo, activo) VALUES
('cruz_roja_montenegro@bomberos.com', '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 'Comandante Cruz Roja Montenegro', 'Comandante', 'CRUZ_ROJA_MONTENEGRO', TRUE);

-- ========================================
-- PASO 4: Verificación
-- ========================================
SELECT 'Usuarios registrados por cuerpo:' as Info;
SELECT cuerpo, COUNT(*) as cantidad, GROUP_CONCAT(nombre_completo) as usuarios
FROM usuarios 
WHERE activo = TRUE
GROUP BY cuerpo
ORDER BY cuerpo;

SELECT '✓ Base de datos actualizada exitosamente' as Estado;
