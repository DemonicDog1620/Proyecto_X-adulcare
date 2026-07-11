#include <WiFiS3.h>
#include <ArduinoHttpClient.h>
#include "arduino_secrets.h"

const int SERVER_PORT = 443;
const unsigned long HEARTBEAT_INTERVAL_MS = 30000;

WiFiSSLClient wifiClient;
HttpClient httpClient(wifiClient, SECRET_SERVER, SERVER_PORT);
unsigned long ultimoHeartbeat = 0;

void conectarWiFi() {
  Serial.print("Conectando a Wi-Fi: ");
  Serial.println(SECRET_SSID);

  while (WiFi.status() != WL_CONNECTED) {
    WiFi.begin(SECRET_SSID, SECRET_PASS);
    Serial.print(".");
    delay(5000);
  }

  Serial.println();
  Serial.println("Wi-Fi conectado.");
  Serial.print("IP local: ");
  Serial.println(WiFi.localIP());
}

void enviarHeartbeat() {
  String json = "{";
  json += "\"deviceId\":\"uno-r4-01\",";
  json += "\"datos\":{";
  json += "\"uptime\":" + String(millis() / 1000) + ",";
  json += "\"origen\":\"Arduino UNO R4 WiFi\"";
  json += "}}";

  httpClient.beginRequest();
  httpClient.post("/api/arduino/heartbeat");
  httpClient.sendHeader("Content-Type", "application/json");
  httpClient.sendHeader("X-Device-Key", SECRET_API_KEY);
  httpClient.sendHeader("Content-Length", json.length());
  httpClient.beginBody();
  httpClient.print(json);
  httpClient.endRequest();

  int codigoHttp = httpClient.responseStatusCode();
  String respuesta = httpClient.responseBody();

  Serial.print("Codigo HTTP: ");
  Serial.println(codigoHttp);
  Serial.print("Respuesta: ");
  Serial.println(respuesta);
  httpClient.stop();
}

void setup() {
  Serial.begin(115200);
  unsigned long inicio = millis();
  while (!Serial && millis() - inicio < 5000) delay(100);

  conectarWiFi();
  enviarHeartbeat();
  ultimoHeartbeat = millis();
}

void loop() {
  if (WiFi.status() != WL_CONNECTED) {
    conectarWiFi();
    enviarHeartbeat();
    ultimoHeartbeat = millis();
  }

  if (millis() - ultimoHeartbeat >= HEARTBEAT_INTERVAL_MS) {
    enviarHeartbeat();
    ultimoHeartbeat = millis();
  }

  delay(100);
}
