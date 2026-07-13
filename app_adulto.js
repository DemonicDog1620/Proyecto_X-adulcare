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

// Estado temporal del Arduino. Se reinicia cuando Railway vuelve a desplegar.
let arduinoEstado = {
    deviceId: null,
    ultimoPing: null,
    datos: {}
};

const ARDUINO_TIMEOUT_MS = 90 * 1000;

// Railway funciona detrás de un proxy.
app.set('trust proxy', 1);

app.use(helmet({ contentSecurityPolicy: false }));

const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 600,
    message: 'Demasiadas peticiones. Intenta más tarde.'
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
// RUTAS DE NAVEGACIÓN
// ==========================================

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'login.html'));
});

app.get('/registro', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'registro.html'));
});

app.get('/dashboard', (req, res) => {
    if (!req.session.usuario) {
        return res.redirect('/');
    }

    return res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.use(express.static(path.join(__dirname, 'public')));

// ==========================================
// MIDDLEWARE DE SEGURIDAD
// ==========================================

const requireAuth = (req, res, next) => {
    if (!req.session.usuario) {
        return res.status(401).json({
            success: false,
            message: 'Sesión expirada'
        });
    }

    return next();
};

const requireArduinoKey = (req, res, next) => {
    const claveConfigurada = process.env.ARDUINO_API_KEY;
    const claveRecibida = req.get('X-Device-Key');

    if (!claveConfigurada) {
        return res.status(503).json({
            success: false,
            message: 'ARDUINO_API_KEY no está configurada en el servidor'
        });
    }

    if (!claveRecibida || claveRecibida !== claveConfigurada) {
        return res.status(401).json({
            success: false,
            message: 'Dispositivo no autorizado'
        });
    }

    return next();
};

// ==========================================
// CREAR Y VERIFICAR TABLAS DE MYSQL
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
    } catch (error) {
        console.error(
            '❌ Error creando o verificando las tablas:',
            error.message
        );
    } finally {
        if (connection) {
            connection.release();
        }
    }
})();

// ==========================================
// CUENTAS Y SESIONES
// ==========================================

app.post('/api/login', async (req, res) => {
    const { usuario, contraseña } = req.body;

    try {
        const [rows] = await pool.query(
            'SELECT * FROM inicio_sesion WHERE usuario = ?',
            [usuario]
        );

        if (
            rows.length > 0 &&
            await bcrypt.compare(contraseña, rows[0].password)
        ) {
            req.session.usuario = usuario;
            return res.json({ success: true, user: usuario });
        }
    } catch (error) {
        console.error('Error en login:', error.message);
    }

    return res.json({
        success: false,
        message: 'Credenciales inválidas.'
    });
});

app.post('/api/register', async (req, res) => {
    const { usuario, contraseña } = req.body;

    if (!usuario || !contraseña) {
        return res.json({ success: false, message: 'Faltan datos.' });
    }

    try {
        const [existentes] = await pool.query(
            'SELECT id FROM inicio_sesion WHERE usuario = ?',
            [usuario]
        );

        if (existentes.length > 0) {
            return res.json({
                success: false,
                message: 'El usuario ya existe. Elige otro.'
            });
        }

        const hash = await bcrypt.hash(contraseña, 10);

        await pool.query(
            'INSERT INTO inicio_sesion (usuario, password) VALUES (?, ?)',
            [usuario, hash]
        );

        return res.json({ success: true });
    } catch (error) {
        console.error('❌ Error en registro:', error.message);

        return res.json({
            success: false,
            message: 'Error en base de datos. Verifica Railway.'
        });
    }
});

app.post('/api/logout', (req, res) => {
    req.session.destroy(() => {
        res.json({ success: true });
    });
});

app.get('/api/check-session', (req, res) => {
    if (req.session.usuario) {
        return res.json({
            loggedIn: true,
            user: req.session.usuario
        });
    }

    return res.json({ loggedIn: false });
});

