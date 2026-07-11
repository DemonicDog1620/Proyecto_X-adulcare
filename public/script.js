/* 
   =======================================================
   🚀 SCRIPT BLINDADO - ADULTCARE ELITE 
   ======================================================= */

let currentUser = null;

// --- VERIFICACIÓN DE SESIÓN INICIAL (SEGURA) ---
async function checkAuth() {
    try {
        const res = await fetch('/api/check-session');
        const data = await res.json();
        if (!data.loggedIn) {
            window.location.href = 'login.html';
        } else {
            currentUser = data.user;
            inicializarApp();
        }
    } catch (e) {
        window.location.href = 'login.html';
    }
}

window.cerrarSesion = async () => {
    await fetch('/api/logout', { method: 'POST' });
    window.location.href = 'login.html';
};

// --- NAVEGACIÓN ---
window.switchTab = (tabId, btnElement) => {
    document.querySelectorAll('.tab-content').forEach(tab => tab.classList.remove('active'));
    document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.remove('active'));
    document.getElementById(tabId).classList.add('active');
    btnElement.classList.add('active');
};

window.cerrarAlertaTTS = (btn) => {
    const card = btn.closest('.tts-alert-card');
    if (card) {
        card.style.opacity = '0';
        card.style.transform = 'scale(0.8)';
        setTimeout(() => {
            card.remove();
            const modal = document.getElementById('tts-modal');
            if (modal && modal.querySelectorAll('.tts-alert-card').length === 0) {
                modal.classList.remove('active');
                if (window.speechSynthesis) window.speechSynthesis.cancel();
            }
        }, 300);
    }
};

