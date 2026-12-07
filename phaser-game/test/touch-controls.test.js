const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const publicDir = path.join(__dirname, '..', 'public');
const context = {
  Phaser: {
    AUTO: 1,
    Scale: {},
    Game: function () {},
    Geom: { Rectangle: function () {} },
  },
  window: { location: { search: '' } },
  URLSearchParams,
};
vm.runInNewContext(fs.readFileSync(path.join(publicDir, 'game.js'), 'utf8'), context);
vm.runInNewContext(fs.readFileSync(path.join(publicDir, 'js', 'userInterface.js'), 'utf8'), context);

function createScene() {
  const graphics = () => ({
    fillRect() {},
    lineStyle() { return this; },
    strokeRectShape() {},
  });
  return {
    add: {
      text: () => ({ setOrigin() { return this; } }),
      graphics,
      image: (x, y) => ({
        x, y, width: 150, height: 150, events: {},
        setInteractive() { return this; },
        setRotation(rotation) { this.rotation = rotation; },
        setScale(scale) {
          this.scaleX = this.scaleY = scale;
          this.displayWidth = this.width * scale;
          this.displayHeight = this.height * scale;
        },
        setSize() {},
        setAlpha(alpha) { this.alpha = alpha; },
        on(event, handler) { this.events[event] = handler; },
      }),
    },
    controls: {
      left: { isDown: false }, right: { isDown: false },
      up: { isDown: false }, down: { isDown: false },
    },
  };
}

test('down touch button reverses and stops on release or pointer exit', () => {
  const scene = createScene();
  context.setupUserInterface(scene, false);
  assert.equal(scene.downButton.rotation, Math.PI);
  assert.ok(scene.downButton.y + scene.downButton.displayHeight / 2 <= 450);

  let acceleration;
  scene.socket = { connected: true, emit() {} };
  scene.ship = {
    rotation: 0,
    body: { acceleration: {}, velocity: { x: 0, y: 0 } },
    setAngularVelocity() {},
    setAcceleration(value) { acceleration = value; },
  };
  scene.physics = {
    velocityFromRotation: (angle, speed) => { acceleration = speed; },
    world: { wrap() {} },
  };

  for (const release of ['pointerup', 'pointerout']) {
    scene.downButton.events.pointerdown();
    assert.equal(scene.downButton.alpha, 0.5);
    context.update.call(scene, 0, 16);
    assert.equal(acceleration, -100);
    scene.downButton.events[release]();
    assert.equal(scene.downButton.alpha, 1);
    context.update.call(scene, 0, 16);
    assert.equal(acceleration, 0);
  }
});

test('spectators do not receive touch controls', () => {
  const scene = createScene();
  context.setupUserInterface(scene, true);
  assert.equal(scene.downButton, undefined);
});
