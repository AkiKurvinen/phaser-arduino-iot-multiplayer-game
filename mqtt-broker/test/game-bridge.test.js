const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const net = require('node:net');
const path = require('node:path');
const test = require('node:test');
const { Aedes } = require('aedes');
const mqtt = require('mqtt');
const io = require('../../phaser-game/public/lib/socket.io.min.js');

async function startEnvironment(t) {
  const broker = await Aedes.createBroker();
  const mqttServer = net.createServer(broker.handle);
  await new Promise(resolve => mqttServer.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    broker.close();
    mqttServer.close();
  });
  const subscribed = once(broker, 'subscribe');

  const temporary = net.createServer();
  await new Promise(resolve => temporary.listen(0, '127.0.0.1', resolve));
  const gamePort = temporary.address().port;
  await new Promise(resolve => temporary.close(resolve));
  const game = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..', '..', 'phaser-game'),
    env: { ...process.env, PORT: String(gamePort), MQTT_URL: `mqtt://127.0.0.1:${mqttServer.address().port}` },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(() => game.kill());
  const started = new Promise((resolve, reject) => {
    game.stdout.on('data', data => {
      if (data.toString().includes('Server listening')) resolve();
    });
    game.once('error', reject);
    game.once('exit', code => reject(new Error(`Game server exited: ${code}`)));
  });
  await Promise.race([
    Promise.all([started, subscribed]),
    new Promise((_, reject) => setTimeout(() => reject(new Error('Bridge did not subscribe')), 5000).unref()),
  ]);

  const publisher = mqtt.connect(`mqtt://127.0.0.1:${mqttServer.address().port}`);
  t.after(() => publisher.end(true));
  await once(publisher, 'connect');
  return { gamePort, publisher };
}

test('MQTT input reaches only the paired Socket.IO player', { timeout: 15000 }, async t => {
  const { gamePort, publisher } = await startEnvironment(t);
  const sockets = ['Alice', 'Bob'].map(username => io(`http://127.0.0.1:${gamePort}`, {
    query: { username, lobby: 'one' },
    transports: ['websocket'],
    autoConnect: false,
    reconnection: false,
  }));
  t.after(() => sockets.forEach(socket => socket.disconnect()));
  await Promise.all(sockets.map(socket => {
    const players = once(socket, 'currentPlayers');
    socket.on('connect_error', error => console.error('Socket connection error:', error.message));
    socket.connect();
    return players;
  }));
  let bobReceived = false;
  sockets[1].on('controllerInput', () => { bobReceived = true; });
  const received = once(sockets[0], 'controllerInput');
  publisher.publish('game/controllers', JSON.stringify({
    lobby: 'one', username: 'Alice', turn: -0.75, accelerate: true,
  }));
  const [input] = await received;
  assert.deepEqual(input, { turn: -0.75, accelerate: true });
  await new Promise(resolve => setTimeout(resolve, 200));
  assert.equal(bobReceived, false);
});

test('MQTT creates a moving player that a browser can take over', { timeout: 15000 }, async t => {
  const { gamePort, publisher } = await startEnvironment(t);
  const base = `http://127.0.0.1:${gamePort}`;
  const observer = io(base, {
    query: { username: 'Observer', lobby: 'one' },
    transports: ['websocket'],
    autoConnect: false,
    reconnection: false,
  });
  t.after(() => observer.disconnect());
  const ready = once(observer, 'currentPlayers');
  observer.connect();
  await ready;

  const input = { lobby: 'one', username: 'Alice', turn: 1, accelerate: true };
  const newPlayer = once(observer, 'newPlayer');
  publisher.publish('game/controllers', JSON.stringify(input));
  const [player] = await newPlayer;
  assert.equal(player.username, 'Alice');
  assert.match(player.playerId, /^mqtt-/);
  const [moved] = await once(observer, 'playerMoved');
  assert.equal(moved.playerId, player.playerId);
  assert.notEqual(moved.rotation, player.rotation);
  const before = await (await fetch(`${base}/lobby/stats/one`)).json();
  assert.ok(before.scores[player.playerId]);

  const disconnected = once(observer, 'playerDisconnected');
  const replacement = once(observer, 'newPlayer');
  const browser = io(base, {
    query: { username: 'Alice', lobby: 'one' },
    transports: ['websocket'],
    autoConnect: false,
    reconnection: false,
  });
  t.after(() => browser.disconnect());
  const currentPlayers = once(browser, 'currentPlayers');
  browser.connect();
  const [[oldId], [newPlayerData], [players]] = await Promise.all([disconnected, replacement, currentPlayers]);
  assert.equal(oldId, player.playerId);
  assert.equal(newPlayerData.playerId, browser.id);
  assert.equal(players[player.playerId], undefined);
  assert.equal(players[browser.id].username, 'Alice');
  const after = await (await fetch(`${base}/lobby/stats/one`)).json();
  assert.ok(after.scores[browser.id].score >= before.scores[player.playerId].score);
  assert.equal(after.scores[player.playerId], undefined);

  const received = once(browser, 'controllerInput');
  publisher.publish('game/controllers', JSON.stringify(input));
  assert.deepEqual((await received)[0], { turn: 1, accelerate: true });
});
