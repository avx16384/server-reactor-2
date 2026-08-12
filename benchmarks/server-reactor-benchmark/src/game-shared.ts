/**
 * Multiplayer Game API — shared types and data.
 * A realistic complex-state API for benchmarking.
 * 
 * Game: "Arena Clash" — a turn-based multiplayer battle game.
 * 
 * Endpoints:
 *   POST /game/create          — create a new game room
 *   POST /game/:id/join        — join a game room
 *   POST /game/:id/leave       — leave a game room
 *   GET  /game/:id             — get game state
 *   GET  /game/:id/players     — list players in game
 *   POST /game/:id/start       — start the game (need ≥2 players)
 *   POST /game/:id/move        — player move (attack/defend/heal)
 *   POST /game/:id/trade       — trade items between players
 *   GET  /game/:id/log         — get action log
 *   POST /game/:id/end         — end game, compute results
 *   GET  /game/list            — list active games
 *   GET  /game/leaderboard     — global leaderboard
 *   POST /player/create        — create a player profile
 *   GET  /player/:id           — get player profile
 *   GET  /player/:id/stats     — get player stats
 *   POST /player/:id/inventory — add item to inventory
 *   GET  /shop/items           — list shop items
 *   POST /shop/buy             — buy item from shop
 */

// ── Types ───────────────────────────────────────────────────────────────

export interface Player {
  id: string
  name: string
  hp: number
  maxHp: number
  attack: number
  defense: number
  gold: number
  level: number
  xp: number
  inventory: Item[]
  status: 'alive' | 'dead' | 'fled'
  wins: number
  losses: number
  gamesPlayed: number
}

export interface Item {
  id: string
  name: string
  type: 'weapon' | 'armor' | 'potion' | 'scroll'
  power: number
  value: number
}

export interface GameRoom {
  id: string
  name: string
  hostId: string
  players: Map<string, Player>
  maxPlayers: number
  status: 'waiting' | 'playing' | 'finished'
  round: number
  maxRounds: number
  log: ActionLog[]
  winner: string | null
  createdAt: number
  startedAt: number | null
  endedAt: number | null
}

export interface ActionLog {
  round: number
  playerId: string
  action: 'attack' | 'defend' | 'heal' | 'trade' | 'flee' | 'join' | 'leave'
  targetId?: string
  itemId?: string
  damage?: number
  healAmount?: number
  timestamp: number
}

export interface LeaderboardEntry {
  playerId: string
  name: string
  wins: number
  losses: number
  winRate: number
  gamesPlayed: number
  totalKills: number
}

export interface ShopItem {
  id: string
  name: string
  type: Item['type']
  power: number
  price: number
  description: string
}

// ── Seed data ───────────────────────────────────────────────────────────

export const SHOP_ITEMS: ShopItem[] = [
  { id: 'sword-1', name: 'Iron Sword', type: 'weapon', power: 10, price: 50, description: 'A basic iron sword' },
  { id: 'sword-2', name: 'Steel Sword', type: 'weapon', power: 20, price: 120, description: 'A fine steel sword' },
  { id: 'sword-3', name: 'Dragon Slayer', type: 'weapon', power: 50, price: 500, description: 'Legendary blade' },
  { id: 'armor-1', name: 'Leather Armor', type: 'armor', power: 8, price: 40, description: 'Basic leather protection' },
  { id: 'armor-2', name: 'Chain Mail', type: 'armor', power: 18, price: 100, description: 'Sturdy chain mail' },
  { id: 'armor-3', name: 'Dragon Scale', type: 'armor', power: 45, price: 450, description: 'Impenetrable scales' },
  { id: 'potion-1', name: 'Health Potion', type: 'potion', power: 20, price: 15, description: 'Restores 20 HP' },
  { id: 'potion-2', name: 'Greater Potion', type: 'potion', power: 50, price: 40, description: 'Restores 50 HP' },
  { id: 'potion-3', name: 'Elixir', type: 'potion', power: 100, price: 100, description: 'Full HP restore' },
  { id: 'scroll-1', name: 'Fireball Scroll', type: 'scroll', power: 30, price: 60, description: 'Deals 30 damage to target' },
  { id: 'scroll-2', name: 'Shield Scroll', type: 'scroll', power: 25, price: 50, description: 'Grants 25 defense' },
  { id: 'scroll-3', name: 'Resurrect Scroll', type: 'scroll', power: 1, price: 200, description: 'Revive a fallen ally' },
]

export const PLAYER_NAMES = [
  'Aragon', 'Boromir', 'Celeborn', 'Denethor', 'Eowyn', 'Faramir',
  'Gandalf', 'Haldir', 'Isildur', 'Jarax', 'Kili', 'Legolas',
  'Mithrandir', 'Nazgul', 'Oropher', 'Pippin', 'Quenya', 'Radagast',
  'Samwise', 'Thranduil', 'Ungoliant', 'Varda', 'Wormtongue', 'Xenith',
]

// ── Game logic helpers ──────────────────────────────────────────────────

let _nextGameId = 1
let _nextPlayerId = 1

export function nextGameId(): string { return `game-${_nextGameId++}` }
export function nextPlayerId(): string { return `player-${_nextPlayerId++}` }

export function createPlayer(name: string): Player {
  return {
    id: nextPlayerId(),
    name,
    hp: 100,
    maxHp: 100,
    attack: 10 + Math.floor(Math.random() * 5),
    defense: 5 + Math.floor(Math.random() * 3),
    gold: 100,
    level: 1,
    xp: 0,
    inventory: [],
    status: 'alive',
    wins: 0,
    losses: 0,
    gamesPlayed: 0,
  }
}

