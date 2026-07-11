require('dotenv').config();
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcrypt');
const helmet = require('helmet');
const path = require('path');
const session = require('express-session');
const MySQLStore = require('express-mysql-session')(session);
const rateLimit = require('express-rate-limit');
const pool = require('./base_datos');

const app = express();
const PORT = process.env.PORT || 3001;

// Estado temporal del Arduino.
// Posteriormente se guardará en MySQL.
let arduinoEstado = {
    deviceId: null,
    ultimoPing: null,
    datos: {}
};

const ARDUINO_TIMEOUT_MS = 90 * 1000;

// 🛡️ CONFIANZA EN EL PROXY DE RAILWAY (Para evitar error de Express Rate Limit)
app.set('trust proxy', 1);

app.use(helmet({ contentSecurityPolicy: false }));

const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 600,
    message: "Demasiadas peticiones. Intenta más tarde."
});
app.use('/api/', limiter);

const sessionStore = new MySQLStore({}, pool);

app.use(session({
    key: 'adultcare_sid',
    secret: process.env.SESSION_SECRET || 'clave_secreta_provisional',
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    cookie: {
        secure: false, 
        httpOnly: true,
        sameSite: 'lax',
        maxAge: 1000 * 60 * 60 * 24
    }
}));

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ==========================================
// 🚀 RUTAS DE NAVEGACIÓN (ANTES DE STATIC PARA CONTROLAR ACCESO)
// ==========================================

// 1. La raíz siempre muestra el login
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'login.html'));
});

// 2. Ruta explícita para registro
app.get('/registro', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'registro.html'));
});

