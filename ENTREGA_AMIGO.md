# Entrega del proyecto AdultCare

## Accesos
- GitHub: agregar como colaborador.
- Railway: agregar como miembro Editor.

## Flujo de trabajo
```powershell
git clone https://github.com/TU-USUARIO/Proyecto_X-adulcare.git
cd Proyecto_X-adulcare
git switch arduino-integration
git pull
git switch -c arduino-hardware
```

Abrir `arduino/AdultCare_Arduino/AdultCare_Arduino.ino` y seguir `arduino/README_ARDUINO.md`.

## No compartir por GitHub
- Contraseña Wi-Fi
- ARDUINO_API_KEY
- SESSION_SECRET
- MYSQLPASSWORD
- arduino_secrets.h
- archivos .env

## Prueba final
- Monitor Serial: HTTP 200.
- `/api/arduino/estado`: `online: true`.
- Tarjeta de AdultCare: verde.
