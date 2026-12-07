#include "R4WiFi_secrets.h"
#include <WiFiS3.h>
#include <ArduinoMqttClient.h>

const char* ssid = SECRET_SSID;
const char* password = SECRET_PASS;
const char* mqttServer = SECRET_MQTT_SERVER;
const int mqttPort = SECRET_MQTT_PORT;
const char* lobby = "default";
const char* username = "Player1";
const char* topic = "game/controllers";

const int steeringPin = A0;
const int acceleratePin = 4;
const int reversePin = 5;
const unsigned long interval = 100;
unsigned long previousMillis = 0;

WiFiClient wifiClient;
MqttClient mqttClient(wifiClient);

void connectToWiFi() {
  while (WiFi.status() != WL_CONNECTED) {
    Serial.println("Connecting to WiFi...");
    WiFi.begin(ssid, password);
    delay(5000);
  }
  Serial.println("Connected to WiFi");
}

bool connectToMqtt() {
  String clientId = String("controller-") + lobby + "-" + username;
  mqttClient.setId(clientId);
  if (!mqttClient.connect(mqttServer, mqttPort)) {
    Serial.print("MQTT connection failed: ");
    Serial.println(mqttClient.connectError());
    return false;
  }
  Serial.println("Connected to MQTT broker");
  return true;
}

void setup() {
  Serial.begin(115200);
  pinMode(acceleratePin, INPUT_PULLUP);
  pinMode(reversePin, INPUT_PULLUP);
  analogReadResolution(10);
  connectToWiFi();
}

void loop() {
  if (WiFi.status() != WL_CONNECTED) {
    connectToWiFi();
  }
  if (!mqttClient.connected()) {
    if (!connectToMqtt()) {
      delay(5000);
      return;
    }
  }
  mqttClient.poll();

  unsigned long currentMillis = millis();
  if (currentMillis - previousMillis >= interval) {
    previousMillis = currentMillis;

    float turn = (analogRead(steeringPin) - 511.5f) / 511.5f;
    turn = constrain(turn, -1.0f, 1.0f);
    if (abs(turn) < 0.08f) {
      turn = 0;
    }
    float speed = digitalRead(acceleratePin) == LOW ? 1.0f : 0.0f;
    if (digitalRead(reversePin) == LOW) {
      speed = -1.0f;
    }

    mqttClient.beginMessage(topic);
    mqttClient.print("{\"lobby\":\"");
    mqttClient.print(lobby);
    mqttClient.print("\",\"username\":\"");
    mqttClient.print(username);
    mqttClient.print("\",\"turn\":");
    mqttClient.print(turn, 3);
    mqttClient.print(",\"speed\":");
    mqttClient.print(speed, 1);
    mqttClient.print("}");
    if (!mqttClient.endMessage()) {
      Serial.println("Failed to publish controller input");
    }
  }
}
