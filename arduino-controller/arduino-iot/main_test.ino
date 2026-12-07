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

// Steering: single HC-SR04 ultrasonic sensor
const int trigPin = 9;
const int echoPin = 10;

// Hand distance (cm) mapping: centerCm = straight, +/- rangeCm = full left/right
const float centerCm = 20.0f;
const float rangeCm = 15.0f;          // 5 cm .. 35 cm usable range
const unsigned long echoTimeoutUs = 12000;  // ~2 m max, keeps loop responsive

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

// Returns distance in cm, or -1 if no echo received
float readDistanceCm() {
  digitalWrite(trigPin, LOW);
  delayMicroseconds(2);
  digitalWrite(trigPin, HIGH);
  delayMicroseconds(10);
  digitalWrite(trigPin, LOW);

  unsigned long duration = pulseIn(echoPin, HIGH, echoTimeoutUs);
  if (duration == 0) return -1.0f;
  return duration * 0.0343f / 2.0f;
}

void setup() {
  Serial.begin(115200);
  pinMode(trigPin, OUTPUT);
  pinMode(echoPin, INPUT);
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

    float distance = readDistanceCm();
    float turn = 0;
    if (distance >= 0) {
      turn = (distance - centerCm) / rangeCm;
      turn = constrain(turn, -1.0f, 1.0f);
      if (abs(turn) < 0.08f) {
        turn = 0;
      }
    }
    const bool accelerate = true;  // always on

    mqttClient.beginMessage(topic);
    mqttClient.print("{\"lobby\":\"");
    mqttClient.print(lobby);
    mqttClient.print("\",\"username\":\"");
    mqttClient.print(username);
    mqttClient.print("\",\"turn\":");
    mqttClient.print(turn, 3);
    mqttClient.print(",\"accelerate\":");
    mqttClient.print(accelerate ? "true" : "false");
    mqttClient.print("}");
    if (!mqttClient.endMessage()) {
      Serial.println("Failed to publish controller input");
    }
  }
}