const assert = require('node:assert/strict');
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const net = require('node:net');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const mqtt = require('mqtt');
const WebSocket = require('ws');

async function availablePort() {
  const server = net.createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

test('simulator message log retains the latest ten successful publishes', () => {
  const elements = Object.fromEntries([
    'connection-form', 'lobby', 'username', 'connection', 'status', 'controls',
    'steering', 'steering-value', 'center', 'speed', 'speed-value', 'message-list', 'message-empty',
  ].map(id => [id, {
    value: id === 'lobby' ? 'default' : id === 'username' ? 'Player1' : '0',
    listeners: {},
    classList: { toggle() {} },
    addEventListener(event, callback) { this.listeners[event] = callback; },
    setAttribute() {},
    replaceChildren(...children) { this.children = children; },
  }]));
  let intervalCallback;
  let failNextPublish = false;
  let client;
  const published = [];
  const context = {
    document: {
      getElementById: id => elements[id],
      createElement: () => ({ textContent: '' }),
      addEventListener() {},
    },
    window: { addEventListener() {} },
    location: { protocol: 'http:', host: 'localhost' },
    mqtt: {
      connect() {
        client = {
          connected: false,
          listeners: {},
          on(event, callback) { this.listeners[event] = callback; },
          publish(topic, payload, callback) {
            published.push(JSON.parse(payload));
            if (failNextPublish) {
              failNextPublish = false;
              callback(new Error('send failed'));
            } else {
              callback();
            }
          },
          end() {},
        };
        return client;
      },
    },
    setInterval(callback) { intervalCallback = callback; return 1; },
    clearInterval() {},
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'simulate-arduino', 'controller.js'), 'utf8'), context);

  elements['connection-form'].listeners.submit({ preventDefault() {} });
  client.connected = true;
  client.listeners.connect();
  for (let index = 0; index < 12; index++) {
    elements.steering.value = String(index * 10);
    intervalCallback();
  }
  const latestMessage = elements['message-list'].children[0].textContent;
  failNextPublish = true;
  intervalCallback();

  assert.equal(elements['message-list'].children.length, 10);
  assert.equal(elements['message-list'].children[0].textContent, latestMessage);
  assert.match(latestMessage, /"turn":1\.1/);
  assert.equal(elements['message-empty'].hidden, true);

  elements.speed.value = '-100';
  elements.speed.listeners.input();
  assert.equal(published.at(-1).speed, -1);
  assert.equal(elements['speed-value'].textContent, '-1.00');
  elements.speed.value = '100';
  elements.speed.listeners.input();
  assert.equal(published.at(-1).speed, 1);
  assert.equal(elements['speed-value'].textContent, '1.00');
});

test('simulator serves the UI and publishes MQTT over WebSockets to TCP clients', { timeout: 15000 }, async t => {
  const mqttPort = await availablePort();
  let simulatorPort = await availablePort();
  while (simulatorPort === mqttPort) simulatorPort = await availablePort();
  const broker = spawn(process.execPath, ['mock-broker.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, MQTT_PORT: String(mqttPort), SIMULATOR_PORT: String(simulatorPort) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(() => broker.kill());
  await new Promise((resolve, reject) => {
    let output = '';
    broker.stdout.on('data', data => {
      output += data.toString();
      if (output.includes('Mock MQTT broker started') && output.includes('Arduino simulator available')) resolve();
    });
    broker.once('error', reject);
    broker.once('exit', code => reject(new Error(`Broker exited: ${code}`)));
  });

  const base = `http://127.0.0.1:${simulatorPort}`;
  assert.match(await (await fetch(base)).text(), /Arduino Controller Simulator/);
  assert.equal((await fetch(`${base}/mqtt.min.js`)).status, 200);
  const rejected = new WebSocket(`ws://127.0.0.1:${simulatorPort}/mqtt`, { origin: 'https://example.com' });
  const [error] = await once(rejected, 'error');
  assert.match(error.message, /401/);

  const subscriber = mqtt.connect(`mqtt://127.0.0.1:${mqttPort}`);
  const publisher = mqtt.connect(`ws://127.0.0.1:${simulatorPort}/mqtt`);
  t.after(() => {
    subscriber.end(true);
    publisher.end(true);
  });
  await Promise.all([once(subscriber, 'connect'), once(publisher, 'connect')]);
  await new Promise((resolve, reject) => subscriber.subscribe('game/controllers', error => error ? reject(error) : resolve()));
  const received = once(subscriber, 'message');
  const input = { lobby: 'default', username: 'Player1', turn: -0.75, speed: -1 };
  publisher.publish('game/controllers', JSON.stringify(input));
  const [topic, message] = await received;
  assert.equal(topic, 'game/controllers');
  assert.deepEqual(JSON.parse(message.toString()), input);
});
