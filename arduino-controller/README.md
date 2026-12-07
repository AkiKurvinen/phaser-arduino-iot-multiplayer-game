# Arduino UNO R4 WiFi game controller

The controller publishes steering and acceleration over MQTT. It creates a
player if the username is not already in the lobby. A browser can join with
the same username and lobby to take over that player, including its score.

## Wiring

- Connect a potentiometer's outer pins to 5V and GND, and its wiper to A0.
- Connect a momentary button between D4 and GND. The sketch enables the
  internal pull-up.
- Connect an optional reverse button between D5 and GND. Hold it to reverse;
   it overrides the forward button while pressed.
- The potentiometer center is neutral; turning it left or right rotates the
   ship proportionally. Swap its outer wires if the direction is reversed.
   Pressing the D4 button accelerates; the D5 button reverses.

## Setup

1. Copy `arduino-iot/R4WiFi_secrets-example.h` to `R4WiFi_secrets.h` and
   fill in the WiFi credentials.
2. In `arduino-iot/main.cpp`, set `mqttServer` to the broker's network IP
   address (not `localhost`), and set `username` and `lobby` to the values
   to use in the game. Use 1–32 ASCII letters, digits, underscores or hyphens
   for each. Configure a distinct username for each controller.
3. Install ArduinoMqttClient and the Arduino UNO R4 WiFi board package in
   Arduino IDE, add the secrets file to the sketch, and upload the code.
4. Start the broker and game server with `MQTT_URL` configured as described
   in the [game README](../phaser-game/README.md). The Arduino, broker and
   browser must be able to reach their respective hosts; allow broker port
   1883 through the host firewall if needed.

The controller sends input every 100 ms. Its MQTT connection retries on
failure. If messages stop, controller input expires after 750 ms and an
MQTT-only player is removed after 30 seconds. Open Serial Monitor at 115200
baud to inspect connection errors.

Use the controller only on a trusted network or with broker authentication and
topic access controls; the example does not configure MQTT credentials or TLS.
