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
  this.load.image('bullet', 'assets/bullet.png')
}

const default_usernames = ['StarBlazer', 'CosmoCruiser', 'NebulaRider', 'GalaxyHawk', 'VoidRunner']
const default_colors = ['#ff0000', '#0000ff', '#00ff00', '#ffff00', '#c000c0']
const lateralDamping = 6
const ENABLE_PLAYER_COLLISION = true
const ENABLE_BULLETS = true

// Extract query parameters from the URL
const urlParams = new URLSearchParams(window.location.search);
const username = urlParams.get('username') || default_usernames[Math.floor(Math.random() * default_usernames.length)];
let color = urlParams.get('color') || default_colors[Math.floor(Math.random() * default_colors.length)];
const lobby = urlParams.get('lobby') || 'default';
const spectator = urlParams.get('spectator') === 'true';

function create() {
  this.otherPlayers = this.physics.add.group()
  
  if (ENABLE_BULLETS) {
    this.bullets = this.physics.add.group()
  }
  
  setupUserInterface(this, spectator)

  if (spectator) {
    setupSpectator(this, lobby)
    return
  }

  this.controls = this.input.keyboard.createCursorKeys()
  this.wasd = this.input.keyboard.addKeys({ left: 'A', right: 'D', up: 'W', down: 'S' })
  
  if (ENABLE_BULLETS) {
    this.spacebar = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE)
  }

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
    const leftPressed = this.controls.left.isDown || this.wasd?.left.isDown
    const rightPressed = this.controls.right.isDown || this.wasd?.right.isDown
    const upPressed = this.controls.up.isDown || this.wasd?.up.isDown
    const downPressed = this.controls.down.isDown || this.wasd?.down.isDown
    if (leftPressed) {
      this.ship.setAngularVelocity(-150)
    } else if (rightPressed) {
      this.ship.setAngularVelocity(150)
    } else {
      this.ship.setAngularVelocity(controller ? controller.turn * 150 : 0)
    }

    const keyboardSpeed = upPressed === downPressed
      ? 0
      : upPressed ? 1 : -1
    const controllerSpeed = controller ? controller.speed ?? (controller.accelerate ? 1 : 0) : 0
    const speed = upPressed || downPressed ? keyboardSpeed : controllerSpeed
    if (speed !== 0) {
      this.physics.velocityFromRotation(this.ship.rotation + 1.5, 100 * speed, this.ship.body.acceleration)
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
    
    // Handle spacebar for bullets
    if (ENABLE_BULLETS && this.spacebar.isDown) {
      fireBullet(this)
    }
    
    // Destroy bullets outside the game world
    if (ENABLE_BULLETS && this.bullets) {
      this.bullets.getChildren().forEach(bullet => {
        if (bullet.x < 0 || bullet.x > 800 || bullet.y < 0 || bullet.y > 450) {
          bullet.destroy()
        }
      })
    }
  }
}

function fireBullet(game) {
  if (!game.lastBulletTime) game.lastBulletTime = 0
  const now = Date.now()
  if (now - game.lastBulletTime < 300) return
  
  game.lastBulletTime = now
  
  const bulletSpeed = 300
  const angle = game.ship.rotation + 1.5
  const velocityX = Math.cos(angle) * bulletSpeed
  const velocityY = Math.sin(angle) * bulletSpeed
  
  const bullet = game.bullets.create(game.ship.x, game.ship.y, 'bullet')
  bullet.setDisplaySize(8, 8)
  bullet.setVelocity(velocityX, velocityY)
  bullet.setRotation(game.ship.rotation)
  bullet.ownerId = game.socket.id
  bullet.isOwnBullet = true
  
  game.socket.emit('bulletFired', {
    x: bullet.x,
    y: bullet.y,
    velocityX,
    velocityY,
    rotation: bullet.rotation
  })
}
