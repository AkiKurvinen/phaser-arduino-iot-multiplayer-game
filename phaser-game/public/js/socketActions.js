function setupSocketActions(game) {
    let reconnectTimer;
    game.socket.on('connect', () => {
        clearTimeout(reconnectTimer);
        game.connectionText.setText('');
    });

    game.socket.on('disconnect', () => {
        game.controllerInput = null;
        if (game.ship) {
            game.ship.setVelocity(0);
            game.ship.setAcceleration(0);
            game.ship.setAngularVelocity(0);
        }
        if (!game.socket.active) {
            game.connectionText.setText('Disconnected. Refresh to rejoin.');
            return;
        }
        game.connectionText.setText('Connection lost. Reconnecting...');
        clearTimeout(reconnectTimer);
        reconnectTimer = setTimeout(() => {
            game.socket.disconnect();
            game.connectionText.setText('Connection lost. Refresh to rejoin.');
        }, 30000);
    });

    game.socket.on('controllerInput', input => {
        game.controllerInput = { ...input, receivedAt: Date.now() };
    });

    game.socket.on('currentPlayers', players => {
        if (game.starCollider) {
            game.starCollider.destroy();
            game.starCollider = null;
        }
        if (game.star) {
            game.star.destroy();
            game.star = null;
        }
        if (game.ship) game.ship.destroy();
        game.otherPlayers.clear(true, true);
        if (ENABLE_BULLETS && game.bullets) game.bullets.clear(true, true);
        addPlayer(game, players[game.socket.id]);
        Object.keys(players).forEach(id => {
            if (id !== game.socket.id) addOtherPlayers(game, players[id]);
        });
    });

    game.socket.on('newPlayer', player => addOtherPlayers(game, player));

    game.socket.on('playerDisconnected', playerId => {
        game.otherPlayers.getChildren().forEach(oPlayer => {
            if (playerId === oPlayer.playerId) {
                oPlayer.destroy();
            }
        });
    });

    game.socket.on('playerMoved', player => {
        game.otherPlayers.getChildren().forEach(oPlayer => {
            if (player.playerId === oPlayer.playerId) {
                oPlayer.setRotation(player.rotation);
                oPlayer.setPosition(player.x, player.y);
            }
        });
    });

    game.socket.on('scoreUpdate', scores => {
        updateScoreboard(game, scores, game.socket.id);
    });

    game.socket.on('starLocation', starLocation => {
        if (game.starCollider) game.starCollider.destroy();
        if (game.star) game.star.destroy();
        game.star = game.physics.add.image(starLocation.x, starLocation.y, 'star');
        game.starCollider = game.physics.add.overlap(game.ship, game.star, () => {
            if (game.socket.connected) game.socket.emit('starCollected');
        }, null, game);
    });

    game.socket.on('playerColorUpdate', data => {
        const player = game.otherPlayers.getChildren().find(p => p.playerId === data.playerId);
        if (player) updatePlayerColor(player, data.color);
    });
    
    if (ENABLE_BULLETS) {
        game.socket.on('bulletFired', bulletData => {
            const bullet = game.bullets.create(bulletData.x, bulletData.y, 'bullet');
            bullet.setDisplaySize(8, 8);
            bullet.setVelocity(bulletData.velocityX, bulletData.velocityY);
            bullet.setRotation(bulletData.rotation);
            bullet.isOwnBullet = false;
            bullet.firedAt = Date.now();
        });
        
        game.socket.on('playerHit', data => {
            // Destroy any bullets that are close to the hit player (within collision range)
            const hitPlayer = game.otherPlayers.getChildren().find(p => p.playerId === data.targetPlayerId);
            if (hitPlayer) {
                game.bullets.getChildren().forEach(bullet => {
                    const dist = Phaser.Math.Distance.Between(bullet.x, bullet.y, hitPlayer.x, hitPlayer.y);
                    if (dist < 60) bullet.destroy();
                });
            }
            
            if (game.ship && data.targetPlayerId === game.socket.id) {
                game.ship.setVelocity(game.ship.body.velocity.x * 0.5, game.ship.body.velocity.y * 0.5);
                blinkPlayer(game.ship);
            } else {
                const otherPlayer = game.otherPlayers.getChildren().find(p => p.playerId === data.targetPlayerId);
                if (otherPlayer) {
                    blinkPlayer(otherPlayer);
                    otherPlayer.setVelocity(otherPlayer.body.velocity.x * 0.5, otherPlayer.body.velocity.y * 0.5);
                }
            }
        });
        
        game.physics.add.overlap(game.bullets, game.otherPlayers, (bullet, otherPlayer) => {
            if (bullet.isOwnBullet) {
                bullet.destroy();
                game.socket.emit('bulletHit', { targetPlayerId: otherPlayer.playerId });
            }
        });
    }
}

function blinkPlayer(player) {
    let blinkCount = 0;
    const blinkInterval = setInterval(() => {
        player.setAlpha(player.alpha === 1 ? 0.5 : 1);
        blinkCount++;
        if (blinkCount >= 6) {
            clearInterval(blinkInterval);
            player.setAlpha(1);
        }
    }, 150);
}

function addPlayer(game, player) {
    const color = playerColor(player.color);
    game.ship = game.physics.add.image(player.x, player.y, 'ship')
        .setOrigin(0.5, 0.5)
        .setDisplaySize(53, 40)
        .setRotation(player.rotation);
    game.ship.setTint(color);
    game.ship.setDrag(100);
    game.ship.setAngularDrag(100);
    game.ship.setMaxVelocity(200);
    addPlayerGlow(game.ship, color);
    
    if (ENABLE_PLAYER_COLLISION && !game.playerCollider) {
        game.playerCollider = game.physics.add.collider(game.ship, game.otherPlayers);
    }
    
    game.socket.emit('colorChange', { color });
    game.playerColorLabel.fillStyle(color, 1);
    game.playerColorLabel.fillRect(240, 26, 50, 10);
    game.playerNameLabel.setText(`${player.username} (${player.lobby})`);
}

