const mqtt = require('mqtt');

const TOPIC = 'game/controllers';
const identifier = /^[A-Za-z0-9_-]{1,32}$/;

function normalizeControllerInput(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      typeof input.lobby !== 'string' || !identifier.test(input.lobby) ||
      typeof input.username !== 'string' || !identifier.test(input.username) ||
      typeof input.turn !== 'number' || !Number.isFinite(input.turn) ||
      input.turn < -1 || input.turn > 1 ||
      (input.accelerate !== undefined && typeof input.accelerate !== 'boolean') ||
      (input.shoot !== undefined && typeof input.shoot !== 'boolean')) {
    return null;
  }

  const speed = input.speed === undefined
    ? (input.accelerate === true ? 1 : 0)
    : input.speed;
  if (typeof speed !== 'number' || !Number.isFinite(speed) || speed < -1 || speed > 1) {
    return null;
  }

  return { lobby: input.lobby, username: input.username, turn: input.turn, speed, shoot: input.shoot ?? false };
}

function setupMqttBridge(url, onControllerInput) {
  const client = mqtt.connect(url);

  client.on('connect', () => {
    console.log('MQTT controller bridge connected');
    client.subscribe(TOPIC, error => {
      if (error) console.error('Unable to subscribe to controller messages:', error);
    });
  });
  client.on('error', error => console.error('MQTT controller bridge error:', error.message));
  client.on('offline', () => console.error('MQTT controller bridge offline; reconnecting'));
  client.on('message', (topic, message, packet) => {
    if (topic !== TOPIC || packet.retain) return;

    let input;
    try {
      input = JSON.parse(message.toString());
    } catch (error) {
      console.error('Invalid MQTT controller JSON:', error.message);
      return;
    }

    const controllerInput = normalizeControllerInput(input);
    if (!controllerInput) {
      console.error('Invalid MQTT controller input');
      return;
    }

    onControllerInput(controllerInput);
  });

  return client;
}

module.exports = { normalizeControllerInput, setupMqttBridge };
