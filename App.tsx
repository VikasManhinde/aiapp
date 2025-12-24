
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { GameState, Player, RoomState, PLAYER_COLORS } from './types';
import { generateGameJoke, getWinnerExplanation, getReactionReply } from './services/geminiService';
import QRDisplay from './components/QRDisplay';
import { Peer, DataConnection } from 'peerjs';
import { 
  Users, 
  Crown, 
  Play, 
  Send, 
  Trophy, 
  MessageCircle, 
  RefreshCcw,
  Sparkles,
  Wifi,
  WifiOff,
  AlertCircle,
  Loader2,
  ChevronRight
} from 'lucide-react';

// Use a session-specific prefix to prevent collisions with other people running the app
const SESSION_ID = "PRDX-L"; 
const APP_PREFIX = `${SESSION_ID}-`;

const App: React.FC = () => {
  const [roomId, setRoomId] = useState<string>('');
  const [userName, setUserName] = useState<string>('');
  const [player, setPlayer] = useState<Player | null>(null);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [inputWord, setInputWord] = useState<string>('');
  const [countdown, setCountdown] = useState<number>(5);
  const [aiResponse, setAiResponse] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [isSignaling, setIsSignaling] = useState<boolean>(false);
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [connectionError, setConnectionError] = useState<string>('');

  const peerRef = useRef<Peer | null>(null);
  const connectionsRef = useRef<DataConnection[]>([]);
  const roomStateRef = useRef<RoomState | null>(null);

  useEffect(() => {
    roomStateRef.current = room;
  }, [room]);

  const broadcastState = useCallback((state: RoomState) => {
    console.log("Broadcasting State to", connectionsRef.current.length, "connections");
    connectionsRef.current.forEach(conn => {
      if (conn.open) {
        conn.send({ type: 'STATE_UPDATE', state });
      }
    });
  }, []);

  const handleConnection = useCallback((conn: DataConnection, isHost: boolean) => {
    conn.on('open', () => {
      console.log("P2P Socket Open with:", conn.peer);
      if (!connectionsRef.current.find(c => c.peer === conn.peer)) {
        connectionsRef.current.push(conn);
      }
      setIsConnected(true);
      setConnectionError('');
      
      if (!isHost && player) {
        conn.send({ type: 'JOIN', player });
      }
    });

    conn.on('data', (data: any) => {
      if (!data || typeof data !== 'object') return;

      switch (data.type) {
        case 'STATE_UPDATE':
          setRoom(data.state);
          break;

        case 'JOIN':
          if (isHost && roomStateRef.current) {
            const currentPlayers = roomStateRef.current.players;
            const exists = currentPlayers.find(p => p.id === data.player.id);
            if (!exists && currentPlayers.length < 10) {
              const pWithColor = { 
                ...data.player, 
                color: PLAYER_COLORS[currentPlayers.length % PLAYER_COLORS.length] 
              };
              const newState = {
                ...roomStateRef.current,
                players: [...currentPlayers, pWithColor]
              };
              setRoom(newState);
              // CRITICAL: Synchronize instantly so the laptop UI updates
              broadcastState(newState); 
            } else {
              // Inform joining client that the room is full (or already exists)
              conn.send({ type: 'JOIN_DENIED', reason: currentPlayers.length >= 10 ? 'FULL' : 'ALREADY_EXISTS' });
            }
          }
          break;

        case 'SUBMIT_WORD':
          if (isHost && roomStateRef.current) {
            const updatedPlayers = roomStateRef.current.players.map(p => 
              p.id === data.playerId ? { ...p, word: data.word } : p
            );
            const newState = { ...roomStateRef.current, players: updatedPlayers };
            setRoom(newState);
            broadcastState(newState);
            
            if (newState.players.every(p => p.word)) {
              processRound(newState);
            }
          }
          break;
        case 'JOIN_DENIED':
          // Show friendly message to the joining client
          if (data.reason === 'FULL') {
            setConnectionError('Room is full 🎉');
          } else {
            setConnectionError('Unable to join room');
          }
          break;
      }
    });

    conn.on('close', () => {
      connectionsRef.current = connectionsRef.current.filter(c => c.peer !== conn.peer);
      if (connectionsRef.current.length === 0 && !isHost) setIsConnected(false);
    });

    conn.on('error', (err) => {
      console.error("Connection Data Error:", err);
    });
  }, [broadcastState, player]);

  const initPeer = useCallback((id: string, isHost: boolean) => {
    setIsSignaling(true);
    setConnectionError('');
    
    if (peerRef.current) {
      peerRef.current.destroy();
    }

    const peerId = isHost ? `${APP_PREFIX}${id}` : undefined;
    const peer = new Peer(peerId, { debug: 1 });
    peerRef.current = peer;

    peer.on('open', (pid) => {
      console.log('Registered Peer ID:', pid);
      setIsSignaling(false);
      if (!isHost) {
        const conn = peer.connect(`${APP_PREFIX}${id}`, { reliable: true });
        handleConnection(conn, false);
      }
    });

    peer.on('connection', (conn) => {
      handleConnection(conn, true);
    });

    peer.on('error', (err) => {
      console.error("Peer System Failure:", err);
      setIsSignaling(false);
      if (err.type === 'peer-unavailable') {
        setConnectionError("Room not found. Check if the Host is online.");
      } else {
        setConnectionError(`Network Protocol Error: ${err.type}`);
      }
    });
  }, [handleConnection]);

  useEffect(() => {
    const handleLocation = () => {
      // Check for hash-based join links (works on GH Pages)
      const hash = window.location.hash;
      if (hash.startsWith('#join/')) {
        setRoomId(hash.replace('#join/', '').toUpperCase());
        return;
      }

      // Also support path-based links like /room/ABCD
      const pathMatch = window.location.pathname.match(/\/room\/(\w{1,})/i);
      if (pathMatch && pathMatch[1]) {
        setRoomId(pathMatch[1].toUpperCase());
        return;
      }
    };

    handleLocation();
    window.addEventListener('hashchange', handleLocation);
    window.addEventListener('popstate', handleLocation);
    return () => {
      window.removeEventListener('hashchange', handleLocation);
      window.removeEventListener('popstate', handleLocation);
    };
  }, []);

  const createRoom = () => {
    if (!userName.trim()) return;
    const newRoomId = Math.random().toString(36).substr(2, 4).toUpperCase();
    const host: Player = {
      id: Math.random().toString(36).substr(2, 9),
      name: userName,
      isHost: true,
      color: PLAYER_COLORS[0]
    };
    setRoomId(newRoomId);
    setPlayer(host);
    setRoom({
      id: newRoomId,
      hostId: host.id,
      players: [host],
      status: GameState.LOBBY
    });
    initPeer(newRoomId, true);
  };

  const joinRoom = () => {
    if (!userName.trim() || !roomId) return;
    const newPlayer: Player = {
      id: Math.random().toString(36).substr(2, 9),
      name: userName,
      isHost: false,
      color: PLAYER_COLORS[1]
    };
    setPlayer(newPlayer);
    initPeer(roomId, false);
  };

  const startGame = () => {
    if (!room || !player?.isHost) return;
    const newState = { ...room, status: GameState.INPUT };
    setRoom(newState);
    broadcastState(newState);
  };

  const submitWord = () => {
    if (!room || !player || !inputWord.trim()) return;
    const cleaned = inputWord.trim().toUpperCase();
    
    if (player.isHost) {
      const updatedPlayers = room.players.map(p => 
        p.id === player.id ? { ...p, word: cleaned } : p
      );
      const newState = { ...room, players: updatedPlayers };
      setRoom(newState);
      broadcastState(newState);
      if (newState.players.every(p => p.word)) processRound(newState);
    } else {
      connectionsRef.current[0]?.send({ type: 'SUBMIT_WORD', playerId: player.id, word: cleaned });
      setPlayer({ ...player, word: cleaned });
    }
  };

  const processRound = async (currentRoom: RoomState) => {
    setIsProcessing(true);
    const words = currentRoom.players.map(p => p.word!).filter(Boolean);
    const joke = await generateGameJoke(words);
    
    let remaining = 100;
    const updatedPlayersWithStats = currentRoom.players.map((p, i) => {
      const share = i === currentRoom.players.length - 1 ? remaining : Math.floor(Math.random() * (remaining / 1.5));
      remaining -= share;
      return { ...p, contribution: share };
    });

    const jokeRoom = { 
      ...currentRoom, 
      players: updatedPlayersWithStats,
      status: GameState.REVEAL_JOKE, 
      jokeText: joke 
    };
    setRoom(jokeRoom);
    broadcastState(jokeRoom);
    setIsProcessing(false);

    setTimeout(() => {
      const tensionRoom = { ...jokeRoom, status: GameState.TENSION };
      setRoom(tensionRoom);
      broadcastState(tensionRoom);
      startCountdown(tensionRoom);
    }, 5000);
  };

  const startCountdown = (currentRoom: RoomState) => {
    let count = 5;
    const timer = setInterval(() => {
      count--;
      setCountdown(count);
      if (count === 0) {
        clearInterval(timer);
        if (!player?.isHost) return;
        const nextRoom = { ...currentRoom, status: GameState.STATS };
        setRoom(nextRoom);
        broadcastState(nextRoom);
        setTimeout(() => {
          const winnerIndex = Math.floor(Math.random() * currentRoom.players.length);
          revealWinner(nextRoom, currentRoom.players[winnerIndex]);
        }, 4000);
      }
    }, 1000);
  };

  const revealWinner = async (currentRoom: RoomState, winner: Player) => {
    const explanation = await getWinnerExplanation(
      winner.name, 
      winner.word || '', 
      currentRoom.players.map(p => p.word || '')
    );
    const finalRoom = { 
      ...currentRoom, 
      status: GameState.WINNER, 
      winnerId: winner.id,
      explanation
    };
    setRoom(finalRoom);
    broadcastState(finalRoom);
  };

  const requestReaction = async (type: string) => {
    if (!room || !player) return;
    setIsProcessing(true);
    const reply = await getReactionReply(player.id === room.winnerId);
    setAiResponse(reply);
    setIsProcessing(false);
  };

  const resetGame = () => {
    if (!room || !player?.isHost) return;
    const resetRoom = {
      ...room,
      status: GameState.LOBBY,
      players: room.players.map(p => ({ ...p, word: undefined, contribution: undefined })),
      jokeText: undefined,
      winnerId: undefined,
      explanation: undefined
    };
    setRoom(resetRoom);
    broadcastState(resetRoom);
    setAiResponse('');
    setInputWord('');
  };

  // Setup View
  if (!player || (roomId && !isConnected && !player.isHost)) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-6 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-indigo-900/40 via-slate-950 to-slate-950">
        <div className="text-center mb-10 animate-in fade-in zoom-in duration-700">
          <div className="inline-block p-6 rounded-[2.5rem] bg-indigo-600 mb-6 shadow-3xl shadow-indigo-500/40 border-4 border-white/20">
            <Sparkles size={48} className="text-white animate-pulse" />
          </div>
          <h1 className="text-6xl font-black tracking-tighter italic uppercase text-white drop-shadow-2xl">Paradox Lab</h1>
          <p className="text-indigo-400 font-black text-xs uppercase tracking-[0.4em] mt-3">Advanced Social Entropy</p>
        </div>
        
        <div className="w-full max-w-sm glass-panel p-10 rounded-[3rem] shadow-2xl border border-white/10 space-y-8 animate-in slide-in-from-bottom-8 duration-500">
          {connectionError && (
            <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-2xl flex items-center gap-3 text-red-200 text-xs font-bold animate-in bounce-in">
              <AlertCircle size={18} className="shrink-0" /> {connectionError}
            </div>
          )}
          
          <div className="space-y-4">
            <label className="block text-[10px] font-black uppercase tracking-widest text-indigo-400 ml-1">Identity Token</label>
            <input 
              type="text" 
              placeholder="ENTER NAME" 
              className="w-full bg-slate-900 border-2 border-white/5 rounded-2xl px-6 py-5 text-white focus:outline-none focus:border-indigo-500 transition-all text-xl font-black placeholder:text-slate-800 uppercase tracking-tighter"
              value={userName}
              onChange={(e) => setUserName(e.target.value.toUpperCase())}
            />
          </div>

          {!player && !roomId && (
             <div className="space-y-4">
               <button 
                 onClick={createRoom}
                 disabled={!userName.trim() || isSignaling}
                 className="w-full bg-indigo-600 py-6 rounded-2xl font-black text-xl shadow-xl hover:bg-indigo-500 active:scale-95 transition-all flex items-center justify-center gap-3 disabled:opacity-50"
               >
                 {isSignaling ? <Loader2 className="animate-spin" /> : 'CREATE NEW LAB'}
               </button>
               <div className="flex items-center gap-4 px-2">
                 <div className="h-px flex-1 bg-white/5"></div>
                 <span className="text-[10px] font-black text-slate-700">OR JOIN EXISTING</span>
                 <div className="h-px flex-1 bg-white/5"></div>
               </div>
               <div className="flex gap-2">
                 <input 
                    type="text" 
                    placeholder="ROOM ID" 
                    className="flex-1 bg-slate-900/50 border border-white/10 rounded-xl px-4 py-3 text-white text-center font-black placeholder:text-slate-800"
                    value={roomId}
                    onChange={(e) => setRoomId(e.target.value.toUpperCase())}
                 />
                 <button onClick={joinRoom} disabled={!userName.trim() || !roomId} className="bg-white/5 hover:bg-white/10 px-4 rounded-xl border border-white/10 transition-all active:scale-95">
                   <ChevronRight />
                 </button>
               </div>
             </div>
          )}

          {roomId && (
            <button 
              onClick={joinRoom}
              disabled={!userName.trim() || isSignaling}
              className="w-full bg-indigo-600 py-6 rounded-2xl font-black text-xl shadow-xl hover:bg-indigo-500 active:scale-95 transition-all flex items-center justify-center gap-3 disabled:opacity-50"
            >
              {isSignaling ? <Loader2 className="animate-spin" /> : `SYNC TO ROOM ${roomId}`}
            </button>
          )}
        </div>
      </div>
    );
  }

  // Waiting Animation
  if (roomId && !room) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center text-center p-8">
         <div className="relative mb-12">
           <div className="absolute inset-0 bg-indigo-500 blur-[80px] opacity-10 animate-pulse"></div>
           <Loader2 size={80} className="text-indigo-500 animate-spin relative" />
         </div>
         <h2 className="text-3xl font-black italic uppercase text-white tracking-tighter">Handshaking...</h2>
         <p className="text-slate-500 font-bold text-sm mt-3 tracking-widest uppercase">Target Room: {roomId}</p>
         {connectionError && <p className="mt-8 text-red-400 font-black text-xs bg-red-400/10 px-6 py-3 rounded-2xl border border-red-400/20">{connectionError}</p>}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col items-center p-6 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-slate-900 via-slate-950 to-slate-950">
      {/* Dynamic Hub Header */}
      <div className="w-full max-w-lg flex justify-between items-center mb-10">
        <div className="flex items-center gap-4 bg-slate-800/40 p-3 rounded-3xl border border-white/5 pr-6">
           <div className="bg-indigo-600 p-2.5 rounded-2xl shadow-lg">
             <Crown size={20} className="text-white fill-white/20" />
           </div>
           <div>
             <p className="text-[9px] text-slate-500 uppercase font-black tracking-[0.2em]">Lab Code</p>
             <p className="text-xl font-black text-indigo-400 leading-none">{room?.id}</p>
           </div>
        </div>
        <div className={`flex items-center gap-4 px-5 py-3 rounded-3xl border border-white/5 ${isConnected ? 'bg-green-500/10' : 'bg-red-500/10'}`}>
           {isConnected ? <Wifi size={20} className="text-green-500" /> : <WifiOff size={20} className="text-red-500" />}
           <div className="text-right">
             <p className="text-[9px] text-slate-500 uppercase font-black tracking-[0.1em]">Signal</p>
             <p className={`text-xs font-black leading-none ${isConnected ? 'text-green-500' : 'text-red-500'}`}>{isConnected ? 'LIVE' : 'LOST'}</p>
           </div>
        </div>
      </div>

      <div className="w-full max-w-lg flex-1 flex flex-col">
        {room?.status === GameState.LOBBY && (
          <div className="flex-1 flex flex-col animate-in fade-in slide-in-from-bottom-4 duration-700">
            {player?.isHost && (
              <div className="mb-10 flex flex-col items-center">
                {isSignaling ? (
                  <div className="w-full max-w-xs h-96 bg-slate-900/50 rounded-[3rem] flex flex-col items-center justify-center border border-white/5 animate-pulse">
                     <Loader2 className="animate-spin text-slate-700" size={56} />
                     <p className="mt-6 text-[10px] font-black uppercase text-slate-600 tracking-[0.4em]">Acquiring Frequency...</p>
                  </div>
                ) : (
                  <QRDisplay roomId={room.id} />
                )}
              </div>
            )}
            
            <div className="glass-panel rounded-[3.5rem] p-10 flex-1 shadow-2xl border border-white/5 flex flex-col">
              <div className="flex justify-between items-center mb-10">
                <h2 className="text-3xl font-black italic flex items-center gap-4 uppercase tracking-tighter text-white">
                  <Users className="text-indigo-400" /> CREW
                </h2>
                <div className="bg-indigo-600/20 text-indigo-400 px-5 py-2 rounded-full text-xs font-black border border-indigo-500/20">
                  {room.players.length} / 10
                </div>
              </div>
              <div className="space-y-4 flex-1">
                {room.players.map((p, idx) => (
                  <div key={p.id} className="flex items-center gap-5 bg-white/5 p-5 rounded-[2rem] border border-white/5 animate-in slide-in-from-left duration-500 shadow-sm" style={{ animationDelay: `${idx * 100}ms` }}>
                    <div className={`w-14 h-14 rounded-2xl ${p.color} flex items-center justify-center font-black text-2xl text-white shadow-xl transform hover:rotate-6 transition-transform`}>
                      {p.name[0].toUpperCase()}
                    </div>
                    <div className="flex-1">
                      <p className="font-black text-xl flex items-center gap-3 text-slate-100 uppercase tracking-tighter">
                        {p.name} {p.id === player.id && <span className="text-[9px] bg-indigo-600 px-3 py-1 rounded-full text-white shadow-lg">HUB</span>}
                        {p.isHost && <Crown size={18} className="text-yellow-400" />}
                      </p>
                      <p className="text-[10px] text-slate-600 uppercase font-black tracking-widest mt-1">Biometric: OK</p>
                    </div>
                  </div>
                ))}
                {room.players.length === 1 && !player.isHost && (
                  <div className="h-full flex flex-col items-center justify-center text-center opacity-30 italic py-20">
                    <p className="text-slate-500 font-bold uppercase tracking-widest text-sm">Waiting for synchronization...</p>
                  </div>
                )}
              </div>
            </div>

            <div className="mt-10 sticky bottom-8">
              {player?.isHost ? (
                <button 
                  onClick={startGame}
                  disabled={room.players.length < 2}
                  className="w-full bg-green-500 hover:bg-green-400 py-7 rounded-[2.5rem] font-black text-3xl shadow-3xl shadow-green-900/40 active:scale-[0.98] transition-all flex items-center justify-center gap-4 disabled:opacity-20 disabled:grayscale uppercase tracking-tighter italic"
                >
                  <Play size={32} className="fill-current" /> LAUNCH LAB
                </button>
              ) : (
                <div className="bg-slate-900/60 backdrop-blur-3xl py-7 rounded-[2.5rem] border border-white/10 text-center shadow-2xl">
                  <p className="font-black animate-pulse text-indigo-400 italic text-base tracking-[0.4em] uppercase">Ready for Sync...</p>
                </div>
              )}
            </div>
          </div>
        )}

        {room?.status === GameState.INPUT && (
          <div className="flex-1 flex flex-col items-center justify-center animate-in zoom-in-95 duration-500">
            <div className="w-full glass-panel p-12 rounded-[4.5rem] border border-indigo-500/20 shadow-2xl text-center">
              <div className="mb-12">
                <p className="text-indigo-400 font-black uppercase text-xs tracking-[0.5em] mb-5">Entropy Input Sequence</p>
                <h2 className="text-6xl font-black italic tracking-tighter text-white leading-none">ONE WORD. <br/> TOTAL VOID.</h2>
              </div>

              {player?.word ? (
                <div className="py-12">
                   <div className="inline-flex flex-col items-center">
                      <div className={`p-16 rounded-[3rem] ${player.color} shadow-3xl shadow-indigo-500/50 mb-10 animate-bounce border-[12px] border-white/10`}>
                         <p className="text-5xl font-black uppercase text-white tracking-[0.1em] leading-none">{player.word}</p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="w-2 h-2 rounded-full bg-indigo-500 animate-ping"></span>
                        <p className="font-black text-slate-500 italic tracking-[0.2em] text-xs uppercase">Synched to Core</p>
                      </div>
                   </div>
                </div>
              ) : (
                <div className="space-y-8">
                  <input 
                    type="text" 
                    placeholder="???" 
                    className="w-full bg-slate-950 border-4 border-white/5 rounded-[2.5rem] px-8 py-10 text-5xl font-black text-center text-white focus:outline-none focus:border-indigo-500 transition-all uppercase tracking-[0.1em] placeholder:text-slate-900 shadow-2xl"
                    value={inputWord}
                    onChange={(e) => setInputWord(e.target.value.split(' ')[0].toUpperCase())}
                    maxLength={10}
                    autoFocus
                  />
                  <button 
                    onClick={submitWord}
                    disabled={!inputWord.trim()}
                    className="w-full bg-indigo-600 py-7 rounded-[2.5rem] font-black text-3xl shadow-3xl shadow-indigo-900/50 hover:bg-indigo-500 active:scale-95 transition-all flex items-center justify-center gap-4 uppercase tracking-tighter italic"
                  >
                    <Send size={28} /> INJECT DATA
                  </button>
                </div>
              )}
            </div>
            
            <div className="mt-16 flex flex-wrap justify-center gap-5">
              {room.players.map(p => (
                <div key={p.id} className={`w-5 h-5 rounded-full transition-all duration-1000 ${p.word ? 'bg-indigo-400 shadow-[0_0_30px_rgba(129,140,248,1)] scale-125 rotate-45' : 'bg-slate-800'}`}></div>
              ))}
            </div>
          </div>
        )}

        {/* ... Other game states remain structurally similar but themed ... */}
        {room?.status === GameState.REVEAL_JOKE && (
          <div className="flex-1 flex flex-col items-center justify-center text-center animate-in fade-in zoom-in-95 duration-1000">
            <h2 className="text-5xl md:text-7xl font-black italic px-4 text-white drop-shadow-[0_10px_10px_rgba(0,0,0,0.5)] leading-tight uppercase tracking-tighter">
              "{room.jokeText}"
            </h2>
            <div className="mt-20 flex flex-wrap justify-center gap-8">
               {room.players.map(p => (
                 <div key={p.id} className="flex flex-col items-center animate-in slide-in-from-bottom duration-700">
                    <div className={`px-8 py-5 rounded-[2rem] ${p.color} shadow-3xl mb-4 border-b-8 border-black/20`}>
                       <p className="font-black uppercase text-xl text-white tracking-widest">{p.word}</p>
                    </div>
                    <p className="text-[11px] font-black text-slate-500 uppercase tracking-[0.3em]">{p.name}</p>
                 </div>
               ))}
            </div>
          </div>
        )}

        {room?.status === GameState.TENSION && (
          <div className="flex-1 flex flex-col items-center justify-center animate-in zoom-in duration-700">
            <div className="w-64 h-64 rounded-full border-[20px] border-slate-900 border-t-indigo-600 animate-spin flex items-center justify-center relative shadow-3xl shadow-indigo-600/20">
              <span className="text-9xl font-black text-white italic animate-pulse tracking-tighter">{countdown}</span>
            </div>
            <h2 className="text-5xl font-black italic uppercase text-center mt-16 tracking-tighter text-white">RESONATING...</h2>
            <p className="text-indigo-500 font-black mt-4 uppercase tracking-[0.6em] text-xs">Seeking the Anomaly</p>
          </div>
        )}

        {room?.status === GameState.STATS && (
          <div className="flex-1 flex flex-col animate-in fade-in duration-700">
             <div className="mb-16 text-center">
                <h2 className="text-5xl font-black italic uppercase tracking-tighter text-white">THE ANALYSIS</h2>
                <div className="h-2 w-32 bg-indigo-600 mx-auto mt-6 rounded-full shadow-3xl shadow-indigo-500/50"></div>
             </div>
             <div className="space-y-12">
                {room.players.map((p, idx) => (
                  <div key={p.id} className="animate-in slide-in-from-left duration-700" style={{ animationDelay: `${idx * 150}ms` }}>
                    <div className="flex justify-between items-end mb-5 px-3">
                       <span className="font-black text-2xl text-slate-100 uppercase tracking-tighter">{p.name} <span className="text-slate-600 italic text-lg ml-3">"{p.word}"</span></span>
                       <span className="font-black text-5xl text-indigo-400 leading-none tracking-tighter">{p.contribution}%</span>
                    </div>
                    <div className="h-10 bg-slate-950 rounded-3xl overflow-hidden border-2 border-white/5 shadow-2xl">
                       <div 
                         className={`h-full ${p.color} transition-all duration-[4000ms] ease-out shadow-3xl border-r-4 border-white/20`}
                         style={{ width: `${p.contribution}%` }}
                       ></div>
                    </div>
                  </div>
                ))}
             </div>
          </div>
        )}

        {room?.status === GameState.WINNER && (
          <div className="flex-1 flex flex-col items-center justify-center animate-in zoom-in-90 duration-700 px-4">
            <div className="relative mb-20">
               <div className="absolute inset-0 bg-yellow-400 blur-[120px] opacity-20"></div>
               <div className={`relative w-64 h-64 rounded-[5rem] ${room.players.find(p => p.id === room.winnerId)?.color} flex items-center justify-center shadow-[0_50px_100px_rgba(0,0,0,0.9)] border-[16px] border-white/10 rotate-3`}>
                 <Trophy size={130} className="text-white drop-shadow-3xl" />
               </div>
               <div className="absolute -bottom-10 left-1/2 -translate-x-1/2 bg-yellow-400 text-black px-12 py-5 rounded-[2.5rem] font-black italic text-3xl shadow-3xl uppercase tracking-tighter">THE ANOMALY</div>
            </div>

            <h2 className="text-7xl font-black italic mb-12 text-center tracking-tighter text-white uppercase drop-shadow-2xl">{room.players.find(p => p.id === room.winnerId)?.name}</h2>
            
            <div className="glass-panel p-12 rounded-[4rem] border border-white/10 text-center max-w-sm mb-20 shadow-3xl relative">
               <div className="absolute -top-6 -right-6 bg-indigo-600 p-4 rounded-3xl shadow-3xl border-4 border-white/20">
                 <Sparkles size={32} className="text-white" />
               </div>
               <p className="text-3xl font-black text-slate-100 italic leading-tight tracking-tighter">"{room.explanation}"</p>
            </div>

            <div className="w-full space-y-5">
              <button onClick={() => requestReaction('complaint')} className="w-full bg-slate-900 hover:bg-slate-800 py-7 rounded-[2rem] font-black flex items-center justify-center gap-4 transition-all border border-white/5 uppercase tracking-[0.2em] text-[11px] italic text-slate-400"><MessageCircle size={28} /> PROTEST PROTOCOL</button>
              <button onClick={() => requestReaction('explain')} className="w-full bg-slate-900 hover:bg-slate-800 py-7 rounded-[2rem] font-black flex items-center justify-center gap-4 transition-all border border-white/5 uppercase tracking-[0.2em] text-[11px] italic text-slate-400"><RefreshCcw size={28} /> RE-CALCULATE</button>
            </div>

            {aiResponse && <div className="mt-10 p-10 bg-indigo-950/60 rounded-[3rem] text-center italic font-black text-indigo-100 border-2 border-indigo-500/30 animate-in slide-in-from-top-4 shadow-3xl text-2xl tracking-tighter leading-snug">"{aiResponse}"</div>}

            {player?.isHost && (
              <button onClick={resetGame} className="mt-24 w-full bg-indigo-600 py-10 rounded-[4rem] font-black text-5xl shadow-3xl hover:bg-indigo-500 active:scale-95 transition-all uppercase tracking-tighter italic border-t-8 border-white/20">NEXT ROUND</button>
            )}
          </div>
        )}
      </div>
      <div className="mt-20 text-[10px] text-slate-800 font-black uppercase tracking-[0.8em] text-center opacity-40">Paradox Research Facility • Signal Stable v2.6</div>
    </div>
  );
};

export default App;
