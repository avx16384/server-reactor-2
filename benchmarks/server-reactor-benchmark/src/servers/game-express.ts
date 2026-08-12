/**
 * Game API — Express implementation.
 * Manual state management with module-level Maps.
 */

import express from 'express'
import {
  type Player, type GameRoom, type Item,
  SHOP_ITEMS, PLAYER_NAMES,
  createPlayer, createGameRoom, applyAttack, applyHeal, applyTrade,
  computeLeaderboard, endGame, serializeGame,
} from '../game-shared.js'
import { isDirectRun } from './direct-run.js'

const app = express()
app.use(express.json())

// ── Global state (module-level) ─────────────────────────────────────────
const games = new Map<string, GameRoom>()
const players = new Map<string, Player>()
let totalActions = 0

// ── Routes ──────────────────────────────────────────────────────────────

app.post('/game/create', (req, res) => {
  const hostName = req.body?.name || PLAYER_NAMES[Math.floor(Math.random() * PLAYER_NAMES.length)]
  const maxPlayers = req.body?.maxPlayers || 4
  const maxRounds = req.body?.maxRounds || 10
  const game = createGameRoom(hostName, maxPlayers, maxRounds)
  games.set(game.id, game)
  players.set(game.hostId, game.players.get(game.hostId)!)
  res.json({ game: serializeGame(game) })
})

app.post('/game/:id/join', (req, res) => {
  const game = games.get(req.params.id)
  if (!game) return res.json({ error: 'Game not found' })
  if (game.status !== 'waiting') return res.json({ error: 'Game already started' })
  if (game.players.size >= game.maxPlayers) return res.json({ error: 'Game is full' })

  const playerName = req.body?.name || PLAYER_NAMES[Math.floor(Math.random() * PLAYER_NAMES.length)]
  const player = createPlayer(playerName)
  game.players.set(player.id, player)
  game.log.push({ round: 0, playerId: player.id, action: 'join', timestamp: Date.now() })
  players.set(player.id, player)
  totalActions++
  res.json({ playerId: player.id, game: serializeGame(game) })
})

app.post('/game/:id/leave', (req, res) => {
  const game = games.get(req.params.id)
  if (!game) return res.json({ error: 'Game not found' })

  const playerId = req.body?.playerId
  game.players.delete(playerId)
  game.log.push({ round: game.round, playerId: playerId!, action: 'leave', timestamp: Date.now() })
  if (game.players.size === 0) game.status = 'finished'
  totalActions++
  res.json({ success: true })
})

app.get('/game/:id', (req, res) => {
  const game = games.get(req.params.id)
  if (!game) return res.json({ error: 'Game not found' })
  res.json({ game: serializeGame(game) })
})

app.get('/game/:id/players', (req, res) => {
  const game = games.get(req.params.id)
  if (!game) return res.json({ error: 'Game not found' })
  res.json({ players: Object.fromEntries(game.players), total: game.players.size })
})

app.post('/game/:id/start', (req, res) => {
  const game = games.get(req.params.id)
  if (!game) return res.json({ error: 'Game not found' })
  if (game.status !== 'waiting') return res.json({ error: 'Game already started/ended' })
  if (game.players.size < 2) return res.json({ error: 'Need at least 2 players' })

  game.status = 'playing'
  game.round = 1
  game.startedAt = Date.now()
  totalActions++
  res.json({ game: serializeGame(game) })
})

app.post('/game/:id/move', (req, res) => {
  const game = games.get(req.params.id)
  if (!game) return res.json({ error: 'Game not found' })
  if (game.status !== 'playing') return res.json({ error: 'Game not in progress' })

  const playerId = req.body?.playerId
  const action = req.body?.action
  const targetId = req.body?.targetId
  const player = game.players.get(playerId)
  if (!player || player.status !== 'alive') return res.json({ error: 'Invalid player' })

  let result: any = { action }

  if (action === 'attack' && targetId) {
    const target = game.players.get(targetId)
    if (!target || target.status !== 'alive') return res.json({ error: 'Invalid target' })
    const { damage, killed } = applyAttack(player, target)
    game.log.push({ round: game.round, playerId, action: 'attack', targetId, damage, timestamp: Date.now() })
    result = { ...result, damage, killed, targetHp: target.hp }
  } else if (action === 'heal' && targetId) {
    const target = game.players.get(targetId)
    if (!target) return res.json({ error: 'Invalid target' })
    const { healAmount, overHeal } = applyHeal(player, target)
    game.log.push({ round: game.round, playerId, action: 'heal', targetId, healAmount, timestamp: Date.now() })
    result = { ...result, healAmount, overHeal, targetHp: target.hp }
  } else if (action === 'flee') {
    player.status = 'fled'
    game.log.push({ round: game.round, playerId, action: 'flee', timestamp: Date.now() })
    result = { ...result, fled: true }
  } else if (action === 'defend') {
    player.xp += 10
    game.log.push({ round: game.round, playerId, action: 'defend', timestamp: Date.now() })
    result = { ...result, defended: true }
  }

  // Check round advancement
  const aliveCount = [...game.players.values()].filter(p => p.status === 'alive').length
  if (aliveCount <= 1 || game.log.filter(l => l.round === game.round).length >= aliveCount) {
    game.round++
    if (game.round > game.maxRounds) {
      const endResult = endGame(game)
      result = { ...result, gameOver: true, winner: endResult.winner, rankings: endResult.rankings }
    }
  }

  totalActions++
  res.json(result)
})

