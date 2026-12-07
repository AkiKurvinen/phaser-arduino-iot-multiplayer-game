# Arduino Controller Simulator

The simulator is a browser-based MQTT client that replaces the physical
Arduino controller. It simulates steering and signed speed control.

## Start

Start the MQTT broker and game server as described in the
[project setup](../../README.md#run-project), then open
[http://127.0.0.1:3001](http://127.0.0.1:3001) on the broker host.

Enter a lobby and username and click **Connect**. If the player does not
exist, the game creates one. Watch it by joining the lobby as a spectator, or
join with the same username to take over the player and its score. Use unique
usernames within each lobby.

## Controls

- Move the slider left or right to rotate; use **Center steering** to stop
  turning.
- Move the speed slider left for reverse, center for coasting, and right for
  forward motion.
- Click **Disconnect** to stop sending input.

## MQTT messages

The simulator connects to the local broker over WebSocket and publishes to
`game/controllers` every 100 ms and when controls change:

```json
{"lobby":"default","username":"Player1","turn":0.5,"speed":-1}
```

`turn` and signed `speed` range from -1 to 1, with a small neutral zone around
zero for steering. Speed `1` moves forward, `-1` reverses, and `0` coasts.
Lobby and username must be 1–32 ASCII letters, digits, underscores or hyphens.
Controller input expires after 750 ms without updates; an MQTT-only player
is removed after 30 seconds without messages.

The mock broker is unauthenticated and unencrypted. Use it only on a trusted
network; any publisher on the shared topic can impersonate a player.
