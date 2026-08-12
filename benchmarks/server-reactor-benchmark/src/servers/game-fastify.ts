/**
 * Game API — Fastify implementation.
 * Uses shared JSON schemas and Fastify's optimized router.
 */

import Fastify from 'fastify'
import {
  type Player, type GameRoom, type Item,
  SHOP_ITEMS, PLAYER_NAMES,
  createPlayer, createGameRoom, applyAttack, applyHeal, applyTrade,
  computeLeaderboard, endGame, serializeGame,
} from '../game-shared.js'
import { isDirectRun } from './direct-run.js'

const fastify = Fastify()

// ── Global state ────────────────────────────────────────────────────────
const games = new Map<string, GameRoom>()
const players = new Map<string, Player>()
let totalActions = 0

// ── Routes ──────────────────────────────────────────────────────────────

fastify.post('/game/create', (req, res) => {
  const body = req.body as any
  const hostName = body?.name || PLAYER_NAMES[Math.floor(Math.random() * PLAYER_NAMES.length)]
  const maxPlayers = body?.maxPlayers || 4
  const maxRounds = body?.maxRounds || 10
  const game = createGameRoom(hostName, maxPlayers, maxRounds)
  games.set(game.id, game)
  players.set(game.hostId, game.players.get(game.hostId)!)
  res.send({ game: serializeGame(game) })
})

fastify.post('/game/:id/join', (req, res) => {
  const game = games.get((req.params as any).id)
  if (!game) return res.send({ error: 'Game not found' })
  if (game.status !== 'waiting') return res.send({ error: 'Game already started' })
  if (game.players.size >= game.maxPlayers) return res.send({ error: 'Game is full' })

  const body = req.body as any
  const playerName = body?.name || PLAYER_NAMES[Math.floor(Math.random() * PLAYER_NAMES.length)]
  const player = createPlayer(playerName)
  game.players.set(player.id, player)
  game.log.push({ round: 0, playerId: player.id, action: 'join', timestamp: Date.now() })
  players.set(player.id, player)
  totalActions++
  res.send({ playerId: player.id, game: serializeGame(game) })
})

fastify.post('/game/:id/leave', (req, res) => {
  const game = games.get((req.params as any).id)
  if (!game) return res.send({ error: 'Game not found' })

  const body = req.body as any
  const playerId = body?.playerId
  game.players.delete(playerId)
  game.log.push({ round: game.round, playerId: playerId!, action: 'leave', timestamp: Date.now() })
  if (game.players.size === 0) game.status = 'finished'
  totalActions++
  res.send({ success: true })
})

fastify.get('/game/:id', (req, res) => {
  const game = games.get((req.params as any).id)
  if (!game) return res.send({ error: 'Game not found' })
  res.send({ game: serializeGame(game) })
})

fastify.get('/game/:id/players', (req, res) => {
  const game = games.get((req.params as any).id)
  if (!game) return res.send({ error: 'Game not found' })
  res.send({ players: Object.fromEntries(game.players), total: game.players.size })
})

fastify.post('/game/:id/start', (req, res) => {
  const game = games.get((req.params as any).id)
  if (!game) return res.send({ error: 'Game not found' })
  if (game.status !== 'waiting') return res.send({ error: 'Game already started/ended' })
  if (game.players.size < 2) return res.send({ error: 'Need at least 2 players' })

  game.status = 'playing'
  game.round = 1
  game.startedAt = Date.now()
  totalActions++
  res.send({ game: serializeGame(game) })
})

