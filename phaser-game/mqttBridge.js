const mqtt = require('mqtt');

const TOPIC = 'game/controllers';
const identifier = /^[A-Za-z0-9_-]{1,32}$/;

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

    if (!input || typeof input !== 'object' ||
        typeof input.lobby !== 'string' || !identifier.test(input.lobby) ||
        typeof input.username !== 'string' || !identifier.test(input.username) ||
        typeof input.turn !== 'number' || !Number.isFinite(input.turn) ||
        input.turn < -1 || input.turn > 1 || typeof input.accelerate !== 'boolean') {
      console.error('Invalid MQTT controller input');
      return;
    }

    onControllerInput(input);
  });

  return client;
}

module.exports = { setupMqttBridge };
