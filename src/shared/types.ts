export type Color = 'red' | 'green' | 'yellow' | 'blue';

export const COLORS: readonly Color[] = ['red', 'green', 'yellow', 'blue'] as const;

export type PowerUpType = 'shield' | 'double_step';

export type GameModeId =
  | 'classic'
  | 'classic_plus'
  | 'total_chaos'
  | 'betrayal'
  | 'speed_chaos'
  | 'custom';

export type WinCondition = 'classic' | 'points' | 'last_pin_standing';

export type PinClass = 'standard' | 'bishop' | 'sniper' | 'ninja' | 'tank';

export type ChaosTileType = 'boost' | 'bomb' | 'loot';

export interface Coord {
  row: number; // 0..14 (can be fractional for center home triangles or yard slots)
  col: number; // 0..14
}

export interface TokenState {
  id: number; // 0..3
  color: Color;
  /**
   * -1 = in yard
   * 0..50 = outer 52-square track (relative to color's start square)
   * 51..55 = color's private home column
   * 56 = finished in center home
   */
  progress: number;
  /** Turn counter value until which this token has a shield (exclusive at start of owner's next turn) */
  shieldedUntilTurn: number | null;
  pinClass: PinClass;
  abilityUsesLeft: number;
  abilityCooldownUntilTurn: number;
  eliminated: boolean;
}

export interface PlayerStats {
  rolls: number;
  sixes: number;
  rollCounts: [number, number, number, number, number, number];
  captures: number;
  capturedCount: number;
  tokensHome: number;
  powerUpsCollected: number;
  powerUpsUsed: number;
  consecutiveSixesForfeits: number;
  skippedTurns: number;
  points: number;
  snipes: number;
  betrayals: number;
  merciesGranted: number;
  bombsHit: number;
  portalsUsed: number;
  bountiesClaimed: number;
  catchUpLootReceived: number;
}

export interface PlayerState {
  id: string;
  nickname: string;
  avatar: string;
  color: Color | null;
  isSpectator: boolean;
  isHost: boolean;
  isReady: boolean;
  connected: boolean;
  disconnectedAt: number | null;
  removed: boolean;
  tokens: TokenState[];
  pinClasses: [PinClass, PinClass, PinClass, PinClass];
  powerUps: PowerUpType[];
  stats: PlayerStats;
  finishRank: number | null;
  bounty: number;
}

export interface RoomConfig {
  mode: GameModeId;
  winCondition: WinCondition;
  turnTimerSeconds: number;
  blockRule: boolean;
  bonusRollOnCaptureOrHome: boolean;
  continueAfterFirstWin: boolean;
  powerUpsEnabled: boolean;
  autoMoveSingleOption: boolean;
  balancedDice: boolean;
  memesEnabled: boolean;
  memeOnFirstHome: boolean;
  memeShowLoserReaction: boolean;
  shortTrackEnabled: boolean;
  pinClassesEnabled: boolean;
  snipeEnabled: boolean;
  alliancesEnabled: boolean;
  tradeEnabled: boolean;
  pleadEnabled: boolean;
  bountiesEnabled: boolean;
  chaosTilesEnabled: boolean;
  stormEnabled: boolean;
  portalsEnabled: boolean;
  catchUpLootEnabled: boolean;
}

export interface UploadedMeme {
  id: string;
  uploaderId: string;
  uploaderName: string;
  title: string;
  dataUrl: string;
}

export type GamePhase = 'lobby' | 'playing' | 'finished';
export type TurnPhase = 'waiting_for_roll' | 'waiting_for_move';

export interface BoardOrb {
  trackIndex: number;
  active: boolean;
  respawnAtTurn: number | null;
}

export interface ChaosTileState {
  trackIndex: number;
  type: ChaosTileType;
}

export interface AllianceRecord {
  id: string;
  players: [string, string];
  expiresAtTurn: number;
}

export interface AllianceOffer {
  id: string;
  fromPlayerId: string;
  toPlayerId: string;
  createdAt: number;
}

export interface TradeOffer {
  id: string;
  fromPlayerId: string;
  toPlayerId: string;
  offerPowerUp: PowerUpType | null;
  offerPoints: number;
  requestPowerUp: PowerUpType | null;
  requestPoints: number;
  createdAt: number;
}

export interface PleaRequest {
  id: string;
  fromPlayerId: string;
  toPlayerId: string;
  message: string;
  offerPoints: number;
  createdAt: number;
}

export interface ChaosEffectEvent {
  id: string;
  type:
    | 'snipe_laser'
    | 'bishop_snipe'
    | 'explosion'
    | 'portal'
    | 'ninja_smoke'
    | 'tank_armor'
    | 'storm_strike'
    | 'betrayal'
    | 'mercy'
    | 'trade';
  fromCoord?: Coord;
  toCoord?: Coord;
  color?: Color;
  title: string;
  subtitle?: string;
  timestamp: number;
}

