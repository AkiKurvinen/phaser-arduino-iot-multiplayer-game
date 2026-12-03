const { Aedes } = require('aedes');
const express = require('express');
const http = require('http');
const net = require('net');
const path = require('path');
const { WebSocketServer, createWebSocketStream } = require('ws');

const PORT = Number(process.env.MQTT_PORT || 1883);
const SIMULATOR_PORT = Number(process.env.SIMULATOR_PORT || 3001);

async function main() {
  const aedes = await Aedes.createBroker();
  const server = net.createServer(aedes.handle);
  const app = express();
  app.get('/mqtt.min.js', (req, res) => res.sendFile(require.resolve('mqtt/dist/mqtt.min')));
  app.use(express.static(path.join(__dirname, 'simulate-arduino')));
  const simulatorServer = http.createServer(app);
  const websocketServer = new WebSocketServer({
    server: simulatorServer,
    path: '/mqtt',
    verifyClient: info => !info.origin || info.origin === `http://${info.req.headers.host}`,
  });
  websocketServer.on('connection', socket => {
    const stream = createWebSocketStream(socket);
    stream.on('error', error => console.error('MQTT WebSocket error:', error.message));
    aedes.handle(stream);
  });

  server.listen(PORT, function () {
    console.log('Mock MQTT broker started on port', PORT);
  });
  simulatorServer.listen(SIMULATOR_PORT, '127.0.0.1', function () {
    console.log(`Arduino simulator available at http://127.0.0.1:${SIMULATOR_PORT}`);
  });
}

main().catch(error => {
  console.error('Unable to start MQTT broker:', error);
  process.exitCode = 1;
});