#include <WiFiS3.h>
#include <LiquidCrystal.h>
#include <ArduinoJson.h>
#include <ArduinoHttpClient.h>
#include "arduino_secrets.h"

// ==========================================
// CONFIGURACIÓN DESDE ARDUINO_SECRETS.H
// ==========================================
// Se usan automáticamente las credenciales de tu archivo de secretos

// Tu Railway usa HTTPS seguro por el puerto 443
WiFiSSLClient sslClient; 
HttpClient httpClient = HttpClient(sslClient, SECRET_SERVER, 443);

// ==========================================
// ASIGNACIÓN DE PINES (Originales de tu equipo)
// ==========================================
// Pantalla LCD (RS, E, D4, D5, D6, D7)
LiquidCrystal lcd(12, 11, 6, 5, 4, 3);

// Pines del Display de 7 Segmentos (A, B, C, D, E, F, G)
const int segA = A1;
const int segB = A2;
const int segC = A3;
const int segD = A4;
const int segE = A5;
const int segF = 0; // Desconectar al subir código
const int segG = 1; // Desconectar al subir código

// Botones, LEDs y Alertas
const int pinBotonAlarma   = 7;
const int pinBotonStandby  = 8;
const int pinBotonSOS      = A0; 
const int pinBuzzer        = 9;
const int pinLedVerde      = 13;
const int pinLedRojo       = 2;
const int pinLedAlarma     = 10;

// Variables globales para el tratamiento
String nombrePaciente = "Cargando...";
String nombreFarmaco  = "";
int dosisPastillas    = 0;
String horarioAlarma  = "00:00";

unsigned long ultimaConexion = 0;
const unsigned long intervaloSincronizacion = 60000; // Sincroniza cada 1 minuto (60000 ms)

void setup() {
  Serial.begin(115200);

  // Configurar pines de salida
  pinMode(segA, OUTPUT); pinMode(segB, OUTPUT); pinMode(segC, OUTPUT);
  pinMode(segD, OUTPUT); pinMode(segE, OUTPUT); pinMode(segF, OUTPUT); pinMode(segG, OUTPUT);
  pinMode(pinBuzzer, OUTPUT); pinMode(pinLedVerde, OUTPUT); 
  pinMode(pinLedRojo, OUTPUT); pinMode(pinLedAlarma, OUTPUT);

  // Configurar botones con resistencia Pull-Up interna
  pinMode(pinBotonAlarma, INPUT_PULLUP);
  pinMode(pinBotonStandby, INPUT_PULLUP);
  pinMode(pinBotonSOS, INPUT_PULLUP);

  // Iniciar Pantalla LCD
  lcd.begin(16, 2);
  lcd.print("Iniciando...");

  // Conectar al WiFi del celular
  conectarWiFi();
  
  // Primera descarga de datos desde Railway
  obtenerDatosTratamiento();
}

void loop() {
  // 1. Monitorear el Botón SOS de Emergencia
  if (digitalRead(pinBotonSOS) == LOW) {
    delay(200); // Evitar rebote del botón
    enviarAlertaSOS();
  }

  // 2. Sincronizar con la web automáticamente cada cierto tiempo
  if (millis() - ultimaConexion > intervaloSincronizacion) {
    obtenerDatosTratamiento();
  }

  // 3. Mostrar información actual en la pantalla LCD
  lcd.setCursor(0, 0);
  lcd.print("Pac: " + nombrePaciente.substring(0, 11)); // Corta el nombre para que quepa
  lcd.setCursor(0, 1);
  lcd.print("Alm: " + horarioAlarma + " D:" + String(dosisPastillas));

  delay(100);
}

// ==========================================
// FUNCIONES DE COMUNICACIÓN INTERNET FUSIONADAS
// ==========================================

void conectarWiFi() {
  lcd.clear();
  lcd.print("Conectando WiFi");
  digitalWrite(pinLedRojo, HIGH); // Rojo mientras conecta
  
  Serial.print("Intentando conectar a la red: ");
  Serial.println(SECRET_SSID);

  while (WiFi.status() != WL_CONNECTED) {
    WiFi.begin(SECRET_SSID, SECRET_PASS);
    delay(4000); // Espera 4 segundos para intentar conectar
    Serial.print(".");
  }
  
  digitalWrite(pinLedRojo, LOW);
  digitalWrite(pinLedVerde, HIGH); // Verde cuando conecta con éxito
  lcd.clear();
  lcd.print("WiFi Conectado!");
  Serial.println("\n¡Wi-Fi conectado con éxito!");
  delay(1500);
}

void obtenerDatosTratamiento() {
  ultimaConexion = millis();
  Serial.println("Conectando a Railway para sincronizar datos...");
  
  // Realiza la petición por HTTPS seguro
  httpClient.beginRequest();
  httpClient.get("/api/arduino/datos"); 
  httpClient.sendHeader("Authorization", SECRET_API_KEY); // Cabecera de seguridad
  httpClient.endRequest();

  int statusCode = httpClient.responseStatusCode();
  String respuesta = httpClient.responseBody();
  
  if (statusCode == 200) {
    Serial.println("Datos JSON recibidos con éxito.");
    
    // Decodificar el JSON usando ArduinoJson
    JsonDocument doc;
    DeserializationError error = deserializeJson(doc, respuesta);

    if (!error) {
      nombrePaciente = doc["paciente"].as<String>();
      nombreFarmaco  = doc["farmaco"].as<String>();
      dosisPastillas = doc["dosis"].as<int>();
      horarioAlarma  = doc["horario"].as<String>();
    } else {
      Serial.print("Error al deserializar JSON: ");
      Serial.println(error.c_str());
    }
  } else {
    Serial.print("Error en servidor web. Código HTTP: ");
    Serial.println(statusCode);
  }
}

void enviarAlertaSOS() {
  lcd.clear();
  lcd.print("¡ENVIANDO SOS!");
  digitalWrite(pinLedAlarma, HIGH);
  Serial.println("¡Botón SOS presionado! Enviando alerta a Railway...");
  
  String jsonSOS = "{\"alerta\":true}";

  // Realiza el POST por HTTPS seguro a Railway
  httpClient.beginRequest();
  httpClient.post("/api/arduino/sos");
  httpClient.sendHeader("Content-Type", "application/json");
  httpClient.sendHeader("Authorization", SECRET_API_KEY);
  httpClient.sendHeader("Content-Length", jsonSOS.length());
  httpClient.endRequest();
  httpClient.print(jsonSOS);

  int statusCode = httpClient.responseStatusCode();
  Serial.print("Estado de respuesta SOS: ");
  Serial.println(statusCode);
  
  delay(2000);
  digitalWrite(pinLedAlarma, LOW);
  lcd.clear();
}