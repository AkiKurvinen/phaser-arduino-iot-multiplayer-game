# MQTT Express Demo
- Mock MQTT service locally
- Send messages and listen MQTT topic 

## Installation
```bash
npm install
```
*Start each service in separate terminal*  

Start broker
```bash
node mock-broker.js
```
Note for older Node versions: node --experimental-require-module mock-broker.js  

The broker also serves the Arduino controller simulator at
[http://127.0.0.1:3001](http://127.0.0.1:3001). Start the game server with
`MQTT_URL=mqtt://localhost:1883`, then enter a lobby and username in the
simulator and click Connect to create a player. A browser can join with the
same lobby and username to take over that player. The slider
simulates the A0 potentiometer; hold the button to simulate D4. Messages are
published every 100 ms. The simulator is available only on the broker host.

The TCP broker port defaults to 1883 (`MQTT_PORT`), and the simulator's HTTP
and MQTT-over-WebSocket port defaults to 3001 (`SIMULATOR_PORT`).

Start publisher
```bash
node mqtt-publisher.js
```

Start listener 
```bash
npm start
```

The game can subscribe to controller messages through this broker. See the
[Arduino controller setup](../arduino-controller/README.md) and
[game README](../phaser-game/README.md). The mock broker has no authentication
or encryption and is intended only for a trusted development network.

To run the bridge integration test, install dependencies in both this folder
and `phaser-game`, then run:
```bash
node --test test/game-bridge.test.js
```