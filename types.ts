
export enum GameState {
  LOBBY = 'LOBBY',
  JOINING = 'JOINING',
  INPUT = 'INPUT',
  REVEAL_JOKE = 'REVEAL_JOKE',
  TENSION = 'TENSION',
  STATS = 'STATS',
  WINNER = 'WINNER',
  REACTION = 'REACTION'
}

export interface Player {
  id: string;
  name: string;
  isHost: boolean;
  word?: string;
  contribution?: number;
  color: string;
}

export interface RoomState {
  id: string;
  hostId: string;
  players: Player[];
  status: GameState;
  jokeText?: string;
  winnerId?: string;
  explanation?: string;
}

export const PLAYER_COLORS = [
  'bg-pink-500', 'bg-purple-500', 'bg-blue-500', 'bg-green-500', 
  'bg-yellow-500', 'bg-orange-500', 'bg-red-500', 'bg-indigo-500',
  'bg-cyan-500', 'bg-teal-500'
];
