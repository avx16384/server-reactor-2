/**
 * Game API — Reactor Custom direct-mode implementation.
 * Direct writer mode for all routes — full runtime without patch/cache.
 */

import http from 'http'
import {
  createReactorCenter, ensureResponseWriter, executeWriter, streamWriter,
  type RequestUnpack, type WriterContext, type WriterNode,
} from 'server-reactor'
import {
  type Player, type GameRoom, type Item,
  SHOP_ITEMS, PLAYER_NAMES,
  createPlayer, createGameRoom, applyAttack, applyHeal, applyTrade,
  computeLeaderboard, endGame, serializeGame,
} from '../game-shared.js'
import { isDirectRun } from './direct-run.js'

// ── Global state (module-level, same as Express/Fastify) ────────────────
const games = new Map<string, GameRoom>()
const players = new Map<string, Player>()
let totalActions = 0

function json(data: any, status = 200): WriterNode {
  return ensureResponseWriter(
    { status, contentType: 'application/json' },
    [streamWriter(JSON.stringify(data))],
  )
}

// ── Direct handler ──────────────────────────────────────────────────────

function handleGameApi(ctx: RequestUnpack): WriterNode {
  const { path, method, params, query, body } = ctx

  // POST /game/create
  if (path === '/game/create' && method === 'POST') {
    const hostName = body?.name || PLAYER_NAMES[Math.floor(Math.random() * PLAYER_NAMES.length)]
    const maxPlayers = body?.maxPlayers || 4
    const maxRounds = body?.maxRounds || 10
    const game = createGameRoom(hostName, maxPlayers, maxRounds)
    games.set(game.id, game)
    players.set(game.hostId, game.players.get(game.hostId)!)
    return json({ game: serializeGame(game) })
  }

  // POST /game/:id/join
  if (path.match(/^\/game\/game-\d+\/join$/) && method === 'POST') {
    const gameId = params.id
    const game = games.get(gameId)
    if (!game) return json({ error: 'Game not found' })
    if (game.status !== 'waiting') return json({ error: 'Game already started' })
    if (game.players.size >= game.maxPlayers) return json({ error: 'Game is full' })

    const playerName = body?.name || PLAYER_NAMES[Math.floor(Math.random() * PLAYER_NAMES.length)]
    const player = createPlayer(playerName)
    game.players.set(player.id, player)
    game.log.push({ round: 0, playerId: player.id, action: 'join', timestamp: Date.now() })
    players.set(player.id, player)
    totalActions++
    return json({ playerId: player.id, game: serializeGame(game) })
  }

  // POST /game/:id/leave
  if (path.match(/^\/game\/game-\d+\/leave$/) && method === 'POST') {
    const gameId = params.id
    const game = games.get(gameId)
    if (!game) return json({ error: 'Game not found' })

    const playerId = body?.playerId
    game.players.delete(playerId)
    game.log.push({ round: game.round, playerId: playerId!, action: 'leave', timestamp: Date.now() })
    if (game.players.size === 0) game.status = 'finished'
    totalActions++
    return json({ success: true })
  }

  // GET /game/:id
  if (path.match(/^\/game\/game-\d+$/) && method === 'GET') {
    const game = games.get(params.id)
    if (!game) return json({ error: 'Game not found' })
    return json({ game: serializeGame(game) })
  }

  // GET /game/:id/players
  if (path.match(/^\/game\/game-\d+\/players$/) && method === 'GET') {
    const game = games.get(params.id)
    if (!game) return json({ error: 'Game not found' })
    return json({ players: Object.fromEntries(game.players), total: game.players.size })
  }

  // POST /game/:id/start
  if (path.match(/^\/game\/game-\d+\/start$/) && method === 'POST') {
    const game = games.get(params.id)
    if (!game) return json({ error: 'Game not found' })
    if (game.status !== 'waiting') return json({ error: 'Game already started/ended' })
    if (game.players.size < 2) return json({ error: 'Need at least 2 players' })

    game.status = 'playing'
    game.round = 1
    game.startedAt = Date.now()
    totalActions++
    return json({ game: serializeGame(game) })
  }

  // POST /game/:id/move
  if (path.match(/^\/game\/game-\d+\/move$/) && method === 'POST') {
    const game = games.get(params.id)
    if (!game) return json({ error: 'Game not found' })
    if (game.status !== 'playing') return json({ error: 'Game not in progress' })

    const playerId = body?.playerId
    const action = body?.action
    const targetId = body?.targetId
    const player = game.players.get(playerId)
    if (!player || player.status !== 'alive') return json({ error: 'Invalid player' })

    let result: any = { action }

    if (action === 'attack' && targetId) {
      const target = game.players.get(targetId)
      if (!target || target.status !== 'alive') return json({ error: 'Invalid target' })
      const { damage, killed } = applyAttack(player, target)
      game.log.push({ round: game.round, playerId, action: 'attack', targetId, damage, timestamp: Date.now() })
      result = { ...result, damage, killed, targetHp: target.hp }
    } else if (action === 'heal' && targetId) {
      const target = game.players.get(targetId)
      if (!target) return json({ error: 'Invalid target' })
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
    return json(result)
  }

  // POST /game/:id/trade
  if (path.match(/^\/game\/game-\d+\/trade$/) && method === 'POST') {
    const game = games.get(params.id)
    if (!game) return json({ error: 'Game not found' })

    const senderId = body?.senderId
    const receiverId = body?.receiverId
    const itemId = body?.itemId
    const sender = game.players.get(senderId)
    const receiver = game.players.get(receiverId)
    if (!sender || !receiver) return json({ error: 'Invalid players' })

    const success = applyTrade(sender, receiver, itemId)
    if (success) {
      game.log.push({ round: game.round, playerId: senderId, action: 'trade', targetId: receiverId, itemId, timestamp: Date.now() })
    }
    totalActions++
    return json({ success, senderInventory: sender.inventory.length, receiverInventory: receiver.inventory.length })
  }

  // GET /game/:id/log
  if (path.match(/^\/game\/game-\d+\/log$/) && method === 'GET') {
    const game = games.get(params.id)
    if (!game) return json({ error: 'Game not found' })
    const limit = Number(query.limit) || 20
    return json({ log: game.log.slice(-limit), total: game.log.length })
  }

  // POST /game/:id/end
  if (path.match(/^\/game\/game-\d+\/end$/) && method === 'POST') {
    const game = games.get(params.id)
    if (!game) return json({ error: 'Game not found' })

    const endResult = endGame(game)
    game.status = 'finished'
    game.endedAt = Date.now()
    game.winner = endResult.winner
    totalActions++
    return json(endResult)
  }

  // GET /game/list
  if (path === '/game/list' && method === 'GET') {
    const status = query.status
    const gameList = [...games.values()]
      .filter(g => !status || g.status === status)
      .map(g => ({ id: g.id, name: g.name, players: g.players.size, maxPlayers: g.maxPlayers, status: g.status, round: g.round }))
    return json({ games: gameList, total: gameList.length })
  }

  // GET /game/leaderboard
  if (path === '/game/leaderboard' && method === 'GET') {
    const leaderboard = computeLeaderboard([...players.values()])
    return json({ leaderboard })
  }

  // POST /player/create
  if (path === '/player/create' && method === 'POST') {
    const name = body?.name || PLAYER_NAMES[Math.floor(Math.random() * PLAYER_NAMES.length)]
    const player = createPlayer(name)
    players.set(player.id, player)
    return json({ player })
  }

  // GET /player/:id
  if (path.match(/^\/player\/player-\d+$/) && method === 'GET') {
    const player = players.get(params.id)
    if (!player) return json({ error: 'Player not found' })
    return json({ player })
  }

  // GET /player/:id/stats
  if (path.match(/^\/player\/player-\d+\/stats$/) && method === 'GET') {
    const player = players.get(params.id)
    if (!player) return json({ error: 'Player not found' })
    const winRate = player.gamesPlayed > 0 ? player.wins / player.gamesPlayed : 0
    return json({ playerId: player.id, name: player.name, level: player.level, xp: player.xp, wins: player.wins, losses: player.losses, winRate, gamesPlayed: player.gamesPlayed, gold: player.gold, inventorySize: player.inventory.length })
  }

  // POST /player/:id/inventory
  if (path.match(/^\/player\/player-\d+\/inventory$/) && method === 'POST') {
    const player = players.get(params.id)
    if (!player) return json({ error: 'Player not found' })
    const item = body?.item as Item
    if (!item) return json({ error: 'No item provided' })
    player.inventory.push(item)
    return json({ success: true, inventorySize: player.inventory.length })
  }

  // GET /shop/items
  if (path === '/shop/items' && method === 'GET') {
    const type = query.type as Item['type']
    const items = type ? SHOP_ITEMS.filter(i => i.type === type) : SHOP_ITEMS
    return json({ items, total: items.length })
  }

  // POST /shop/buy
  if (path === '/shop/buy' && method === 'POST') {
    const playerId = body?.playerId
    const itemId = body?.itemId
    const player = players.get(playerId)
    if (!player) return json({ error: 'Player not found' })
    const shopItem = SHOP_ITEMS.find(i => i.id === itemId)
    if (!shopItem) return json({ error: 'Item not found' })
    if (player.gold < shopItem.price) return json({ error: 'Not enough gold' })

    const item: Item = { id: shopItem.id, name: shopItem.name, type: shopItem.type, power: shopItem.power, value: shopItem.price }
    player.gold -= shopItem.price
    player.inventory.push(item)
    return json({ success: true, goldRemaining: player.gold, item })
  }

  // GET /stats
  if (path === '/stats' && method === 'GET') {
    return json({ totalGames: games.size, totalPlayers: players.size, totalActions, activeGames: [...games.values()].filter(g => g.status === 'playing').length })
  }

  return json({ error: 'Not found' }, 404)
}

// ── Server ──────────────────────────────────────────────────────────────

const PORT = Number(process.env.PORT) || 3013

export function startGameReactorCustom(port = PORT) {
  const center = createReactorCenter('game-reactor-custom')
  center.registerSync(['request:http'], handleGameApi, { mode: 'direct' })

  const server = http.createServer((req, res) => {
    const method = req.method || 'GET'
    const url = req.url || '/'
    const [path, queryStr] = url.split('?')
    const query: Record<string, string> = {}
    if (queryStr) {
      for (const pair of queryStr.split('&')) {
        const [k, v] = pair.split('=')
        query[decodeURIComponent(k)] = decodeURIComponent(v || '')
      }
    }
    const params: Record<string, string> = {}
    const pathMatch = path.match(/\/(game|player)\/([^/]+)/)
    if (pathMatch) params.id = pathMatch[2]

    let bodyData: any = undefined
    if (method === 'POST') {
      const chunks: Buffer[] = []
      req.on('data', (chunk: Buffer) => chunks.push(chunk))
      req.on('end', () => {
        const raw = Buffer.concat(chunks).toString()
        try { bodyData = JSON.parse(raw) } catch { bodyData = {} }
        handleRequest()
      })
    } else {
      handleRequest()
    }

    function handleRequest() {
      const event = {
        type: 'request:http',
        timestamp: Date.now(),
        source: 'bench',
        data: { method, url, path, query, params, headers: { 'content-type': 'application/json' }, body: bodyData },
      }

      try {
        const [writer] = center.dispatchSync(event)
        if (!writer) { res.writeHead(404); res.end('Not found'); return }
        const writerCtx: WriterContext = {
          request: event.data,
          response: { ...((writer as any)._response || {}), headers: { ...((writer as any)._response?.headers || {}) } },
        }
        const result = executeWriter(writer, writerCtx)
        res.writeHead(writerCtx.response?.status || 200, {
          ...(writerCtx.response?.headers || {}),
          'Content-Type': writerCtx.response?.contentType || 'application/json',
        })
        res.end(result.json !== undefined ? JSON.stringify(result.json) : result.html)
      } catch (err: any) {
        res.writeHead(500); res.end(err.message)
      }
    }
  })

  return new Promise<{ server: any; port: number }>((resolve) => {
    server.listen(port, () => {
      console.log(`[game-reactor-custom] listening on :${port}`)
      resolve({ server, port })
    })
  })
}

if (isDirectRun(import.meta.url)) {
  startGameReactorCustom()
}
