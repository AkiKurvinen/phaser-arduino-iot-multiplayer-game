const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { createMqttPlayers } = require('../mqttPlayers');

const root = path.join(__dirname, '..');

test('MQTT bridge accepts only valid, non-retained controller messages', () => {
  const client = new EventEmitter();
  const logs = [];
  let subscribed;
  client.subscribe = (topic, callback) => {
    subscribed = topic;
    callback(null);
  };
  const received = [];
  const context = {
    module: { exports: {} },
    require: name => {
      assert.equal(name, 'mqtt');
      return { connect: url => {
        assert.equal(url, 'mqtt://broker');
        return client;
      } };
    },
    console: { log() {}, error: (...args) => logs.push(args) },
  };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'mqttBridge.js'), 'utf8'), context);
  context.module.exports.setupMqttBridge('mqtt://broker', input => received.push(input));
  client.emit('connect');
  assert.equal(subscribed, 'game/controllers');
  const message = (payload, packet = {}) => client.emit(
    'message', 'game/controllers', Buffer.from(payload), packet,
  );
  const input = { lobby: 'one', username: 'Alice', turn: -0.5, speed: -1 };
  message(JSON.stringify(input));
  assert.equal(received.length, 1);
  assert.equal(received[0].turn, -0.5);
  assert.equal(received[0].speed, -1);

  message(JSON.stringify({ lobby: 'one', username: 'Alice', turn: 0, accelerate: true }));
  assert.equal(received[1].speed, 1);

  message(JSON.stringify(input), { retain: true });
  message('{');
  message(JSON.stringify({ ...input, turn: 1.1 }));
  message(JSON.stringify({ ...input, speed: 1.1 }));
  message(JSON.stringify({ ...input, accelerate: 'true' }));
  message(JSON.stringify({ ...input, lobby: 'invalid lobby' }));
  assert.equal(received.length, 2);
  assert.ok(logs.length >= 3);
});

function playerFixture() {
  const games = Object.create(null);
  const events = [];
  const connected = new Map();
  const io = {
    sockets: { sockets: connected },
    to: room => ({ emit: (event, data) => events.push({ room, event, data: structuredClone(data) }) }),
  };
  const manager = createMqttPlayers({
    io,
    getOrCreateGame: code => games[code] || (games[code] = {
      code, players: {}, scores: {}, star: { x: 500, y: 300 },
    }),
    randomPos: () => ({ x: 100, y: 100 }),
    removePlayerFromGame: (game, id) => {
      delete game.players[id];
      delete game.scores[id];
      if (!Object.keys(game.players).length) delete games[game.code];
    },
    collectStar: (game, id) => {
      game.scores[id].score += 10;
      game.star = { x: 500, y: 300 };
    },
  });
  return { games, events, connected, manager };
}

test('MQTT-only player moves, collects stars, stops on stale input and expires', () => {
  const { games, events, manager } = playerFixture();
  const input = { lobby: 'one', username: 'Alice', turn: 1, accelerate: true };
  manager.onInput(input, 0);
  const game = games.one;
  const player = Object.values(game.players)[0];
  assert.equal(game.scores[player.playerId].score, 0);
  assert.equal(events[0].event, 'newPlayer');
  manager.tick(50);
  assert.ok(player.rotation > 0);
  assert.ok(player.y > 100);
  assert.ok(events.some(event => event.event === 'playerMoved'));

  game.star = { x: player.x, y: player.y };
  manager.tick(100);
  assert.equal(game.scores[player.playerId].score, 10);
  const rotation = player.rotation;
  manager.tick(750);
  assert.equal(player.rotation, rotation);
  const stoppedY = player.y;
  manager.tick(850);
  assert.equal(player.y, stoppedY);
  manager.tick(29999);
  assert.ok(games.one);
  manager.tick(30000);
  assert.equal(games.one, undefined);
  assert.ok(events.some(event => event.event === 'playerDisconnected'));
  manager.onInput(input, 30001);
  assert.notEqual(Object.values(games.one.players)[0].playerId, player.playerId);
});

test('browser takes over the MQTT player and subsequent input routes to that socket', () => {
  const { games, events, connected, manager } = playerFixture();
  const input = { lobby: 'one', username: 'Alice', turn: -0.5, accelerate: true };
  manager.onInput(input, 0);
  const game = games.one;
  const player = Object.values(game.players)[0];
  manager.tick(50);
  game.scores[player.playerId].score = 20;
  const result = manager.takeover(game, 'Alice', 'socket-id');
  assert.equal(result.player.rotation, player.rotation);
  assert.equal(result.player.x, player.x);
  assert.equal(result.score.score, 20);
  assert.equal(game.players[player.playerId], undefined);
  game.players['socket-id'] = result.player;
  game.scores['socket-id'] = result.score;
  connected.set('socket-id', {});
  manager.onInput(input, 100);
  assert.deepEqual(events.at(-1), {
    room: 'socket-id', event: 'controllerInput', data: { turn: -0.5, speed: 1 },
  });
  manager.tick(30000);
  assert.ok(game.players['socket-id']);
});

