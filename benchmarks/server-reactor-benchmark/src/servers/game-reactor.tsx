/**
 * Game API — Reactor implementation with useValue.
 * Uses useValue for mutable state — no Map copies, direct mutation.
 * 
 * Routes: 18 endpoints for multiplayer game management.
 */

import http from 'http'
import {
  createReactorCenter, useRequest, useValue, useMemo,
  executeToString, RenderMode,
  type WriterNode,
} from 'server-reactor'
import { Json, HtmlPage } from 'server-reactor-stdlib'
import {
  type Player, type GameRoom, type ActionLog, type Item, type ShopItem,
  SHOP_ITEMS, PLAYER_NAMES,
  createPlayer, createGameRoom, applyAttack, applyHeal, applyTrade,
  computeLeaderboard, endGame, serializeGame, nextPlayerId,
} from '../game-shared.js'
import { isDirectRun } from './direct-run.js'

// ── Game state component (single reactor manages all state) ──────────────

function GameApi(): WriterNode {
  const req = useRequest()
  const method = req.method as string
  const path = req.path as string
  const params = req.params as Record<string, string>
  const query = req.query as Record<string, string>
  const body = req.body as any

  // ── Global state (useValue — direct mutation, no copies) ────────────
  const games = useValue<Map<string, GameRoom>>(new Map())
  const players = useValue<Map<string, Player>>(new Map())
  const totalActions = useValue(0)

  // ── POST /game/create ───────────────────────────────────────────────
  if (path === '/game/create' && method === 'POST') {
    const hostName = body?.name || PLAYER_NAMES[Math.floor(Math.random() * PLAYER_NAMES.length)]
    const maxPlayers = body?.maxPlayers || 4
    const maxRounds = body?.maxRounds || 10
    const game = createGameRoom(hostName, maxPlayers, maxRounds)
    games.value.set(game.id, game)
    players.value.set(game.hostId, game.players.get(game.hostId)!)
    return <Json data={{ game: serializeGame(game) }} />
  }

  // ── POST /game/:id/join ────────────────────────────────────────────
  if (path.match(/^\/game\/game-\d+\/join$/) && method === 'POST') {
    const gameId = params.id
    const game = games.value.get(gameId)
    if (!game) return <Json data={{ error: 'Game not found' }} />
    if (game.status !== 'waiting') return <Json data={{ error: 'Game already started' }} />
    if (game.players.size >= game.maxPlayers) return <Json data={{ error: 'Game is full' }} />

    const playerName = body?.name || PLAYER_NAMES[Math.floor(Math.random() * PLAYER_NAMES.length)]
    const player = createPlayer(playerName)
    game.players.set(player.id, player)
    game.log.push({ round: 0, playerId: player.id, action: 'join' as const, timestamp: Date.now() })
    players.value.set(player.id, player)
    totalActions.value++
    return <Json data={{ playerId: player.id, game: serializeGame(game) }} />
  }

  // ── POST /game/:id/leave ───────────────────────────────────────────
  if (path.match(/^\/game\/game-\d+\/leave$/) && method === 'POST') {
    const gameId = params.id
    const playerId = body?.playerId
    const game = games.value.get(gameId)
    if (!game) return <Json data={{ error: 'Game not found' }} />

    game.players.delete(playerId)
    game.log.push({ round: game.round, playerId: playerId!, action: 'leave' as const, timestamp: Date.now() })
    if (game.players.size === 0) game.status = 'finished'
    totalActions.value++
    return <Json data={{ success: true }} />
  }

  // ── GET /game/:id ──────────────────────────────────────────────────
  if (path.match(/^\/game\/game-\d+$/) && method === 'GET') {
    const gameId = params.id
    const game = games.value.get(gameId)
    if (!game) return <Json data={{ error: 'Game not found' }} />
    return <Json data={{ game: serializeGame(game) }} />
  }

  // ── GET /game/:id/players ──────────────────────────────────────────
  if (path.match(/^\/game\/game-\d+\/players$/) && method === 'GET') {
    const gameId = params.id
    const game = games.value.get(gameId)
    if (!game) return <Json data={{ error: 'Game not found' }} />
    return <Json data={{ players: Object.fromEntries(game.players), total: game.players.size }} />
  }

  // ── POST /game/:id/start ───────────────────────────────────────────
  if (path.match(/^\/game\/game-\d+\/start$/) && method === 'POST') {
    const gameId = params.id
    const game = games.value.get(gameId)
    if (!game) return <Json data={{ error: 'Game not found' }} />
    if (game.status !== 'waiting') return <Json data={{ error: 'Game already started/ended' }} />
    if (game.players.size < 2) return <Json data={{ error: 'Need at least 2 players' }} />

    game.status = 'playing'
    game.round = 1
    game.startedAt = Date.now()
    totalActions.value++
    return <Json data={{ game: serializeGame(game) }} />
  }

  // ── POST /game/:id/move ────────────────────────────────────────────
  if (path.match(/^\/game\/game-\d+\/move$/) && method === 'POST') {
    const gameId = params.id
    const playerId = body?.playerId
    const action = body?.action as 'attack' | 'defend' | 'heal' | 'flee'
    const targetId = body?.targetId

    const game = games.value.get(gameId)
    if (!game) return <Json data={{ error: 'Game not found' }} />
    if (game.status !== 'playing') return <Json data={{ error: 'Game not in progress' }} />

    const player = game.players.get(playerId)
    if (!player || player.status !== 'alive') return <Json data={{ error: 'Invalid player' }} />

    let result: any = { action }

    if (action === 'attack' && targetId) {
      const target = game.players.get(targetId)
      if (!target || target.status !== 'alive') return <Json data={{ error: 'Invalid target' }} />
      const { damage, killed } = applyAttack(player, target)
      game.log.push({ round: game.round, playerId, action: 'attack', targetId, damage, timestamp: Date.now() })
      result = { ...result, damage, killed, targetHp: target.hp }
    } else if (action === 'heal' && targetId) {
      const target = game.players.get(targetId)
      if (!target) return <Json data={{ error: 'Invalid target' }} />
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

    // Check if round should advance
    const aliveCount = [...game.players.values()].filter(p => p.status === 'alive').length
    if (aliveCount <= 1 || game.log.filter(l => l.round === game.round).length >= aliveCount) {
      game.round++
      if (game.round > game.maxRounds) {
        const endResult = endGame(game)
        result = { ...result, gameOver: true, winner: endResult.winner, rankings: endResult.rankings }
      }
    }

    totalActions.value++
    return <Json data={result} />
  }

  // ── POST /game/:id/trade ───────────────────────────────────────────
  if (path.match(/^\/game\/game-\d+\/trade$/) && method === 'POST') {
    const gameId = params.id
    const senderId = body?.senderId
    const receiverId = body?.receiverId
    const itemId = body?.itemId

    const game = games.value.get(gameId)
    if (!game) return <Json data={{ error: 'Game not found' }} />

    const sender = game.players.get(senderId)
    const receiver = game.players.get(receiverId)
    if (!sender || !receiver) return <Json data={{ error: 'Invalid players' }} />

    const success = applyTrade(sender, receiver, itemId)
    if (success) {
      game.log.push({ round: game.round, playerId: senderId, action: 'trade', targetId: receiverId, itemId, timestamp: Date.now() })
    }
    totalActions.value++
    return <Json data={{ success, senderInventory: sender.inventory.length, receiverInventory: receiver.inventory.length }} />
  }

  // ── GET /game/:id/log ──────────────────────────────────────────────
  if (path.match(/^\/game\/game-\d+\/log$/) && method === 'GET') {
    const gameId = params.id
    const game = games.value.get(gameId)
    if (!game) return <Json data={{ error: 'Game not found' }} />
    const limit = Number(query.limit) || 20
    return <Json data={{ log: game.log.slice(-limit), total: game.log.length }} />
  }

  // ── POST /game/:id/end ─────────────────────────────────────────────
  if (path.match(/^\/game\/game-\d+\/end$/) && method === 'POST') {
    const gameId = params.id
    const game = games.value.get(gameId)
    if (!game) return <Json data={{ error: 'Game not found' }} />

    const endResult = endGame(game)
    game.status = 'finished'
    game.endedAt = Date.now()
    game.winner = endResult.winner
    totalActions.value++
    return <Json data={endResult} />
  }

  // ── GET /game/list ─────────────────────────────────────────────────
  if (path === '/game/list' && method === 'GET') {
    const status = query.status
    const gameList = [...games.value.values()]
      .filter(g => !status || g.status === status)
      .map(g => ({ id: g.id, name: g.name, players: g.players.size, maxPlayers: g.maxPlayers, status: g.status, round: g.round }))
    return <Json data={{ games: gameList, total: gameList.length }} />
  }

  // ── GET /game/leaderboard ──────────────────────────────────────────
  if (path === '/game/leaderboard' && method === 'GET') {
    const leaderboard = computeLeaderboard([...players.value.values()])
    return <Json data={{ leaderboard }} />
  }

  // ── POST /player/create ────────────────────────────────────────────
  if (path === '/player/create' && method === 'POST') {
    const name = body?.name || PLAYER_NAMES[Math.floor(Math.random() * PLAYER_NAMES.length)]
    const player = createPlayer(name)
    players.value.set(player.id, player)
    return <Json data={{ player } as any} />
  }

  // ── GET /player/:id ────────────────────────────────────────────────
  if (path.match(/^\/player\/player-\d+$/) && method === 'GET') {
    const playerId = params.id
    const player = players.value.get(playerId)
    if (!player) return <Json data={{ error: 'Player not found' }} />
    return <Json data={{ player } as any} />
  }

  // ── GET /player/:id/stats ──────────────────────────────────────────
  if (path.match(/^\/player\/player-\d+\/stats$/) && method === 'GET') {
    const playerId = params.id
    const player = players.value.get(playerId)
    if (!player) return <Json data={{ error: 'Player not found' }} />
    const winRate = player.gamesPlayed > 0 ? player.wins / player.gamesPlayed : 0
    return <Json data={{ playerId: player.id, name: player.name, level: player.level, xp: player.xp, wins: player.wins, losses: player.losses, winRate, gamesPlayed: player.gamesPlayed, gold: player.gold, inventorySize: player.inventory.length }} />
  }

  // ── POST /player/:id/inventory ─────────────────────────────────────
  if (path.match(/^\/player\/player-\d+\/inventory$/) && method === 'POST') {
    const playerId = params.id
    const player = players.value.get(playerId)
    if (!player) return <Json data={{ error: 'Player not found' }} />
    const item = body?.item as Item
    if (!item) return <Json data={{ error: 'No item provided' }} />
    player.inventory.push(item)
    return <Json data={{ success: true, inventorySize: player.inventory.length }} />
  }

  // ── GET /shop/items ────────────────────────────────────────────────
  if (path === '/shop/items' && method === 'GET') {
    const type = query.type as Item['type']
    const items = type ? SHOP_ITEMS.filter(i => i.type === type) : SHOP_ITEMS
    return <Json data={{ items, total: items.length }} />
  }

  // ── POST /shop/buy ─────────────────────────────────────────────────
  if (path === '/shop/buy' && method === 'POST') {
    const playerId = body?.playerId
    const itemId = body?.itemId
    const player = players.value.get(playerId)
    if (!player) return <Json data={{ error: 'Player not found' }} />
    const shopItem = SHOP_ITEMS.find(i => i.id === itemId)
    if (!shopItem) return <Json data={{ error: 'Item not found' }} />
    if (player.gold < shopItem.price) return <Json data={{ error: 'Not enough gold' }} />

    const item: Item = { id: shopItem.id, name: shopItem.name, type: shopItem.type, power: shopItem.power, value: shopItem.price }
    player.gold -= shopItem.price
    player.inventory.push(item)
    return <Json data={{ success: true, goldRemaining: player.gold, item }} />
  }

  // ── GET /stats (meta) ──────────────────────────────────────────────
  if (path === '/stats' && method === 'GET') {
    return <Json data={{ totalGames: games.value.size, totalPlayers: players.value.size, totalActions: totalActions.value, activeGames: [...games.value.values()].filter(g => g.status === 'playing').length }} />
  }

  return <Json data={{ error: 'Not found' }} />
}

// ── Server ──────────────────────────────────────────────────────────────

const PORT = Number(process.env.PORT) || 3010

export function startGameReactor(port = PORT) {
  const center = createReactorCenter('game-reactor')
  center.registerSync(['request:http'], GameApi)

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
        data: { method, url, path, query, params, headers: { 'content-type': 'application/json' }, body: bodyData ? JSON.stringify(bodyData) : undefined },
      }

      try {
        const [writer] = center.dispatchSync(event)
        if (!writer) { res.writeHead(404); res.end('Not found'); return }
        const html = executeToString(writer)
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(html)
      } catch (err: any) {
        res.writeHead(500); res.end(err.message)
      }
    }
  })

  return new Promise<{ server: any; port: number }>((resolve) => {
    server.listen(port, () => {
      console.log(`[game-reactor] listening on :${port}`)
      resolve({ server, port })
    })
  })
}

if (isDirectRun(import.meta.url)) {
  startGameReactor()
}
