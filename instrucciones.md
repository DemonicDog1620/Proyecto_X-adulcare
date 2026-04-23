# Guía Definitiva: AdultCare Elite con MySQL Workbench 🗄️

He reconstruido toda la conexión y ajustado todos los enlaces para que la información que agregas (pastillas, doctores, contactos SOS) **se guarde en la página y al mismo tiempo en tu base de datos MySQL Workbench**. Almacenarás los datos de por vida en la base de datos y quedarán de respaldo para siempre.

Esta guía te explica de forma muy sencilla cómo activar la parte local para que todo se guarde.

---

## 🟢 Paso 1: Configurar MySQL Workbench

Es vital que la base de datos en Workbench exista para que la página la utilice como su disco duro. Si intentas usar la web sin esto o lo haces mal, "no se guardará la información en la página misma".

1. Abre tu **MySQL Workbench**.
2. Entra a tu conexión principal (`Local instance`).
3. Adentro, arriba a la izquierda, da clic en el icono para **crear un nuevo script (SQL File)** o abre el menú: `File -> Open SQL Script...` y selecciona el archivo `adultocare_db.sql` que te dejé en esta misma carpeta.
4. **Presiona el Rayo Amarillo** ⚡ que aparece arriba para ejecutar el script completo.
   *(Listo, esto te acaba de crear la bóveda "adultocare_db" y todas sus tablas como "inicio_sesion", "agenda_medica", etc.)*

---

## 🟢 Paso 2: Tu Contraseña de MySQL

El sistema trata de conectarse automáticamente, pero si tú le pusiste una contraseña a tu programa MySQL al instalarlo, entonces debes decirle la contraseña a la página:

1. Abre el archivo llamado **`base_datos.js`** en esta misma carpeta.
2. En la línea que dice `password: '',`, cambia y pon la contraseña real de tu MySQL Workbench entre las comillas. Ejemplo: `password: '123456',`. Guarda el archivo (`Ctrl + S`).

---

## 🟢 Paso 3: Encender el Sistema (MUY IMPORTANTE) 🚀

⚠️ **¡NO LE DES DOBLE CLIC A LOS ARCHIVOS HTML DIRECTAMENTE!** ⚠️
Si abres los `.html` con doble clic, los enlaces internos ("del frontend al servidor backend") se rompen y **la información NO SE GUARDARÁ en la página misma**. Tienes que abrirlo haciendo un puente de servidor usando la consola (terminal); de lo contrario las funciones del sitio fallan y no guarda nada.

1. Abre una Terminal/Consola dentro de la carpeta del proyecto.
2. Escribe el siguiente comando y dale **Enter**:
   ```bash
   node app_adulto.js
   ```
3. Si lo hiciste bien, la consola te dirá en letras blancas:
   `✅ Servidor ultra-profesional corriendo en http://localhost:3001`
   `✅ Conexión a MySQL Workbench exitosa. ¡La base de datos está respaldando todo!`

---

## 🟢 Paso 4: ¡Disfrutar el Guardado Perfecto! 💎

1. Abre tu **Navegador Web** (Chrome/Edge/Safari).
2. Escribe literalmente esto arriba en la barra de búsqueda y presiona enter: **`http://localhost:3001`**
3. Entras con el usuario **`abuelo123`** y la clave **`segura456`**.

Ahora:
- Si tú agregas un medicamento en la pestaña *"Medicamentos"*, el programa enviará esta info al `localhost` interno de NodeJS, que a su vez meterá el dato directo al MySQL Workbench y lo reflejará de vuelta a la página con sus propias tablas de html. ¡Nunca más se borrará la info!
- Todos los "enlaces rotos" internos ya han sido enrutados milimétricamente.
