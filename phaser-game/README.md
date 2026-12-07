# Phaser.js real time multiplayer with socket.io
- Basic Multiplayer Game in Phaser 3 with Socket.io
- Repo: phaser-4-multiplayer-socket-io (updated 2026)  
- [Phaser.min.js 4.2.1](https://cdnjs.cloudflare.com/ajax/libs/phaser/4.2.1/phaser.min.js) 
- [Socket.io.min.js 4.8.3](https://cdn.socket.io/4.8.3/socket.io.min.js) 

## Install & run
```bash
npm install
npm run dev
```
See game running [http://localhost:8080](http://localhost:8080)  

## Player customization
- Start game via form [http://localhost:8080/start.html](http://localhost:8080/start.html)
- Form send URL params to index.html e.g. ?username=testname&color=%23ff0000&lobby=testlobby
- Players compete individually: each star is worth 10 points, and the leaderboard shows scores for players currently in the lobby.
- After 60 seconds without a connection heartbeat, the player is disconnected. Unexpected disconnects retain the player and score for a 30-second reconnection grace period; connected players can remain stationary.
- Select "Watch as spectator" on the start form, or add `spectator=true` to the game URL. Spectators receive live lobby updates through a read-only connection and do not occupy a player slot or have an inactivity timeout.

## Lobby creation
Visit lobby creation endpoint to get new lobby id:   
- [http://localhost:8080/lobby/create](http://localhost:8080/lobby/create)
- Response: {"lobby":"ABCD"}

Visit lobby stats endpoint to show players in lobby:
- [http://localhost:8080/lobby/stats/default](http://localhost:8080/lobby/stats/default)
- Replace "default" with actual lobby id e.g. "ABCD"
- Scores in the lobby list and stats responses are keyed by socket ID and contain each player's username and score.

## Controls
```
Arrow Keys:
Left Arrow: Rotate the ship counterclockwise.
Right Arrow: Rotate the ship clockwise.
Up Arrow: Accelerate the ship forward.
Down Arrow: Reverse the ship.

W: Accelerate the ship forward.
A: Rotate the ship counterclockwise.
S: Reverse the ship.
D: Rotate the ship clockwise.
```

The on-screen arrow buttons provide the same controls on touch devices; hold
the down arrow to move backward.

### Arduino controller via MQTT
The bridge is optional. Start an MQTT broker, then start the game server with
`MQTT_URL` set to its address, for example in PowerShell:

```powershell
$env:MQTT_URL = "mqtt://localhost:1883"
npm run dev
```

Configure the Arduino as described in [its README](../arduino-controller/README.md).
An MQTT controller creates a player if its username does not exist in the lobby;
the server simulates its movement and star collection. If a browser joins with
that username, it takes over the player's position, rotation and score. Existing
browser players can also be controlled using the same username and lobby. Each
player in a lobby must have a unique username for controller pairing; if there
are duplicates, neither receives controller input.

The bridge subscribes to `game/controllers`. Messages have this shape:
`{"lobby":"default","username":"Player1","turn":0.5,"speed":-1}`.
Lobby and username must contain 1–32 ASCII letters, digits, underscores or
hyphens; `turn` and signed `speed` range from -1 to 1. Speed `1` moves forward,
`-1` reverses, and `0` coasts. Legacy `accelerate` booleans are still accepted.
Inputs expire after 750 ms without an update. Keyboard steering overrides the
potentiometer; Arrow Up and Arrow Down override controller speed.

The same input is available over HTTP with
`POST /api/lobbies/:lobby/controllers/:username` and JSON `{ "turn": 0, "speed": -1 }`.
Successful input returns `202 Accepted`; invalid values return `400`.
MQTT-only and API-controlled players are removed after 30 seconds without
controller messages. Browser-controlled players keep the normal browser
disconnect behavior.

Controller messages are not authenticated by the game. Any client allowed to
publish to the shared topic can impersonate any player. Use a trusted network;
broker authentication and topic access controls can restrict who may publish,
but do not provide per-player authorization with this shared topic. Do not
retain controller messages.

## Credits
- [GitHub Repository by 8ctopotamus](https://github.com/8ctopotamus/phaser3-multiplayer)  
- [Tutorial on GameDev Academy](https://gamedevacademy.org/create-a-basic-multiplayer-game-in-phaser-3-with-socket-io-part-1/)