// ==========================================
// MEDICAMENTOS
// ==========================================

app.get('/api/medicamentos', requireAuth, async (req, res) => {
    try {
        const [rows] = await pool.query(
            `SELECT *
             FROM datos_medicamentos
             WHERE usuario = ?
             ORDER BY hora ASC`,
            [req.session.usuario]
        );

        return res.json(rows);
    } catch (error) {
        console.error('Error leyendo medicamentos:', error.message);
        return res.status(500).json([]);
    }
});

app.post('/api/medicamentos', requireAuth, async (req, res) => {
    const {
        nombre,
        dosis,
        cantidad,
        hora,
        especificaciones,
        dias
    } = req.body;

    try {
        await pool.query(
            `INSERT INTO datos_medicamentos
             (nombre, dosis, cantidad_restante, hora,
              especificaciones, dias_restantes, usuario)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
                nombre,
                dosis,
                cantidad,
                hora,
                especificaciones || '',
                parseInt(dias, 10) || 1,
                req.session.usuario
            ]
        );

        return res.json({ success: true });
    } catch (error) {
        console.error('Error guardando medicamento:', error.message);
        return res.status(500).json({ success: false });
    }
});

app.put(
    '/api/medicamentos/:id/consumir',
    requireAuth,
    async (req, res) => {
        try {
            const [rows] = await pool.query(
                `SELECT *
                 FROM datos_medicamentos
                 WHERE id = ? AND usuario = ?`,
                [req.params.id, req.session.usuario]
            );

            if (rows.length > 0) {
                const diasRestantes = rows[0].dias_restantes - 1;

                if (diasRestantes <= 0) {
                    await pool.query(
                        `DELETE FROM datos_medicamentos
                         WHERE id = ? AND usuario = ?`,
                        [req.params.id, req.session.usuario]
                    );
                } else {
                    await pool.query(
                        `UPDATE datos_medicamentos
                         SET dias_restantes = ?
                         WHERE id = ? AND usuario = ?`,
                        [
                            diasRestantes,
                            req.params.id,
                            req.session.usuario
                        ]
                    );
                }
            }

            return res.json({ success: true });
        } catch (error) {
            console.error('Error consumiendo medicamento:', error.message);
            return res.status(500).json({ success: false });
        }
    }
);

app.delete('/api/medicamentos/:id', requireAuth, async (req, res) => {
    try {
        await pool.query(
            `DELETE FROM datos_medicamentos
             WHERE id = ? AND usuario = ?`,
            [req.params.id, req.session.usuario]
        );

        return res.json({ success: true });
    } catch (error) {
        console.error('Error eliminando medicamento:', error.message);
        return res.status(500).json({ success: false });
    }
});

// ==========================================
// CITAS
// ==========================================

app.get('/api/citas', requireAuth, async (req, res) => {
    try {
        const [rows] = await pool.query(
            `SELECT *
             FROM agenda_medica
             WHERE usuario = ?
             ORDER BY fecha_hora ASC`,
            [req.session.usuario]
        );

        return res.json(rows);
    } catch (error) {
        console.error('Error leyendo citas:', error.message);
        return res.status(500).json([]);
    }
});

app.post('/api/citas', requireAuth, async (req, res) => {
    const { doctor, especialidad, fecha_hora, lugar } = req.body;

    try {
        await pool.query(
            `INSERT INTO agenda_medica
             (doctor, especialidad, fecha_hora, lugar, usuario)
             VALUES (?, ?, ?, ?, ?)`,
            [
                doctor,
                especialidad,
                fecha_hora,
                lugar,
                req.session.usuario
            ]
        );

        return res.json({ success: true });
    } catch (error) {
        console.error('Error guardando cita:', error.message);
        return res.status(500).json({ success: false });
    }
});

app.delete('/api/citas/:id', requireAuth, async (req, res) => {
    try {
        await pool.query(
            `DELETE FROM agenda_medica
             WHERE id = ? AND usuario = ?`,
            [req.params.id, req.session.usuario]
        );

        return res.json({ success: true });
    } catch (error) {
        console.error('Error eliminando cita:', error.message);
        return res.status(500).json({ success: false });
    }
});

// ==========================================
// CONTACTOS Y SOS DE LA PÁGINA
// ==========================================

app.get('/api/contactos', requireAuth, async (_req, res) => {
    try {
        const [rows] = await pool.query(
            'SELECT * FROM contactos_emergencia'
        );

        return res.json(rows);
    } catch (error) {
        console.error('Error leyendo contactos:', error.message);
        return res.status(500).json([]);
    }
});

app.post('/api/contactos', requireAuth, async (req, res) => {
    const { nombre, parentesco, telefono } = req.body;

    try {
        await pool.query(
            `INSERT INTO contactos_emergencia
             (nombre, parentesco, telefono)
             VALUES (?, ?, ?)`,
            [nombre, parentesco, telefono]
        );

        return res.json({ success: true });
    } catch (error) {
        console.error('Error guardando contacto:', error.message);
        return res.status(500).json({ success: false });
    }
});

app.delete('/api/contactos/:id', requireAuth, async (req, res) => {
    try {
        await pool.query(
            'DELETE FROM contactos_emergencia WHERE id = ?',
            [req.params.id]
        );

        return res.json({ success: true });
    } catch (error) {
        console.error('Error eliminando contacto:', error.message);
        return res.status(500).json({ success: false });
    }
});

app.delete('/api/limpiar/todo', requireAuth, async (req, res) => {
    try {
        await pool.query(
            'DELETE FROM datos_medicamentos WHERE usuario = ?',
            [req.session.usuario]
        );

        await pool.query(
            'DELETE FROM agenda_medica WHERE usuario = ?',
            [req.session.usuario]
        );

        await pool.query(
            'DELETE FROM registro_llamadas WHERE usuario = ?',
            [req.session.usuario]
        );

        return res.json({ success: true });
    } catch (error) {
        console.error('Error limpiando historial:', error.message);
        return res.status(500).json({ success: false });
    }
});

app.post('/api/sos', requireAuth, async (req, res) => {
    try {
        const now = new Date().toLocaleString('es-CL', {
            timeZone: 'America/Santiago'
        });

        await pool.query(
            `INSERT INTO registro_llamadas
             (contacto_llamado, fecha_hora, usuario)
             VALUES (?, ?, ?)`,
            [
                req.body.contacto_llamado || 'Contacto de emergencia',
                now,
                req.session.usuario
            ]
        );

        return res.json({ success: true });
    } catch (error) {
        console.error('Error registrando SOS:', error.message);
        return res.status(500).json({ success: false });
    }
});

// ==========================================
// API DEL ARDUINO
// ==========================================

app.post(
    '/api/arduino/heartbeat',
    requireArduinoKey,
    (req, res) => {
        const body = req.body || {};
        const deviceId = String(body.deviceId || 'uno-r4-01');
        const datos = body.datos || {};

        if (!/^[a-zA-Z0-9_-]{1,64}$/.test(deviceId)) {
            return res.status(400).json({
                success: false,
                message: 'deviceId inválido'
            });
        }

        arduinoEstado = {
            deviceId,
            ultimoPing: Date.now(),
            datos
        };

        console.log(`✅ Mensaje recibido desde Arduino: ${deviceId}`);

        return res.json({
            success: true,
            message: 'Arduino conectado correctamente',
            deviceId,
            fechaServidor: new Date().toISOString()
        });
    }
);

app.get('/api/arduino/estado', requireAuth, (req, res) => {
    if (!arduinoEstado.ultimoPing) {
        return res.json({
            configurado: false,
            online: false,
            message: 'Todavía no se han recibido mensajes del Arduino'
        });
    }

    const tiempoTranscurrido = Date.now() - arduinoEstado.ultimoPing;
    const segundosSinConexion = Math.floor(tiempoTranscurrido / 1000);
    const online = tiempoTranscurrido <= ARDUINO_TIMEOUT_MS;

    return res.json({
        configurado: true,
        online,
        deviceId: arduinoEstado.deviceId,
        ultimoPing: new Date(arduinoEstado.ultimoPing).toISOString(),
        segundosSinConexion,
        datos: arduinoEstado.datos
    });
});

function obtenerHoraChile() {
    return new Intl.DateTimeFormat('en-GB', {
        timeZone: 'America/Santiago',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23'
    }).format(new Date());
}

function convertirHoraAMinutos(hora) {
    const [horasTexto, minutosTexto] = String(hora || '00:00')
        .slice(0, 5)
        .split(':');

    const horas = Number(horasTexto);
    const minutos = Number(minutosTexto);

    return (
        (Number.isFinite(horas) ? horas : 0) * 60 +
        (Number.isFinite(minutos) ? minutos : 0)
    );
}

app.get(
    '/api/arduino/datos',
    requireArduinoKey,
    async (_req, res) => {
        try {
            const usuarioArduino = process.env.ARDUINO_USER;

            if (!usuarioArduino) {
                return res.status(503).json({
                    success: false,
                    message: 'ARDUINO_USER no está configurado en Railway'
                });
            }

            const [medicamentos] = await pool.query(
                `SELECT nombre, dosis, hora
                 FROM datos_medicamentos
                 WHERE usuario = ?
                 ORDER BY hora ASC`,
                [usuarioArduino]
            );

            const horaActual = obtenerHoraChile();

            if (medicamentos.length === 0) {
                return res.json({
                    success: true,
                    paciente: usuarioArduino,
                    farmaco: 'Sin medicamentos',
                    dosis: '',
                    horario: '--:--',
                    horaActual
                });
            }

            const minutosActuales = convertirHoraAMinutos(horaActual);

            let medicamentoSiguiente = medicamentos.find(
                medicamento =>
                    convertirHoraAMinutos(medicamento.hora) >=
                    minutosActuales
            );

            if (!medicamentoSiguiente) {
                medicamentoSiguiente = medicamentos[0];
            }

            return res.json({
                success: true,
                paciente: usuarioArduino,
                farmaco: String(medicamentoSiguiente.nombre || ''),
                dosis: String(medicamentoSiguiente.dosis || ''),
                horario: String(
                    medicamentoSiguiente.hora || '--:--'
                ).slice(0, 5),
                horaActual
            });
        } catch (error) {
            console.error(
                'Error enviando tratamiento al Arduino:',
                error
            );

            return res.status(500).json({
                success: false,
                message: 'No se pudieron obtener los datos del tratamiento'
            });
        }
    }
);

app.post('/api/arduino/sos', requireArduinoKey, async (req, res) => {
    try {
        const usuarioArduino = process.env.ARDUINO_USER;

        if (!usuarioArduino) {
            return res.status(503).json({
                success: false,
                message: 'ARDUINO_USER no está configurado en Railway'
            });
        }

        const now = new Date().toLocaleString('es-CL', {
            timeZone: 'America/Santiago'
        });

        await pool.query(
            `INSERT INTO registro_llamadas
             (contacto_llamado, fecha_hora, usuario)
             VALUES (?, ?, ?)`,
            ['SOS desde Arduino', now, usuarioArduino]
        );

        return res.json({
            success: true,
            message: 'SOS registrado correctamente'
        });
    } catch (error) {
        console.error('Error recibiendo SOS del Arduino:', error.message);

        return res.status(500).json({
            success: false,
            message: 'No se pudo registrar el SOS'
        });
    }
});

app.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 Servidor listo en puerto ${PORT}`);
});
rn// Forzar nuevo despliegue de Railway