export interface HighlightMoment {
  id: string;
  title: string;
  description: string;
  score: number;
  effect?: ChaosEffectEvent;
  timestamp: number;
}

export interface GameLogEntry {
  id: string;
  timestamp: number;
  type:
    | 'roll'
    | 'move'
    | 'capture'
    | 'home'
    | 'forfeit'
    | 'skip'
    | 'powerup'
    | 'system'
    | 'win'
    | 'chaos';
  color?: Color;
  playerName?: string;
  message: string;
  roll?: number;
}

export interface LegalMove {
  tokenId: number;
  fromProgress: number;
  toProgress: number;
  willCapture: Array<{ color: Color; tokenId: number }>;
  willReachHome: boolean;
  willCollectOrb: boolean;
}

export interface LastRollInfo {
  id: string;
  playerId: string;
  nickname: string;
  color: Color | null;
  roll: number;
  autoSkipped: boolean;
  forfeitedThreeSixes: boolean;
  timestamp: number;
}

export interface GameState {
  roomCode: string;
  phase: GamePhase;
  config: RoomConfig;
  players: PlayerState[];
  turnOrder: Color[];
  currentTurnIndex: number;
  turnPhase: TurnPhase;
  currentRoll: number | null;
  lastRoll: LastRollInfo | null;
  consecutiveSixes: number;
  activeDoubleStep: boolean;
  pendingShield: boolean;
  turnCount: number;
  turnStartedAt: number | null;
  turnDeadlineAt: number | null;
  orbs: BoardOrb[];
  chaosTiles: ChaosTileState[];
  stormWarnings: number[];
  stormStrikes: number[];
  alliances: AllianceRecord[];
  allianceOffers: AllianceOffer[];
  tradeOffers: TradeOffer[];
  pleaRequests: PleaRequest[];
  lastChaosEffect: ChaosEffectEvent | null;
  bestMoment: HighlightMoment | null;
  rankings: Color[];
  logs: GameLogEntry[];
  legalMoves: LegalMove[];
  lastMove: MoveResult | null;
  uploadedMemes: UploadedMeme[];
}

export interface MoveResult {
  moveId: string;
  playerId: string;
  color: Color;
  tokenId: number;
  fromProgress: number;
  toProgress: number;
  pathProgresses: number[];
  captured: Array<{ color: Color; tokenId: number; fromTrackIndex: number; progressLost: number }>;
  blockedByShield: Array<{ color: Color; tokenId: number }>;
  reachedHome: boolean;
  playerFinished: boolean;
  finishRank: number | null;
  grantedExtraTurn: boolean;
  powerUpCollected: PowerUpType | null;
  powerUpUsed: PowerUpType | null;
}

export interface ChatMessage {
  id: string;
  playerId: string;
  nickname: string;
  color: Color | null;
  avatar: string;
  text: string;
  timestamp: number;
}

export interface EmojiReaction {
  id: string;
  playerId: string;
  nickname: string;
  color: Color | null;
  emoji: string;
  timestamp: number;
}

export const AVATAR_OPTIONS = [
  '🦊', '🐼', '🐸', '🦁', '🐙', '🦄', '🐧', '🐯', '🐨', '🐲', '🦋', '🐝',
] as const;

export const ALLOWED_EMOJIS = ['😂', '😡', '🔥', '👏', '🎉', '😭', '🎲', '💀'] as const;

export const PIN_CLASSES: readonly PinClass[] = [
  'standard',
  'bishop',
  'sniper',
  'ninja',
  'tank',
] as const;

export const DEFAULT_PIN_LOADOUT: [PinClass, PinClass, PinClass, PinClass] = [
  'standard',
  'bishop',
  'sniper',
  'ninja',
];

export const DEFAULT_ROOM_CONFIG: RoomConfig = {
  mode: 'classic',
  winCondition: 'classic',
  turnTimerSeconds: 30,
  blockRule: false,
  bonusRollOnCaptureOrHome: true,
  continueAfterFirstWin: true,
  powerUpsEnabled: false,
  autoMoveSingleOption: true,
  balancedDice: true,
  memesEnabled: true,
  memeOnFirstHome: false,
  memeShowLoserReaction: true,
  shortTrackEnabled: false,
  pinClassesEnabled: false,
  snipeEnabled: false,
  alliancesEnabled: false,
  tradeEnabled: false,
  pleadEnabled: false,
  bountiesEnabled: false,
  chaosTilesEnabled: false,
  stormEnabled: false,
  portalsEnabled: false,
  catchUpLootEnabled: false,
};
