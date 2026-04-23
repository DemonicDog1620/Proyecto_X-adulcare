require('dotenv').config();
const mysql = require('mysql2/promise');

// 🔄 CONFIGURACIÓN COORDINADA CON PANEL DE RAILWAY (FOTO)
// Usamos los nombres exactos: MYSQLHOST, MYSQLUSER, etc.
const pool = mysql.createPool({
    host: process.env.MYSQLHOST,
    user: process.env.MYSQLUSER,
    password: process.env.MYSQLPASSWORD,
    database: process.env.MYSQLDATABASE,
    port: process.env.MYSQLPORT || 3306,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

pool.getConnection()
    .then(connection => {
        console.log('✅ Conexión exitosa a MySQL de Railway.');
        connection.release();
    })
    .catch(err => {
        console.error('❌ Error de conexión (Verifica las Variables en Railway):', err.message);
    });

module.exports = pool;
