# Phaser Arduino IoT multiplayer game
Arduino UNO R4 WiFi controlled near real-time multiplayer game with Phaser 4 and socket io.  
repo: phaser-arduino-iot-multiplayer-game 

## Run project

Install Node.js 24. From the repository root, start these in separate terminals:

1. **MQTT broker and controller simulator**
```bash
cd mqtt-broker
npm install
node mock-broker.js
```
2. **Game server and MQTT bridge**
```bash
cd phaser-game
npm install
export MQTT_URL="mqtt://localhost:1883"
npm start
```

Open the [controller simulator](http://127.0.0.1:3001) and click **Connect**
to create `Player1` in lobby `default`. To watch, open
[the game](http://localhost:8080/start.html), select that lobby and choose
**Watch as spectator**. To play in the browser, join with the same username
and lobby.

Alternatively, set up a [physical Arduino controller](arduino-controller/README.md).

The mock broker is unauthenticated; use it only on a trusted network.

## Architecture
**Arduino game controller**  
- Arduino -> MQTT broker -> Node.js bridge -> Socket.IO -> game client

**Game screen spectator**  
- Open http://localhost:8080/start.html and select "Watch as spectator".
