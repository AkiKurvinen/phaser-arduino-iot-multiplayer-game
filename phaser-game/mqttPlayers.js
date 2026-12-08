const { randomUUID } = require('crypto');

const INPUT_TIMEOUT = 750;
const PLAYER_TIMEOUT = 30000;
const MAX_SPEED = 200;
const ACCELERATION = 100;
const DRAG = 100;
const LATERAL_DAMPING = 6;
const ROTATION_SPEED = 150 * Math.PI / 180;
const BULLET_SPEED = 300;
const BULLET_COOLDOWN = 300;

function createMqttPlayers({ io, getOrCreateGame, randomPos, removePlayerFromGame, collectStar }) {
  const controllers = new Map();

  function onInput(input, now = Date.now()) {
    const game = getOrCreateGame(input.lobby);
    const matches = Object.values(game.players).filter(player => player.username === input.username);
    if (matches.length > 1) {
      console.error(`Ambiguous MQTT controller player: ${input.username} in ${input.lobby}`);
      return;
    }

    let player = matches[0];
    if (!player) {
      player = {
        playerId: `mqtt-${randomUUID()}`,
        username: input.username,
        lobby: input.lobby,
        color: '#ffffff',
        rotation: 0,
        ...randomPos(),
      };
      game.players[player.playerId] = player;
      game.scores[player.playerId] = { username: player.username, score: 0 };
      controllers.set(player.playerId, { game, player, vx: 0, vy: 0, lastInput: now, lastTick: now, lastShot: 0 });
      io.to(game.code).emit('newPlayer', player);
      io.to(game.code).emit('scoreUpdate', game.scores);
    }

    const controller = controllers.get(player.playerId);
    const speed = input.speed ?? (input.accelerate === true ? 1 : 0);
    if (controller) {
      controller.input = { turn: input.turn, speed, shoot: input.shoot ?? false };
      controller.lastInput = now;
    } else if (io.sockets.sockets.has(player.playerId)) {
      io.to(player.playerId).emit('controllerInput', {
        turn: input.turn,
        speed,
      });
    }
  }

  function takeover(game, username, socketId) {
    const matches = Object.values(game.players).filter(player => player.username === username);
    if (matches.length !== 1 || !controllers.has(matches[0].playerId)) return null;

    const player = matches[0];
    const oldId = player.playerId;
    const score = game.scores[oldId];
    controllers.delete(oldId);
    delete game.players[oldId];
    delete game.scores[oldId];
    io.to(game.code).emit('playerDisconnected', oldId);
    return { player: { ...player, playerId: socketId }, score };
  }

  function updateVelocity(velocity, acceleration, dt) {
    if (acceleration !== 0) {
      return Math.max(-MAX_SPEED, Math.min(MAX_SPEED, velocity + acceleration * dt));
    }
    const drag = DRAG * dt;
    return Math.abs(velocity) <= drag ? 0 : velocity - Math.sign(velocity) * drag;
  }

  function tick(now = Date.now()) {
    for (const [id, controller] of controllers) {
      const { game, player } = controller;
      if (now - controller.lastInput >= PLAYER_TIMEOUT) {
        controllers.delete(id);
        removePlayerFromGame(game, id);
        io.to(game.code).emit('playerDisconnected', id);
        io.to(game.code).emit('scoreUpdate', game.scores);
        continue;
      }

      const dt = Math.min(Math.max(0, now - controller.lastTick) / 1000, 0.1);
      controller.lastTick = now;
      const input = now - controller.lastInput < INPUT_TIMEOUT ? controller.input : null;
      const oldX = player.x;
      const oldY = player.y;
      const oldRotation = player.rotation;
      player.rotation += (input ? input.turn : 0) * ROTATION_SPEED * dt;
      const angle = player.rotation + 1.5;
      const acceleration = (input?.speed ?? 0) * ACCELERATION;
      controller.vx = updateVelocity(controller.vx, Math.cos(angle) * acceleration, dt);
      controller.vy = updateVelocity(controller.vy, Math.sin(angle) * acceleration, dt);
      const forwardX = Math.cos(angle);
      const forwardY = Math.sin(angle);
      const forwardSpeed = controller.vx * forwardX + controller.vy * forwardY;
      const lateralSpeed = -controller.vx * forwardY + controller.vy * forwardX;
      const dampedLateralSpeed = lateralSpeed * Math.exp(-LATERAL_DAMPING * dt);
      controller.vx = forwardSpeed * forwardX - dampedLateralSpeed * forwardY;
      controller.vy = forwardSpeed * forwardY + dampedLateralSpeed * forwardX;
      player.x += controller.vx * dt;
      player.y += controller.vy * dt;
      if (player.x < -5) player.x = 805;
      else if (player.x > 805) player.x = -5;
      if (player.y < -5) player.y = 455;
      else if (player.y > 455) player.y = -5;

      if (player.x !== oldX || player.y !== oldY || player.rotation !== oldRotation) {
        io.to(game.code).emit('playerMoved', player);
      }
      if (Math.abs(player.x - game.star.x) < 42 && Math.abs(player.y - game.star.y) < 35) {
        collectStar(game, id);
      }
      
      // Handle shooting
      if (input?.shoot && now - controller.lastShot >= BULLET_COOLDOWN) {
        controller.lastShot = now;
        const velocityX = Math.cos(angle) * BULLET_SPEED;
        const velocityY = Math.sin(angle) * BULLET_SPEED;
        io.to(game.code).emit('bulletFired', {
          x: player.x,
          y: player.y,
          velocityX,
          velocityY,
          rotation: player.rotation
        });
      }
    }
  }

  return { onInput, takeover, tick };
}

module.exports = { createMqttPlayers };
