-- ===========================================================
-- 📋 SCRIPT REFINADO PARA LA NUBE (RAILWAY / RENDER)
-- ===========================================================
-- INSTRUCCIONES:
-- 1. Copia todo este código.
-- 2. En Railway, ve a tu servicio MySQL > Data > Console.
-- 3. Pega este código y ejecútalo.
-- ===========================================================

-- 1. TABLA DE LOGIN (Soporta hashes de bcrypt)
CREATE TABLE IF NOT EXISTS inicio_sesion (
    id INT AUTO_INCREMENT PRIMARY KEY,
    usuario VARCHAR(50) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL,
    fecha_registro TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. TABLA DE MEDICAMENTOS (Multi-usuario)
CREATE TABLE IF NOT EXISTS datos_medicamentos (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    dosis VARCHAR(50) NOT NULL,
    cantidad_restante INT NOT NULL,
    hora VARCHAR(10) NOT NULL,
    especificaciones VARCHAR(255) DEFAULT '',
    dias_restantes INT DEFAULT 1,
    tomada BOOLEAN DEFAULT FALSE,
    usuario VARCHAR(50) NOT NULL
);

-- 3. TABLA DE AGENDA MÉDICA
CREATE TABLE IF NOT EXISTS agenda_medica (
    id INT AUTO_INCREMENT PRIMARY KEY,
    doctor VARCHAR(100) NOT NULL,
    especialidad VARCHAR(100) NOT NULL,
    fecha_hora DATETIME NOT NULL,
    lugar VARCHAR(150) NOT NULL,
    usuario VARCHAR(50) NOT NULL
);

-- 4. TABLA DE CONTACTOS SOS (Globales o por usuario)
CREATE TABLE IF NOT EXISTS contactos_emergencia (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    parentesco VARCHAR(50) NOT NULL,
    telefono VARCHAR(20) NOT NULL
);

-- 5. TABLA DE HISTORIAL DE LLAMADAS
CREATE TABLE IF NOT EXISTS registro_llamadas (
    id INT AUTO_INCREMENT PRIMARY KEY,
    contacto_llamado VARCHAR(100) NOT NULL,
    fecha_hora VARCHAR(50) NOT NULL,
    usuario VARCHAR(50) NOT NULL
);

-- 6. TABLA DE SESIONES (Automática para express-mysql-session)
-- Nota: Esta tabla suele crearse sola, pero la incluimos para asegurar persistencia.
CREATE TABLE IF NOT EXISTS sessions (
  session_id VARCHAR(128) COLLATE utf8mb4_bin NOT NULL,
  expires INT(11) UNSIGNED NOT NULL,
  data MEDIUMTEXT COLLATE utf8mb4_bin,
  PRIMARY KEY (session_id)
) ENGINE=InnoDB;

-- ✅ Script optimizado: No hay nombres de bases de datos fijos.
-- Funcionará en 'railway', 'adultocare_db' o cualquier nombre que te asigne el servidor.
