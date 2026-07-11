# Configuración del Arduino UNO R4 WiFi

1. Instalar Arduino IDE 2.
2. Instalar el paquete de placas `Arduino UNO R4 Boards`.
3. Seleccionar `Arduino UNO R4 WiFi` y su puerto COM.
4. Instalar la biblioteca `ArduinoHttpClient`.
5. Copiar `arduino_secrets.example.h` como `arduino_secrets.h`.
6. Completar SSID, contraseña Wi-Fi, dominio Railway y ARDUINO_API_KEY.
7. Abrir `AdultCare_Arduino.ino`, verificar y subir.
8. Abrir el Monitor Serial a 115200 baudios.
9. Confirmar `Codigo HTTP: 200`.
10. Verificar que AdultCare muestre el Arduino en línea.

No subir `arduino_secrets.h` a GitHub.