function addOtherPlayers(game, oPlayer) {
    const color = playerColor(oPlayer.color);
    const otherPlayer = game.physics.add.sprite(oPlayer.x, oPlayer.y, 'otherPlayer')
        .setOrigin(0.5, 0.5)
        .setDisplaySize(53, 40)
        .setTint(color);
    otherPlayer.playerId = oPlayer.playerId;
    otherPlayer.playerColor = color;
    otherPlayer.setDrag(100);
    otherPlayer.setAngularDrag(100);
    otherPlayer.setMaxVelocity(200);
    game.otherPlayers.add(otherPlayer);
    addPlayerGlow(otherPlayer, color);
    return otherPlayer;
}

function updatePlayerColor(player, color) {
    color = playerColor(color);
    player.setTint(color);
    player.playerColor = color;
    if (player.playerGlow) player.playerGlow.color = color;
}

function updateScoreboard(game, scores, ownId) {
    const leaderboard = Object.entries(scores)
        .sort(([, a], [, b]) => b.score - a.score)
        .map(([id, entry]) => `${entry.username}${id === ownId ? ' (you)' : ''}: ${entry.score}`);
    game.scoreText.setText(['Scores', ...leaderboard]);
}

function setupSpectator(game, lobby) {
    const snapshot = { players: [], scores: {}, star: null };
    const socket = io({ query: { lobby, spectator: 'true' } });
    game.socket = socket;
    game.events.once('shutdown', () => {
        socket.disconnect();
    });

    function render() {
        renderSpectatorSnapshot(game, snapshot);
        game.connectionText.setText(snapshot.players.length ? 'Spectating' : 'Waiting for players...');
    }

    function updatePlayer(player) {
        const index = snapshot.players.findIndex(existing => existing.playerId === player.playerId);
        if (index === -1) snapshot.players.push(player);
        else snapshot.players[index] = player;
        render();
    }

    socket.on('connect', () => game.connectionText.setText('Spectating'));
    socket.on('disconnect', () => game.connectionText.setText('Connection lost. Reconnecting...'));
    socket.on('currentPlayers', players => {
        snapshot.players = Object.values(players);
        if (ENABLE_BULLETS && game.bullets) game.bullets.clear(true, true);
        render();
    });
    socket.on('newPlayer', updatePlayer);
    socket.on('playerMoved', updatePlayer);
    socket.on('playerDisconnected', playerId => {
        snapshot.players = snapshot.players.filter(player => player.playerId !== playerId);
        render();
    });
    socket.on('scoreUpdate', scores => {
        snapshot.scores = scores;
        render();
    });
    socket.on('starLocation', star => {
        snapshot.star = star;
        render();
    });
    
    if (ENABLE_BULLETS) {
        socket.on('bulletFired', bulletData => {
            const bullet = game.bullets.create(bulletData.x, bulletData.y, 'bullet');
            bullet.setDisplaySize(8, 8);
            bullet.setVelocity(bulletData.velocityX, bulletData.velocityY);
            bullet.setRotation(bulletData.rotation);
        });
        
        socket.on('playerHit', data => {
            const hitPlayer = snapshot.players.find(p => p.playerId === data.targetPlayerId);
            if (hitPlayer) {
                const sprite = game.otherPlayers.getChildren().find(s => s.playerId === data.targetPlayerId);
                if (sprite) {
                    blinkPlayer(sprite);
                }
            }
            // Destroy bullets near the hit location by cleaning old bullets
            const bulletsToRemove = game.bullets.getChildren().filter(b => {
                const dist = Phaser.Math.Distance.Between(b.x, b.y, 400, 225);
                return dist > 500; // Keep bullets that are still in reasonable play area
            });
            bulletsToRemove.forEach(b => b.destroy());
        });
    }
}

function renderSpectatorSnapshot(game, snapshot) {
    const ids = new Set(snapshot.players.map(player => player.playerId));
    for (const player of [...game.otherPlayers.getChildren()]) {
        if (!ids.has(player.playerId)) player.destroy();
    }
    for (const player of snapshot.players) {
        let sprite = game.otherPlayers.getChildren().find(other => other.playerId === player.playerId);
        if (!sprite) sprite = addOtherPlayers(game, player);
        sprite.setPosition(player.x, player.y);
        sprite.setRotation(player.rotation);
        if (sprite.playerColor !== playerColor(player.color)) updatePlayerColor(sprite, player.color);
    }
    updateScoreboard(game, snapshot.scores);
    
    // Handle star rendering
    if (!snapshot.star) {
        if (game.star) {
            game.star.destroy();
            game.star = null;
        }
    } else {
        if (game.star) {
            game.star.setPosition(snapshot.star.x, snapshot.star.y);
        } else {
            game.star = game.physics.add.image(snapshot.star.x, snapshot.star.y, 'star');
            game.star.setDisplaySize(32, 32);
        }
    }
}

function playerColor(color) {
    return typeof color === 'number' ? color : Phaser.Display.Color.HexStringToColor(color).color;
}

function addPlayerGlow(player, color) {
    player.enableFilters();
    if (player.filters) {
        player.playerGlow = player.filters.internal.addGlow(color, 4, 2);
        player.playerGlow.setPaddingOverride(null);
    }
}