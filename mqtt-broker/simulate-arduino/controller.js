const form = document.getElementById('connection-form');
const lobby = document.getElementById('lobby');
const username = document.getElementById('username');
const connection = document.getElementById('connection');
const status = document.getElementById('status');
const controls = document.getElementById('controls');
const steering = document.getElementById('steering');
const steeringValue = document.getElementById('steering-value');
const center = document.getElementById('center');
const accelerate = document.getElementById('accelerate');
const messageList = document.getElementById('message-list');
const messageEmpty = document.getElementById('message-empty');

let client;
let publishTimer;
let pressing = false;
const sentMessages = [];

function recordSentMessage(topic, payload) {
  sentMessages.unshift(`${new Date().toLocaleTimeString()} ${topic} ${payload}`);
  sentMessages.length = Math.min(sentMessages.length, 10);
  messageList.replaceChildren(...sentMessages.map(message => {
    const item = document.createElement('li');
    item.textContent = message;
    return item;
  }));
  messageEmpty.hidden = sentMessages.length > 0;
}

function publish() {
  if (!client || !client.connected) return;
  const publishingClient = client;
  const rawTurn = Number(steering.value) / 100;
  const turn = Math.abs(rawTurn) < 0.08 ? 0 : rawTurn;
  const topic = 'game/controllers';
  const payload = JSON.stringify({
    lobby: lobby.value,
    username: username.value,
    turn,
    accelerate: pressing,
  });
  publishingClient.publish(topic, payload, error => {
    if (error) {
      if (client === publishingClient) status.textContent = `Publish failed: ${error.message}`;
      return;
    }
    recordSentMessage(topic, payload);
  });
}

function setPressed(value) {
  pressing = value;
  accelerate.classList.toggle('pressed', value);
  accelerate.setAttribute('aria-pressed', String(value));
  publish();
}

function updateSteering() {
  steeringValue.textContent = (Number(steering.value) / 100).toFixed(2);
  publish();
}

form.addEventListener('submit', event => {
  event.preventDefault();
  if (client) {
    setPressed(false);
    steering.value = 0;
    publish();
    clearInterval(publishTimer);
    client.end();
    client = null;
    controls.disabled = true;
    lobby.disabled = false;
    username.disabled = false;
    connection.textContent = 'Connect';
    status.textContent = 'Disconnected';
    updateSteering();
    return;
  }

  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const connectionClient = mqtt.connect(`${protocol}//${location.host}/mqtt`);
  client = connectionClient;
  lobby.disabled = true;
  username.disabled = true;
  connection.textContent = 'Disconnect';
  status.textContent = 'Connecting...';
  connectionClient.on('connect', () => {
    if (client !== connectionClient) return;
    controls.disabled = false;
    status.textContent = 'Connected to MQTT broker';
    publish();
  });
  connectionClient.on('offline', () => {
    if (client !== connectionClient) return;
    setPressed(false);
    controls.disabled = true;
    status.textContent = 'Connection lost. Reconnecting...';
  });
  connectionClient.on('error', error => {
    if (client !== connectionClient) return;
    status.textContent = `MQTT error: ${error.message}`;
  });
  publishTimer = setInterval(publish, 100);
});

steering.addEventListener('input', updateSteering);
center.addEventListener('click', () => {
  steering.value = 0;
  updateSteering();
});
accelerate.addEventListener('pointerdown', event => {
  if (event.button !== 0) return;
  event.preventDefault();
  accelerate.setPointerCapture(event.pointerId);
  setPressed(true);
});
accelerate.addEventListener('pointerup', () => setPressed(false));
accelerate.addEventListener('pointercancel', () => setPressed(false));
accelerate.addEventListener('lostpointercapture', () => setPressed(false));
accelerate.addEventListener('keydown', event => {
  if (event.key === ' ' || event.key === 'Enter') {
    event.preventDefault();
    if (!event.repeat) setPressed(true);
  }
});
accelerate.addEventListener('keyup', event => {
  if (event.key === ' ' || event.key === 'Enter') {
    event.preventDefault();
    setPressed(false);
  }
});
accelerate.addEventListener('blur', () => setPressed(false));
window.addEventListener('blur', () => setPressed(false));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) setPressed(false);
});