// 3. El dashboard (ahora index.html) está protegido
app.get('/dashboard', (req, res) => {
    if (!req.session.usuario) return res.redirect('/');
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Servir el resto de archivos estáticos (CSS, JS)
app.use(express.static(path.join(__dirname, 'public')));

// ==========================================
// 🔐 RESTO DEL SERVIDOR (API & DB)
// ==========================================

const requireAuth = (req, res, next) => {
    if (!req.session.usuario) {
        return res.status(401).json({ success: false, message: "Sesión expirada" });
    }
    next();
};

const requireArduinoKey = (req, res, next) => {
    const claveConfigurada = process.env.ARDUINO_API_KEY;
    const claveRecibida = req.get('X-Device-Key');

    if (!claveConfigurada) {
        return res.status(503).json({
            success: false,
            message: "ARDUINO_API_KEY no está configurada en el servidor"
        });
    }

    if (!claveRecibida || claveRecibida !== claveConfigurada) {
        return res.status(401).json({
            success: false,
            message: "Dispositivo no autorizado"
        });
    }

    next();
};

// ==========================================
// 🗄️ CREAR Y VERIFICAR TABLAS DE MYSQL
// ==========================================

(async () => {
    let connection;

    try {
        connection = await pool.getConnection();

        const queries = [
            `CREATE TABLE IF NOT EXISTS inicio_sesion (
                id INT AUTO_INCREMENT PRIMARY KEY,
                usuario VARCHAR(50) NOT NULL UNIQUE,
                password VARCHAR(255) NOT NULL,
                creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
            ) ENGINE=InnoDB
              DEFAULT CHARSET=utf8mb4
              COLLATE=utf8mb4_unicode_ci`,

            `CREATE TABLE IF NOT EXISTS datos_medicamentos (
                id INT AUTO_INCREMENT PRIMARY KEY,
                nombre VARCHAR(100) NOT NULL,
                dosis VARCHAR(100) NOT NULL,
                cantidad_restante INT NOT NULL DEFAULT 0,
                hora VARCHAR(5) NOT NULL,
                especificaciones VARCHAR(255) DEFAULT '',
                dias_restantes INT NOT NULL DEFAULT 1,
                usuario VARCHAR(50) NOT NULL,
                INDEX idx_medicamentos_usuario (usuario)
            ) ENGINE=InnoDB
              DEFAULT CHARSET=utf8mb4
              COLLATE=utf8mb4_unicode_ci`,

            `CREATE TABLE IF NOT EXISTS agenda_medica (
                id INT AUTO_INCREMENT PRIMARY KEY,
                doctor VARCHAR(100) NOT NULL,
                especialidad VARCHAR(100) NOT NULL,
                fecha_hora DATETIME NOT NULL,
                lugar VARCHAR(150) NOT NULL,
                usuario VARCHAR(50) NOT NULL,
                INDEX idx_agenda_usuario (usuario)
            ) ENGINE=InnoDB
              DEFAULT CHARSET=utf8mb4
              COLLATE=utf8mb4_unicode_ci`,

            `CREATE TABLE IF NOT EXISTS contactos_emergencia (
                id INT AUTO_INCREMENT PRIMARY KEY,
                nombre VARCHAR(100) NOT NULL,
                parentesco VARCHAR(100) NOT NULL,
                telefono VARCHAR(30) NOT NULL
            ) ENGINE=InnoDB
              DEFAULT CHARSET=utf8mb4
              COLLATE=utf8mb4_unicode_ci`,

            `CREATE TABLE IF NOT EXISTS registro_llamadas (
                id INT AUTO_INCREMENT PRIMARY KEY,
                contacto_llamado VARCHAR(100) NOT NULL,
                fecha_hora VARCHAR(100) NOT NULL,
                usuario VARCHAR(50) NOT NULL,
                INDEX idx_llamadas_usuario (usuario)
            ) ENGINE=InnoDB
              DEFAULT CHARSET=utf8mb4
              COLLATE=utf8mb4_unicode_ci`
        ];

        for (const query of queries) {
            await connection.query(query);
        }

        console.log('✅ Tablas de AdultCare creadas y verificadas.');
    } catch (err) {
        console.error(
            '❌ Error creando o verificando las tablas:',
            err.message
        );
    } finally {
        if (connection) {
            connection.release();
        }
    }
})();

app.post('/api/login', async (req, res) => {
    const { usuario, contraseña } = req.body;
    try {
        const [rows] = await pool.query("SELECT * FROM inicio_sesion WHERE usuario = ?", [usuario]);
        if (rows.length > 0) {
            if (await bcrypt.compare(contraseña, rows[0].password)) {
                req.session.usuario = usuario;
                return res.json({ success: true, user: usuario });
            }
        }
    } catch (err) { console.error(err); }
    res.json({ success: false, message: "Credenciales inválidas." });
});

app.post('/api/register', async (req, res) => {
    const { usuario, contraseña } = req.body;
    
    // Validación básica
    if (!usuario || !contraseña) {
        return res.json({ success: false, message: "Faltan datos." });
    }

    try {
        // 1. Verificar si el usuario ya existe
        const [existentes] = await pool.query("SELECT * FROM inicio_sesion WHERE usuario = ?", [usuario]);
        if (existentes.length > 0) {
            return res.json({ success: false, message: "El usuario ya existe. Elige otro." });
        }

        // 2. Crear la cuenta
        const hash = await bcrypt.hash(contraseña, 10);
        await pool.query("INSERT INTO inicio_sesion (usuario, password) VALUES (?, ?)", [usuario, hash]);
        res.json({ success: true });
    } catch (err) { 
        console.error("❌ Error en registro:", err.message);
        res.json({ success: false, message: "Error en base de datos. Verifica Railway." }); 
    }
});

app.post('/api/logout', (req, res) => {
    req.session.destroy();
    res.json({ success: true });
});

app.get('/api/check-session', (req, res) => {
    if (req.session.usuario) res.json({ loggedIn: true, user: req.session.usuario });
    else res.json({ loggedIn: false });
});

app.get('/api/medicamentos', requireAuth, async (req, res) => {
    const [rows] = await pool.query("SELECT * FROM datos_medicamentos WHERE usuario=? ORDER BY hora ASC", [req.session.usuario]);
    res.json(rows);
});

app.post('/api/medicamentos', requireAuth, async (req, res) => {
    const { nombre, dosis, cantidad, hora, especificaciones, dias } = req.body;
    await pool.query("INSERT INTO datos_medicamentos (nombre, dosis, cantidad_restante, hora, especificaciones, dias_restantes, usuario) VALUES (?,?,?,?,?,?,?)", 
        [nombre, dosis, cantidad, hora, especificaciones || '', parseInt(dias) || 1, req.session.usuario]);
    res.json({ success: true });
});

app.put('/api/medicamentos/:id/consumir', requireAuth, async (req, res) => {
    const [rows] = await pool.query("SELECT * FROM datos_medicamentos WHERE id=? AND usuario=?", [req.params.id, req.session.usuario]);
    if (rows.length > 0) {
        let d = rows[0].dias_restantes - 1;
        if (d <= 0) await pool.query("DELETE FROM datos_medicamentos WHERE id=? AND usuario=?", [req.params.id, req.session.usuario]);
        else await pool.query("UPDATE datos_medicamentos SET dias_restantes=? WHERE id=? AND usuario=?", [d, req.params.id, req.session.usuario]);
    }
    res.json({ success: true });
});

app.delete('/api/medicamentos/:id', requireAuth, async (req, res) => {
    await pool.query("DELETE FROM datos_medicamentos WHERE id = ? AND usuario = ?", [req.params.id, req.session.usuario]);
    res.json({ success: true });
});

app.get('/api/citas', requireAuth, async (req, res) => {
    const [rows] = await pool.query("SELECT * FROM agenda_medica WHERE usuario=? ORDER BY fecha_hora ASC", [req.session.usuario]);
    res.json(rows);
});

app.post('/api/citas', requireAuth, async (req, res) => {
    const { doctor, especialidad, fecha_hora, lugar } = req.body;
    await pool.query("INSERT INTO agenda_medica (doctor, especialidad, fecha_hora, lugar, usuario) VALUES (?,?,?,?,?)", 
        [doctor, especialidad, fecha_hora, lugar, req.session.usuario]);
    res.json({ success: true });
});

app.delete('/api/citas/:id', requireAuth, async (req, res) => {
    await pool.query("DELETE FROM agenda_medica WHERE id = ? AND usuario = ?", [req.params.id, req.session.usuario]);
    res.json({ success: true });
});

app.get('/api/contactos', requireAuth, async (req, res) => {
    const [rows] = await pool.query("SELECT * FROM contactos_emergencia");
    res.json(rows);
});

app.post('/api/contactos', requireAuth, async (req, res) => {
    const { nombre, parentesco, telefono } = req.body;
    await pool.query("INSERT INTO contactos_emergencia (nombre, parentesco, telefono) VALUES (?,?,?)", [nombre, parentesco, telefono]);
    res.json({ success: true });
});

app.delete('/api/contactos/:id', requireAuth, async (req, res) => {
    await pool.query("DELETE FROM contactos_emergencia WHERE id = ?", [req.params.id]);
    res.json({ success: true });
});

app.delete('/api/limpiar/todo', requireAuth, async (req, res) => {
    await pool.query("DELETE FROM datos_medicamentos WHERE usuario=?", [req.session.usuario]);
    await pool.query("DELETE FROM agenda_medica WHERE usuario=?", [req.session.usuario]);
    await pool.query("DELETE FROM registro_llamadas WHERE usuario=?", [req.session.usuario]);
    res.json({ success: true });
});

app.post('/api/sos', requireAuth, async (req, res) => {
    const now = new Date().toLocaleString();
    await pool.query("INSERT INTO registro_llamadas (contacto_llamado, fecha_hora, usuario) VALUES (?,?,?)", 
        [req.body.contacto_llamado, now, req.session.usuario]);
    res.json({ success: true });
});

// ==========================================
// 🤖 API PARA ARDUINO UNO R4 WIFI
// ==========================================

// El Arduino enviará un mensaje periódico a esta ruta.
app.post('/api/arduino/heartbeat', requireArduinoKey, (req, res) => {
    const body = req.body || {};
    const deviceId = String(body.deviceId || 'uno-r4-01');
    const datos = body.datos || {};

    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(deviceId)) {
        return res.status(400).json({
            success: false,
            message: "deviceId inválido"
        });
    }

    arduinoEstado = {
        deviceId,
        ultimoPing: Date.now(),
        datos
    };

    console.log(`✅ Mensaje recibido desde Arduino: ${deviceId}`);

    res.json({
        success: true,
        message: "Arduino conectado correctamente",
        deviceId,
        fechaServidor: new Date().toISOString()
    });
});

// La página consultará esta ruta para saber si el Arduino está conectado.
app.get('/api/arduino/estado', requireAuth, (req, res) => {
    if (!arduinoEstado.ultimoPing) {
        return res.json({
            configurado: false,
            online: false,
            message: "Todavía no se han recibido mensajes del Arduino"
        });
    }

    const tiempoTranscurrido = Date.now() - arduinoEstado.ultimoPing;
    const segundosSinConexion = Math.floor(tiempoTranscurrido / 1000);
    const online = tiempoTranscurrido <= ARDUINO_TIMEOUT_MS;

    res.json({
        configurado: true,
        online,
        deviceId: arduinoEstado.deviceId,
        ultimoPing: new Date(arduinoEstado.ultimoPing).toISOString(),
        segundosSinConexion,
        datos: arduinoEstado.datos
    });
});

app.listen(PORT, '0.0.0.0', () => console.log(`🚀 Servidor listo en puerto ${PORT}`));