test('duplicate usernames do not create or steer another player', () => {
  const { games, events, connected, manager } = playerFixture();
  const input = { lobby: 'one', username: 'Alice', turn: 0, accelerate: false };
  manager.onInput(input, 0);
  const game = games.one;
  game.players.other = { playerId: 'other', username: 'Alice' };
  connected.set('other', {});
  const previous = events.length;
  const originalError = console.error;
  try {
    console.error = () => {};
    manager.onInput(input, 100);
    assert.equal(manager.takeover(game, 'Alice', 'new-socket'), null);
  } finally {
    console.error = originalError;
  }
  assert.equal(Object.keys(game.players).length, 2);
  assert.equal(events.length, previous);
});

test('a browser player in its reconnect grace period is not duplicated', () => {
  const { games, events, manager } = playerFixture();
  const input = { lobby: 'one', username: 'Alice', turn: 0, accelerate: false };
  manager.onInput(input, 0);
  const game = games.one;
  const takeover = manager.takeover(game, 'Alice', 'disconnected-socket');
  game.players['disconnected-socket'] = takeover.player;
  game.scores['disconnected-socket'] = takeover.score;
  const previous = events.length;
  manager.onInput(input, 100);
  assert.deepEqual(Object.keys(game.players), ['disconnected-socket']);
  assert.equal(events.length, previous);
});

test('controller steering merges with keyboard and expires after 750 ms', () => {
  const context = {
    Phaser: { AUTO: 1, Scale: {}, Game: function () {} },
    window: { location: { search: '' } },
    URLSearchParams,
  };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'public', 'game.js'), 'utf8'), context);
  let velocity;
  let accelerationCalls = 0;
  let stopCalls = 0;
  const scene = {
    socket: { connected: true, emit() {} },
    controls: {
      left: { isDown: false }, right: { isDown: false },
      up: { isDown: false }, down: { isDown: false },
    },
    wasd: {
      left: { isDown: false }, right: { isDown: false },
      up: { isDown: false }, down: { isDown: false },
    },
    controllerInput: { turn: 0.5, accelerate: true, receivedAt: Date.now() },
    ship: {
      rotation: 0,
      body: {
        acceleration: {},
        velocity: { x: -Math.sin(1.5) * 100, y: Math.cos(1.5) * 100 },
      },
      setAngularVelocity: value => { velocity = value; },
      setAcceleration: () => { stopCalls++; },
    },
    physics: {
      velocityFromRotation: (rotation, speed) => { accelerationCalls++; scene.accelerationSpeed = speed; },
      world: { wrap() {} },
    },
  };
  context.update.call(scene, 0, 100);
  assert.equal(velocity, 75);
  assert.equal(accelerationCalls, 1);
  assert.ok(Math.hypot(scene.ship.body.velocity.x, scene.ship.body.velocity.y) < 100);

  scene.controls.left.isDown = true;
  context.update.call(scene, 0, 100);
  assert.equal(velocity, -150);

  scene.controls.left.isDown = false;
  scene.controllerInput.receivedAt = Date.now() - 750;
  context.update.call(scene, 0, 100);
  assert.equal(velocity, 0);
  assert.equal(stopCalls, 1);

  scene.controls.up.isDown = true;
  context.update.call(scene, 0, 100);
  assert.equal(accelerationCalls, 3);
  assert.equal(scene.accelerationSpeed, 100);

  scene.controls.up.isDown = false;
  scene.controls.down.isDown = true;
  context.update.call(scene, 0, 100);
  assert.equal(accelerationCalls, 4);
  assert.equal(scene.accelerationSpeed, -100);

  scene.controls.down.isDown = false;
  scene.wasd.down.isDown = true;
  context.update.call(scene, 0, 100);
  assert.equal(accelerationCalls, 5);
  assert.equal(scene.accelerationSpeed, -100);

  scene.wasd.down.isDown = false;
  scene.wasd.up.isDown = true;
  context.update.call(scene, 0, 100);
  assert.equal(accelerationCalls, 6);
  assert.equal(scene.accelerationSpeed, 100);

  scene.wasd.up.isDown = false;
  scene.wasd.left.isDown = true;
  context.update.call(scene, 0, 100);
  assert.equal(velocity, -150);
  scene.wasd.left.isDown = false;
  scene.wasd.right.isDown = true;
  context.update.call(scene, 0, 100);
  assert.equal(velocity, 150);
});

test('disconnect clears controller input', () => {
  const handlers = {};
  const context = {};
  vm.runInNewContext(fs.readFileSync(path.join(root, 'public', 'js', 'socketActions.js'), 'utf8'), context);
  const game = {
    socket: { on: (name, handler) => { handlers[name] = handler; }, active: false },
    connectionText: { setText() {} },
  };
  context.setupSocketActions(game);
  handlers.controllerInput({ turn: 1, accelerate: true });
  assert.equal(game.controllerInput.turn, 1);
  handlers.disconnect();
  assert.equal(game.controllerInput, null);
});