app.post('/game/:id/trade', (req, res) => {
  const game = games.get(req.params.id)
  if (!game) return res.json({ error: 'Game not found' })

  const senderId = req.body?.senderId
  const receiverId = req.body?.receiverId
  const itemId = req.body?.itemId
  const sender = game.players.get(senderId)
  const receiver = game.players.get(receiverId)
  if (!sender || !receiver) return res.json({ error: 'Invalid players' })

  const success = applyTrade(sender, receiver, itemId)
  if (success) {
    game.log.push({ round: game.round, playerId: senderId, action: 'trade', targetId: receiverId, itemId, timestamp: Date.now() })
  }
  totalActions++
  res.json({ success, senderInventory: sender.inventory.length, receiverInventory: receiver.inventory.length })
})

app.get('/game/:id/log', (req, res) => {
  const game = games.get(req.params.id)
  if (!game) return res.json({ error: 'Game not found' })
  const limit = Number(req.query.limit) || 20
  res.json({ log: game.log.slice(-limit), total: game.log.length })
})

app.post('/game/:id/end', (req, res) => {
  const game = games.get(req.params.id)
  if (!game) return res.json({ error: 'Game not found' })

  const endResult = endGame(game)
  game.status = 'finished'
  game.endedAt = Date.now()
  game.winner = endResult.winner
  totalActions++
  res.json(endResult)
})

app.get('/game/list', (req, res) => {
  const status = req.query.status as string
  const gameList = [...games.values()]
    .filter(g => !status || g.status === status)
    .map(g => ({ id: g.id, name: g.name, players: g.players.size, maxPlayers: g.maxPlayers, status: g.status, round: g.round }))
  res.json({ games: gameList, total: gameList.length })
})

app.get('/game/leaderboard', (req, res) => {
  const leaderboard = computeLeaderboard([...players.values()])
  res.json({ leaderboard })
})

app.post('/player/create', (req, res) => {
  const name = req.body?.name || PLAYER_NAMES[Math.floor(Math.random() * PLAYER_NAMES.length)]
  const player = createPlayer(name)
  players.set(player.id, player)
  res.json({ player })
})

app.get('/player/:id', (req, res) => {
  const player = players.get(req.params.id)
  if (!player) return res.json({ error: 'Player not found' })
  res.json({ player })
})

app.get('/player/:id/stats', (req, res) => {
  const player = players.get(req.params.id)
  if (!player) return res.json({ error: 'Player not found' })
  const winRate = player.gamesPlayed > 0 ? player.wins / player.gamesPlayed : 0
  res.json({ playerId: player.id, name: player.name, level: player.level, xp: player.xp, wins: player.wins, losses: player.losses, winRate, gamesPlayed: player.gamesPlayed, gold: player.gold, inventorySize: player.inventory.length })
})

app.post('/player/:id/inventory', (req, res) => {
  const player = players.get(req.params.id)
  if (!player) return res.json({ error: 'Player not found' })
  const item = req.body?.item as Item
  if (!item) return res.json({ error: 'No item provided' })
  player.inventory.push(item)
  res.json({ success: true, inventorySize: player.inventory.length })
})

app.get('/shop/items', (req, res) => {
  const type = req.query.type as Item['type']
  const items = type ? SHOP_ITEMS.filter(i => i.type === type) : SHOP_ITEMS
  res.json({ items, total: items.length })
})

app.post('/shop/buy', (req, res) => {
  const playerId = req.body?.playerId
  const itemId = req.body?.itemId
  const player = players.get(playerId)
  if (!player) return res.json({ error: 'Player not found' })
  const shopItem = SHOP_ITEMS.find(i => i.id === itemId)
  if (!shopItem) return res.json({ error: 'Item not found' })
  if (player.gold < shopItem.price) return res.json({ error: 'Not enough gold' })

  const item: Item = { id: shopItem.id, name: shopItem.name, type: shopItem.type, power: shopItem.power, value: shopItem.price }
  player.gold -= shopItem.price
  player.inventory.push(item)
  res.json({ success: true, goldRemaining: player.gold, item })
})

app.get('/stats', (req, res) => {
  res.json({ totalGames: games.size, totalPlayers: players.size, totalActions, activeGames: [...games.values()].filter(g => g.status === 'playing').length })
})

// ── Server ──────────────────────────────────────────────────────────────

const PORT = Number(process.env.PORT) || 3011

export function startGameExpress(port = PORT) {
  return new Promise<{ server: any; port: number }>((resolve) => {
    const server = app.listen(port, () => {
      console.log(`[game-express] listening on :${port}`)
      resolve({ server, port })
    })
  })
}

if (isDirectRun(import.meta.url)) {
  startGameExpress()
}
