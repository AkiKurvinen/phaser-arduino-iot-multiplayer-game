const config = {
  type: Phaser.AUTO,
  parent: 'phaser-example',
  width: 800,
  height: 450,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH
  },
  physics: {
    default: 'arcade',
    arcade: {
      // debug: true,
      gravity: { y: 0 },
    },
  },
  scene: {
    preload,
    create,
    update
  }
}

const game = new Phaser.Game(config)

function preload() {
  this.load.image('ship', 'assets/spaceShips_001.png')
  this.load.image('otherPlayer', 'assets/enemyBlack5.png')
  this.load.image('star', 'assets/star_gold.png')
  this.load.image('keyArrow', 'assets/arrow_key.png')
  this.load.image('keyBall', 'assets/ball_key.png')
}

const default_usernames = ['StarBlazer', 'CosmoCruiser', 'NebulaRider', 'GalaxyHawk', 'VoidRunner']
const default_colors = ['#ff0000', '#0000ff', '#00ff00', '#ffff00', '#c000c0']
const lateralDamping = 6

// Extract query parameters from the URL
const urlParams = new URLSearchParams(window.location.search);
const username = urlParams.get('username') || default_usernames[Math.floor(Math.random() * default_usernames.length)];
let color = urlParams.get('color') || default_colors[Math.floor(Math.random() * default_colors.length)];
const lobby = urlParams.get('lobby') || 'default';
const spectator = urlParams.get('spectator') === 'true';

function create() {
  this.otherPlayers = this.physics.add.group()
  setupUserInterface(this, spectator)

  if (spectator) {
    setupSpectator(this, lobby)
    return
  }

  this.controls = this.input.keyboard.createCursorKeys()

  // Pass extracted parameters to the socket connection
  this.socket = io({
    query: {
      username,
      color,
      lobby
    }
  });
  setupSocketActions(this)
}

function update(time, delta) {
  if (this.ship && this.socket.connected) {
    const controller = this.controllerInput && Date.now() - this.controllerInput.receivedAt < 750
      ? this.controllerInput
      : null
    if (this.controls.left.isDown) {
      this.ship.setAngularVelocity(-150)
    } else if (this.controls.right.isDown) {
      this.ship.setAngularVelocity(150)
    } else {
      this.ship.setAngularVelocity(controller ? controller.turn * 150 : 0)
    }

    if (this.controls.up.isDown || (controller && controller.accelerate)) {
      this.physics.velocityFromRotation(this.ship.rotation + 1.5, 100, this.ship.body.acceleration)
    } else {
      this.ship.setAcceleration(0)
    }

    const velocity = this.ship.body.velocity
    const elapsedSeconds = delta / 1000
    if (velocity && elapsedSeconds > 0) {
      const angle = this.ship.rotation + 1.5
      const forwardX = Math.cos(angle)
      const forwardY = Math.sin(angle)
      const forwardSpeed = velocity.x * forwardX + velocity.y * forwardY
      const lateralSpeed = -velocity.x * forwardY + velocity.y * forwardX
      const dampedLateralSpeed = lateralSpeed * Math.exp(-lateralDamping * elapsedSeconds)
      velocity.x = forwardSpeed * forwardX - dampedLateralSpeed * forwardY
      velocity.y = forwardSpeed * forwardY + dampedLateralSpeed * forwardX
    }

    this.physics.world.wrap(this.ship, 5)

    const pos = {
      x: this.ship.x,
      y: this.ship.y,
      rotation: this.ship.rotation
    }

    if (this.ship.oldPosition && (
      pos.x !== this.ship.oldPosition.x ||
      pos.y !== this.ship.oldPosition.y ||
      pos.rotation !== this.ship.oldPosition.rotation
    )) {
      this.socket.emit('playerMovement', pos)
    }

    // save old position data
    this.ship.oldPosition = pos
  }
}