fastify.post('/game/:id/move', (req, res) => {
  const game = games.get((req.params as any).id)
  if (!game) return res.send({ error: 'Game not found' })
  if (game.status !== 'playing') return res.send({ error: 'Game not in progress' })

  const body = req.body as any
  const playerId = body?.playerId
  const action = body?.action
  const targetId = body?.targetId
  const player = game.players.get(playerId)
  if (!player || player.status !== 'alive') return res.send({ error: 'Invalid player' })

  let result: any = { action }

  if (action === 'attack' && targetId) {
    const target = game.players.get(targetId)
    if (!target || target.status !== 'alive') return res.send({ error: 'Invalid target' })
    const { damage, killed } = applyAttack(player, target)
    game.log.push({ round: game.round, playerId, action: 'attack', targetId, damage, timestamp: Date.now() })
    result = { ...result, damage, killed, targetHp: target.hp }
  } else if (action === 'heal' && targetId) {
    const target = game.players.get(targetId)
    if (!target) return res.send({ error: 'Invalid target' })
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

  const aliveCount = [...game.players.values()].filter(p => p.status === 'alive').length
  if (aliveCount <= 1 || game.log.filter(l => l.round === game.round).length >= aliveCount) {
    game.round++
    if (game.round > game.maxRounds) {
      const endResult = endGame(game)
      result = { ...result, gameOver: true, winner: endResult.winner, rankings: endResult.rankings }
    }
  }

  totalActions++
  res.send(result)
})

fastify.post('/game/:id/trade', (req, res) => {
  const game = games.get((req.params as any).id)
  if (!game) return res.send({ error: 'Game not found' })

  const body = req.body as any
  const senderId = body?.senderId
  const receiverId = body?.receiverId
  const itemId = body?.itemId
  const sender = game.players.get(senderId)
  const receiver = game.players.get(receiverId)
  if (!sender || !receiver) return res.send({ error: 'Invalid players' })

  const success = applyTrade(sender, receiver, itemId)
  if (success) {
    game.log.push({ round: game.round, playerId: senderId, action: 'trade', targetId: receiverId, itemId, timestamp: Date.now() })
  }
  totalActions++
  res.send({ success, senderInventory: sender.inventory.length, receiverInventory: receiver.inventory.length })
})

fastify.get('/game/:id/log', (req, res) => {
  const game = games.get((req.params as any).id)
  if (!game) return res.send({ error: 'Game not found' })
  const limit = Number((req.query as any).limit) || 20
  res.send({ log: game.log.slice(-limit), total: game.log.length })
})

fastify.post('/game/:id/end', (req, res) => {
  const game = games.get((req.params as any).id)
  if (!game) return res.send({ error: 'Game not found' })

  const endResult = endGame(game)
  game.status = 'finished'
  game.endedAt = Date.now()
  game.winner = endResult.winner
  totalActions++
  res.send(endResult)
})

fastify.get('/game/list', (req, res) => {
  const status = (req.query as any).status as string
  const gameList = [...games.values()]
    .filter(g => !status || g.status === status)
    .map(g => ({ id: g.id, name: g.name, players: g.players.size, maxPlayers: g.maxPlayers, status: g.status, round: g.round }))
  res.send({ games: gameList, total: gameList.length })
})

fastify.get('/game/leaderboard', (req, res) => {
  const leaderboard = computeLeaderboard([...players.values()])
  res.send({ leaderboard })
})

fastify.post('/player/create', (req, res) => {
  const body = req.body as any
  const name = body?.name || PLAYER_NAMES[Math.floor(Math.random() * PLAYER_NAMES.length)]
  const player = createPlayer(name)
  players.set(player.id, player)
  res.send({ player })
})

fastify.get('/player/:id', (req, res) => {
  const player = players.get((req.params as any).id)
  if (!player) return res.send({ error: 'Player not found' })
  res.send({ player })
})

fastify.get('/player/:id/stats', (req, res) => {
  const player = players.get((req.params as any).id)
  if (!player) return res.send({ error: 'Player not found' })
  const winRate = player.gamesPlayed > 0 ? player.wins / player.gamesPlayed : 0
  res.send({ playerId: player.id, name: player.name, level: player.level, xp: player.xp, wins: player.wins, losses: player.losses, winRate, gamesPlayed: player.gamesPlayed, gold: player.gold, inventorySize: player.inventory.length })
})

fastify.post('/player/:id/inventory', (req, res) => {
  const player = players.get((req.params as any).id)
  if (!player) return res.send({ error: 'Player not found' })
  const body = req.body as any
  const item = body?.item as Item
  if (!item) return res.send({ error: 'No item provided' })
  player.inventory.push(item)
  res.send({ success: true, inventorySize: player.inventory.length })
})

fastify.get('/shop/items', (req, res) => {
  const type = (req.query as any).type as Item['type']
  const items = type ? SHOP_ITEMS.filter(i => i.type === type) : SHOP_ITEMS
  res.send({ items, total: items.length })
})

fastify.post('/shop/buy', (req, res) => {
  const body = req.body as any
  const playerId = body?.playerId
  const itemId = body?.itemId
  const player = players.get(playerId)
  if (!player) return res.send({ error: 'Player not found' })
  const shopItem = SHOP_ITEMS.find(i => i.id === itemId)
  if (!shopItem) return res.send({ error: 'Item not found' })
  if (player.gold < shopItem.price) return res.send({ error: 'Not enough gold' })

  const item: Item = { id: shopItem.id, name: shopItem.name, type: shopItem.type, power: shopItem.power, value: shopItem.price }
  player.gold -= shopItem.price
  player.inventory.push(item)
  res.send({ success: true, goldRemaining: player.gold, item })
})

fastify.get('/stats', (req, res) => {
  res.send({ totalGames: games.size, totalPlayers: players.size, totalActions, activeGames: [...games.values()].filter(g => g.status === 'playing').length })
})

// ── Server ──────────────────────────────────────────────────────────────

const PORT = Number(process.env.PORT) || 3012

export async function startGameFastify(port = PORT) {
  await fastify.ready()
  return new Promise<{ server: any; port: number }>((resolve) => {
    fastify.listen({ port }, () => {
      console.log(`[game-fastify] listening on :${port}`)
      resolve({ server: fastify, port })
    })
  })
}

if (isDirectRun(import.meta.url)) {
  startGameFastify()
}