export function createGameRoom(hostName: string, maxPlayers = 4, maxRounds = 10): GameRoom {
  const host = createPlayer(hostName)
  const players = new Map<string, Player>()
  players.set(host.id, host)
  return {
    id: nextGameId(),
    name: `Arena ${_nextGameId - 1}`,
    hostId: host.id,
    players,
    maxPlayers,
    status: 'waiting',
    round: 0,
    maxRounds,
    log: [],
    winner: null,
    createdAt: Date.now(),
    startedAt: null,
    endedAt: null,
  }
}

export function applyAttack(attacker: Player, defender: Player): { damage: number; killed: boolean } {
  const weaponBonus = attacker.inventory
    .filter(i => i.type === 'weapon')
    .reduce((s, i) => s + i.power, 0)
  const armorBonus = defender.inventory
    .filter(i => i.type === 'armor')
    .reduce((s, i) => s + i.power, 0)
  
  const rawDamage = attacker.attack + weaponBonus
  const mitigation = Math.floor(defender.defense * 0.5 + armorBonus * 0.3)
  const damage = Math.max(1, rawDamage - mitigation)
  
  defender.hp = Math.max(0, defender.hp - damage)
  const killed = defender.hp <= 0
  if (killed) defender.status = 'dead'
  
  // Attacker gains XP
  attacker.xp += damage * 2
  if (killed) {
    attacker.xp += 50
    attacker.gold += Math.floor(defender.gold * 0.3)
  }
  
  // Level up check
  const xpNeeded = attacker.level * 100
  if (attacker.xp >= xpNeeded) {
    attacker.level++
    attacker.attack += 2
    attacker.defense += 1
    attacker.maxHp += 10
    attacker.hp = Math.min(attacker.hp + 10, attacker.maxHp)
    attacker.xp -= xpNeeded
  }
  
  return { damage, killed }
}

export function applyHeal(healer: Player, target: Player): { healAmount: number; overHeal: number } {
  const potionBonus = healer.inventory
    .filter(i => i.type === 'potion')
    .reduce((s, i) => s + i.power, 0)
  
  const healAmount = Math.min(20 + Math.floor(potionBonus * 0.5), target.maxHp - target.hp)
  const overHeal = (20 + Math.floor(potionBonus * 0.5)) - healAmount
  target.hp += healAmount
  
  if (target.status === 'dead' && healer.inventory.some(i => i.type === 'scroll' && i.id === 'scroll-3')) {
    target.status = 'alive'
    target.hp = Math.floor(target.maxHp * 0.3)
    healer.inventory = healer.inventory.filter(i => i.id !== 'scroll-3')
  }
  
  healer.xp += healAmount
  return { healAmount, overHeal }
}

export function applyTrade(sender: Player, receiver: Player, itemId: string): boolean {
  const idx = sender.inventory.findIndex(i => i.id === itemId)
  if (idx === -1) return false
  
  const [item] = sender.inventory.splice(idx, 1)
  receiver.inventory.push(item)
  return true
}

export function computeLeaderboard(allPlayers: Player[]): LeaderboardEntry[] {
  return allPlayers
    .filter(p => p.gamesPlayed > 0)
    .map(p => ({
      playerId: p.id,
      name: p.name,
      wins: p.wins,
      losses: p.losses,
      winRate: p.gamesPlayed > 0 ? p.wins / p.gamesPlayed : 0,
      gamesPlayed: p.gamesPlayed,
      totalKills: 0, // simplified
    }))
    .sort((a, b) => b.wins - a.wins || b.winRate - a.winRate)
}

export function endGame(game: GameRoom): { winner: string | null; rankings: { playerId: string; name: string; hp: number; kills: number }[] } {
  game.status = 'finished'
  game.endedAt = Date.now()
  
  const alive = [...game.players.values()].filter(p => p.status === 'alive')
  
  // Winner is the alive player with most HP, or last standing
  let winner: Player | null = null
  if (alive.length === 1) {
    winner = alive[0]
  } else if (alive.length > 1) {
    winner = alive.sort((a, b) => b.hp - a.hp)[0]
  }
  
  game.winner = winner?.id ?? null
  
  // Update player stats
  for (const player of game.players.values()) {
    player.gamesPlayed++
    if (winner && player.id === winner.id) {
      player.wins++
    } else {
      player.losses++
    }
  }
  
  const rankings = [...game.players.values()]
    .sort((a, b) => {
      if (a.status === 'alive' && b.status !== 'alive') return -1
      if (a.status !== 'alive' && b.status === 'alive') return 1
      return b.hp - a.hp
    })
    .map(p => ({ playerId: p.id, name: p.name, hp: p.hp, kills: 0 }))
  
  return { winner: game.winner, rankings }
}

// Serialize GameRoom for JSON response (Map → Object)
export function serializeGame(game: GameRoom) {
  return {
    id: game.id,
    name: game.name,
    hostId: game.hostId,
    players: Object.fromEntries(game.players),
    maxPlayers: game.maxPlayers,
    status: game.status,
    round: game.round,
    maxRounds: game.maxRounds,
    log: game.log.slice(-20), // last 20 actions
    winner: game.winner,
    createdAt: game.createdAt,
    startedAt: game.startedAt,
    endedAt: game.endedAt,
  }
}