function inicializarApp() {
    const timelineContainer = document.getElementById("horario-timeline");
    const listaPastillas = document.getElementById("lista-pastillas");
    const listaCitas = document.getElementById("lista-citas");
    const gridContactos = document.getElementById("grid-contactos");

    // --- AVATAR ---
    const userAvatar = document.getElementById("user-avatar");
    if (userAvatar && currentUser) {
        userAvatar.textContent = currentUser.charAt(0).toUpperCase();
        userAvatar.title = "Cuenta activa: " + currentUser;
    }

    // --- UTILS ---
    function showToast(msg, type = 'info') {
        const toast = document.getElementById("sos-alerta");
        if (toast) {
            toast.textContent = msg;
            toast.style.display = 'block';
            toast.style.background = type === 'error' ? 'rgba(239, 68, 68, 0.95)' : 'rgba(16, 185, 129, 0.95)';
            setTimeout(() => toast.style.display = 'none', 3500);
        }
    }

    // --- ALARMAS ---
    const alarmasDisparadas = new Set();
    async function verificarAlarmas() {
        const ahora = new Date();
        const horaActual = ahora.getHours().toString().padStart(2, '0') + ':' + ahora.getMinutes().toString().padStart(2, '0');
        try {
            const meds = await (await fetch(`/api/medicamentos`)).json();
            for (const m of meds) {
                if (m.hora === horaActual && !alarmasDisparadas.has(`med_${m.id}`)) {
                    alarmasDisparadas.add(`med_${m.id}`);
                    showAlarmModal(m);
                    await fetch(`/api/medicamentos/${m.id}/consumir`, { method: 'PUT' });
                    refreshAll();
                }
            }
            const citas = await (await fetch(`/api/citas`)).json();
            for (const c of citas) {
                const fC = new Date(c.fecha_hora);
                if (fC.toDateString() === ahora.toDateString() && Math.abs(fC - ahora) < 60000 && !alarmasDisparadas.has(`cita_${c.id}`)) {
                    alarmasDisparadas.add(`cita_${c.id}`);
                    showAlarmModal(c, true);
                    await fetch(`/api/citas/${c.id}`, { method: 'DELETE' });
                    refreshAll();
                }
            }
        } catch(e) {}
    }
    setInterval(verificarAlarmas, 10000);

    function showAlarmModal(item, isCita = false) {
        const modal = document.getElementById('tts-modal');
        if (!modal) return;
        const title = isCita ? '⏰ ¡Cita Médica!' : '⏰ ¡Medicamento!';
        let timeStr = isCita ? new Date(item.fecha_hora).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'}) : (item.hora || '');
        const msgHTML = isCita 
            ? `<span style="color:var(--accent); font-weight:bold;">A las ${timeStr}</span><br>Cita con ${item.doctor}` 
            : `<span style="color:var(--accent); font-weight:bold;">A las ${timeStr}</span><br>${item.nombre}`;
            
        const card = document.createElement('div');
        card.className = 'tts-alert-card';
        card.innerHTML = `
            <i class="${isCita ? 'fa-solid fa-user-doctor' : 'fa-solid fa-pills'} tts-bell"></i>
            <h2>${title}</h2>
            <p>${msgHTML}</p>
            <button class="btn-primary" onclick="cerrarAlertaTTS(this)">¡Entendido!</button>
        `;
        modal.prepend(card);
        modal.classList.add('active');

        if (window.speechSynthesis) {
            const ut = new SpeechSynthesisUtterance(`${title}. ${isCita ? 'Cita con ' + item.doctor : item.nombre}`);
            ut.lang = 'es-ES';
            ut.rate = 0.8;
            window.speechSynthesis.speak(ut);
        }
    }
// --- ESTADO DEL ARDUINO ---
function formatearTiempoArduino(segundos) {
    const totalSegundos = Number(segundos) || 0;

    if (totalSegundos < 60) {
        return `${totalSegundos} segundos`;
    }

    const minutos = Math.floor(totalSegundos / 60);

    if (minutos < 60) {
        return `${minutos} minuto${minutos === 1 ? '' : 's'}`;
    }

    const horas = Math.floor(minutos / 60);
    return `${horas} hora${horas === 1 ? '' : 's'}`;
}

async function cargarEstadoArduino() {
    const card = document.getElementById('arduino-status-card');
    const title = document.getElementById('arduino-status-title');
    const badge = document.getElementById('arduino-status-badge');
    const detail = document.getElementById('arduino-status-detail');

    if (!card || !title || !badge || !detail) {
        return;
    }

    function cambiarEstado(tipo, titulo, textoBadge, detalle) {
        card.classList.remove(
            'arduino-status-online',
            'arduino-status-offline',
            'arduino-status-waiting',
            'arduino-status-error'
        );

        card.classList.add(`arduino-status-${tipo}`);
        title.textContent = titulo;
        badge.textContent = textoBadge;
        detail.textContent = detalle;
    }

    try {
        const response = await fetch('/api/arduino/estado', {
            cache: 'no-store'
        });

        if (response.status === 401) {
            window.location.href = 'login.html';
            return;
        }

        if (!response.ok) {
            throw new Error(`Error HTTP ${response.status}`);
        }

        const estado = await response.json();

        if (!estado.configurado) {
            cambiarEstado(
                'waiting',
                'Arduino todavía no configurado',
                'Esperando',
                'El servidor aún no ha recibido el primer mensaje del dispositivo.'
            );

            return;
        }

        const dispositivo = estado.deviceId || 'Arduino UNO R4 WiFi';
        const tiempo = formatearTiempoArduino(
            estado.segundosSinConexion
        );

        const mensajePrueba = estado.datos?.mensaje
            ? ` · ${estado.datos.mensaje}`
            : '';

        if (estado.online) {
            cambiarEstado(
                'online',
                'Arduino conectado',
                'En línea',
                `${dispositivo} · último mensaje hace ${tiempo}${mensajePrueba}`
            );
        } else {
            cambiarEstado(
                'offline',
                'Arduino desconectado',
                'Sin conexión',
                `${dispositivo} · último mensaje hace ${tiempo}`
            );
        }
    } catch (error) {
        console.error('Error consultando el Arduino:', error);

        cambiarEstado(
            'error',
            'Error consultando el Arduino',
            'Error',
            'No fue posible obtener el estado desde el servidor.'
        );
    }
}
    // --- CARGA DE DATOS ---
    async function refreshAll() {
        cargarHorario();
        cargarPastillas();
        cargarCitas();
        cargarContactos();
        cargarEstadoArduino();
    }

    async function cargarHorario() {
        if (!timelineContainer) return;
        try {
            const [meds, citas] = await Promise.all([
                fetch('/api/medicamentos').then(r => r.json()),
                fetch('/api/citas').then(r => r.json())
            ]);
            const total = [
                ...meds.map(m => ({...m, api:'medicamentos', icon:'fa-pills'})),
                ...citas.map(c => ({...c, api:'citas', icon:'fa-user-doctor', hora: new Date(c.fecha_hora).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'})}))
            ].sort((a,b) => (a.hora || '').localeCompare(b.hora || ''));

            if (total.length === 0) {
                timelineContainer.innerHTML = '<p style="text-align:center; opacity:0.6; padding:40px">☕ Todo al día por hoy.</p>';
                return;
            }
            timelineContainer.innerHTML = total.map(a => `
                <div class="timeline-card">
                    <div class="timeline-time">${a.hora}</div>
                    <div class="timeline-details">
                        <h3><i class="fa-solid ${a.icon}"></i> ${a.nombre || a.doctor}</h3>
                        <p>${a.dosis || a.especialidad}</p>
                    </div>
                    <button class="btn-icon btn-delete" data-api="${a.api}" data-id="${a.id}" data-nombre="${a.nombre || a.doctor}">
                        <i class="fa-solid fa-trash-can"></i>
                    </button>
                </div>
            `).join('');
        } catch(e) { console.error("Error cargando horario", e); }
    }

    async function cargarPastillas() {
        if (!listaPastillas) return;
        const meds = await (await fetch('/api/medicamentos')).json();
        listaPastillas.innerHTML = meds.map(m => `
            <li>
                <div class="info-texto">
                    <h3>${m.hora} - ${m.nombre}</h3>
                    <p>${m.dosis} ${m.especificaciones ? '| ' + m.especificaciones : ''}</p>
                </div>
                <button class="btn-icon btn-delete" data-api="medicamentos" data-id="${m.id}" data-nombre="${m.nombre}">
                    <i class="fa-solid fa-trash-can"></i>
                </button>
            </li>
        `).join('');
    }

    async function cargarCitas() {
        if (!listaCitas) return;
        const citas = await (await fetch('/api/citas')).json();
        listaCitas.innerHTML = citas.map(c => `
            <li>
                <div class="info-texto">
                    <h3>${new Date(c.fecha_hora).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'})} - ${c.doctor}</h3>
                    <p>${c.especialidad} en ${c.lugar}</p>
                </div>
                <button class="btn-icon btn-delete" data-api="citas" data-id="${c.id}" data-nombre="${c.doctor}">
                    <i class="fa-solid fa-rectangle-xmark"></i>
                </button>
            </li>
        `).join('');
    }

    async function cargarContactos() {
        if (!gridContactos) return;
        const contacts = await (await fetch('/api/contactos')).json();
        gridContactos.innerHTML = contacts.map(c => `
            <div class="contact-card ${c.parentesco}">
                <button class="btn-borrar-sos" data-api="contactos" data-id="${c.id}" data-nombre="${c.nombre}">
                    <i class="fa-solid fa-xmark"></i>
                </button>
                <i class="fa-solid fa-house-user" style="font-size:2.5rem; margin-bottom:15px; opacity:0.3"></i>
                <h3>${c.nombre}</h3>
                <p>${c.parentesco}</p>
                <a href="tel:${c.telefono}" class="btn-llamar"><i class="fa-solid fa-phone"></i> Llamar</a>
            </div>
        `).join('');
    }

    // --- EVENTOS ---
    document.addEventListener("click", async (e) => {
        const btn = e.target.closest(".btn-delete, .btn-borrar-sos, .btn-clear-all");
        if (!btn) return;
        if (!btn.dataset.confirmed) {
            btn.dataset.confirmed = "true";
            btn.style.borderColor = "var(--danger)";
            setTimeout(() => { if(btn) delete btn.dataset.confirmed; btn.style.borderColor=""; }, 3000);
            return;
        }

        if (btn.classList.contains("btn-clear-all")) {
            const res = await fetch(`/api/limpiar/todo`, { method: 'DELETE' });
            if (res.ok) { showToast("Historial limpiado"); refreshAll(); }
        } else {
            const { api, id, nombre } = btn.dataset;
            const res = await fetch(`/api/${api}/${id}`, { method: 'DELETE' });
            if (res.ok) { showToast(`Eliminado: ${nombre}`); refreshAll(); }
        }
    });

    // --- FORMULARIOS ---
    document.getElementById("form-pastilla")?.addEventListener("submit", async (e) => {
        e.preventDefault();
        await fetch('/api/medicamentos', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                nombre: document.getElementById("nombre").value,
                dosis: document.getElementById("dosis").value,
                cantidad: document.getElementById("cantidad").value,
                hora: document.getElementById("hora").value,
                especificaciones: document.getElementById("especificaciones")?.value,
                dias: document.getElementById("dias")?.value || 1
            })
        });
        e.target.reset();
        refreshAll();
        showToast("Medicamento guardado");
    });

    document.getElementById("form-cita")?.addEventListener("submit", async (e) => {
        e.preventDefault();
        await fetch('/api/citas', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                doctor: document.getElementById("doctor").value,
                especialidad: document.getElementById("especialidad").value,
                fecha_hora: document.getElementById("fecha_hora_cita").value,
                lugar: document.getElementById("lugar").value
            })
        });
        e.target.reset();
        refreshAll();
        showToast("Cita registrada");
    });

    document.getElementById("form-contacto")?.addEventListener("submit", async (e) => {
        e.preventDefault();
        await fetch('/api/contactos', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                nombre: document.getElementById("contacto_nombre").value,
                parentesco: document.getElementById("contacto_parentesco").value,
                telefono: document.getElementById("contacto_telefono").value
            })
        });
        e.target.reset();
        refreshAll();
        showToast("Contacto añadido");
    });

    setInterval(cargarEstadoArduino, 15000);
    refreshAll();
}

// Iniciar protección
checkAuth();
