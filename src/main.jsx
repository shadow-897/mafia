import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUpRight, Copy, Moon, Sun, Eye, ChevronRight, Volume2, VolumeX, RotateCcw, Send } from 'lucide-react';
import './style.css';

function App() {
  const [screen, setScreen] = useState('home');
  const [roomCode, setRoomCode] = useState('');
  const [createdCode, setCreatedCode] = useState('');
  const [playerName, setPlayerName] = useState('Host');
  const [maxPlayers, setMaxPlayers] = useState(8);
  const [mafiaCount, setMafiaCount] = useState(1);
  const [doctorCount, setDoctorCount] = useState(1);
  const [copCount, setCopCount] = useState(1);

  const [playerId, setPlayerId] = useState(null);
  const [hostId, setHostId] = useState(null);
  const [players, setPlayers] = useState([]);
  const [role, setRole] = useState(null);
  const [showRole, setShowRole] = useState(false);
  const [phase, setPhase] = useState('night');
  const [selected, setSelected] = useState(null);
  const [muted, setMuted] = useState(true);
  const [toast, setToast] = useState('');
  const [round, setRound] = useState(1);
  const [nightSubmitted, setNightSubmitted] = useState(false);
  const [copResult, setCopResult] = useState('');
  const [copFlash, setCopFlash] = useState(null);
  const [nightSummary, setNightSummary] = useState([]);
  const [voteSummary, setVoteSummary] = useState([]);
  const [votes, setVotes] = useState({});
  const [votingEndsAt, setVotingEndsAt] = useState(null);
  const [timeLeft, setTimeLeft] = useState(150);
  const [chat, setChat] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [winner, setWinner] = useState(null);
  const [mafiaNames, setMafiaNames] = useState([]);

  const code = createdCode || '1234';
  const shareLink = `${window.location.origin}/?room=${code}`;

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const r = params.get('room');
    if (r) {
      setRoomCode(r.slice(0, 4));
      setScreen('join');
    }
  }, []);
  const me = players.find((p) => p.id === playerId);
  const isAlive = me ? me.alive !== false : true;

  const notify = (message) => {
    setToast(message);
    window.setTimeout(() => setToast(''), 3000);
  };

  const createRoom = async () => {
    try {
      const res = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: playerName,
          maxPlayers,
          mafiaCount,
          doctorCount,
          copCount,
        }),
      });
      const data = await res.json();
      setCreatedCode(data.code);
      setHostId(data.hostId);
      setPlayers(data.players);
      setPlayerId(data.playerId);
      setScreen('lobby');
    } catch {
      notify('Could not create room.');
    }
  };

  const joinRoom = async () => {
    const cleanCode = roomCode.trim().toUpperCase();
    if (cleanCode.length < 4) return notify('Enter a valid room code.');
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(cleanCode)}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: playerName }),
      });
      const data = await res.json();
      if (!res.ok) return notify(data.error || 'Room not found.');
      setCreatedCode(data.code);
      setHostId(data.hostId);
      setPlayers(data.players);
      setPlayerId(data.playerId);
      setScreen('lobby');
    } catch {
      notify('Could not join room.');
    }
  };

  useEffect(() => {
    if (!createdCode || (screen !== 'lobby' && screen !== 'role' && screen !== 'game')) return;
    const poll = async () => {
      try {
        const res = await fetch(`/api/rooms/${encodeURIComponent(createdCode)}`);
        if (res.ok) {
          const data = await res.json();
          setPlayers(data.players);
          if (data.hostId) setHostId(data.hostId);
          if (data.started && screen === 'lobby' && playerId && data.roles?.[playerId]) {
            setRole(data.roles[playerId]);
            setShowRole(false);
            setScreen('role');
          }
          if (data.phase && data.phase !== phase) {
            setPhase(data.phase);
            setSelected(null);
            setNightSubmitted(false);
            if (data.phase === 'night') {
              setCopResult('');
              setCopFlash(null);
            }
          }
          if (data.round && data.round !== round) setRound(data.round);
          if (data.nightSummary) setNightSummary(data.nightSummary);
          if (data.voteSummary) {
            if (data.voteSummary.length > 0 && data.voteSummary[0] !== voteSummary[0]) {
              notify(data.voteSummary[0]);
            }
            setVoteSummary(data.voteSummary);
          }
          if (data.votes) setVotes(data.votes);
          if (data.votingEndsAt !== undefined) setVotingEndsAt(data.votingEndsAt);
          if (data.chat) setChat(data.chat);
          if (data.winner) {
            setWinner(data.winner);
            setMafiaNames(data.mafiaNames || []);
          }
        }
      } catch {}
    };
    const id = window.setInterval(poll, 1500);
    return () => window.clearInterval(id);
  }, [createdCode, screen, playerId, phase, round]);

  useEffect(() => {
    if (phase !== 'day' || !votingEndsAt || winner) return;
    const tick = () => {
      const secs = Math.max(0, Math.ceil((votingEndsAt - Date.now()) / 1000));
      setTimeLeft(secs);
      if (secs === 0) {
        fetch(`/api/rooms/${encodeURIComponent(createdCode)}/resolve-vote`, { method: 'POST' }).catch(() => {});
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [phase, votingEndsAt, createdCode, winner]);

  const startGame = async () => {
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(createdCode)}/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerId }),
      });
      if (!res.ok) return notify('Could not start game.');
      const data = await res.json();
      if (playerId && data.roles?.[playerId]) {
        setRole(data.roles[playerId]);
      }
      setShowRole(false);
      setWinner(null);
      setScreen('role');
    } catch {
      notify('Could not start game.');
    }
  };

  const submitNightAction = async () => {
    if (!selected) return notify('Select a player first.');
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(createdCode)}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerId, targetId: selected }),
      });
      const data = await res.json();
      if (!res.ok) return notify(data.error || 'Action not allowed.');
      setNightSubmitted(true);
      if (data.copResult) {
        setCopResult(data.copResult);
        setCopFlash({ targetId: data.copTargetId, isMafia: data.copIsMafia });
        notify(data.copResult);
      } else {
        notify('Night action recorded.');
      }
      if (data.winner) setWinner(data.winner);
      if (data.allDone && !data.winner) {
        setPhase(data.phase);
        setSelected(null);
        setNightSubmitted(false);
      }
    } catch {
      notify('Could not submit action.');
    }
  };

  const castVote = async () => {
    if (!selected) return notify('Choose a player before voting.');
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(createdCode)}/vote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerId, targetId: selected }),
      });
      if (!res.ok) return notify('Could not cast vote.');
      notify('Your vote has been recorded.');
    } catch {
      notify('Could not cast vote.');
    }
  };

  const sendChat = async (e) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(createdCode)}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerId, text: chatInput }),
      });
      if (res.ok) {
        const data = await res.json();
        setChat(data.chat);
        setChatInput('');
      }
    } catch {}
  };

  const reset = () => {
    setScreen('home');
    setRole(null);
    setPhase('night');
    setRound(1);
    setSelected(null);
    setVotes({});
    setWinner(null);
    setNightSummary([]);
    setVoteSummary([]);
    setCopResult('');
  };

  const voteCounts = {};
  Object.values(votes).forEach((tid) => {
    voteCounts[tid] = (voteCounts[tid] || 0) + 1;
  });

  return <div className="app-shell">
    <div className="grain" />
    <div className="mafia-bg-face" aria-hidden="true">
      <svg viewBox="0 0 240 260" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M40 96 C62 84, 178 84, 200 96 L184 82 L172 34 C168 22, 152 18, 120 22 C88 18, 72 22, 68 34 L56 82 Z" fill="currentColor" opacity="0.9"/>
        <ellipse cx="120" cy="96" rx="96" ry="13" fill="currentColor"/>
        <path d="M74 106 C74 148, 86 186, 120 202 C154 186, 166 148, 166 106 Z" fill="currentColor" opacity="0.85"/>
        <path d="M84 124 L112 132 L106 140 L84 134 Z" fill="#080708"/>
        <path d="M156 124 L128 132 L134 140 L156 134 Z" fill="#080708"/>
        <path d="M52 248 L88 192 L120 218 L152 192 L188 248 Z" fill="currentColor" opacity="0.75"/>
        <path d="M110 212 L120 248 L130 212 Z" fill="#080708"/>
      </svg>
    </div>
    <header className="topbar">
      <button className="wordmark" onClick={reset} aria-label="Mafia home"><span className="mark">M</span><span>MAFIA<span className="wordmark-dot">.</span></span></button>
      <div className="top-meta"><span className="live-dot" /> PRIVATE GAME EXPERIENCE <span className="top-divider" /> EST. MMXXV</div>
      <button className="sound-toggle" onClick={() => setMuted(!muted)} aria-label="Toggle sound">{muted ? <VolumeX size={16}/> : <Volume2 size={16}/>}</button>
    </header>

    <main>
      <AnimatePresence mode="wait">
        {screen === 'home' && <motion.section key="home" className="home-view" initial={{opacity:0,y:16}} animate={{opacity:1,y:0}} exit={{opacity:0,y:-12}} transition={{duration:.55,ease:[.22,1,.36,1]}}>
          <div className="hero-kicker"><span className="kicker-line"/> A GAME OF TRUST & DECEPTION <span className="kicker-line"/></div>
          <h1>Everyone has<br/><em>something</em> to hide.</h1>
          <p className="hero-copy">Gather your circle. A city full of secrets.<br/>One question — who can you trust?</p>
          <div className="hero-actions"><button className="primary-btn" onClick={() => setScreen('create')}>Create private room <ArrowUpRight size={17}/></button><button className="text-btn" onClick={() => setScreen('join')}>Join with code <ChevronRight size={15}/></button></div>
          <div className="hero-foot"><span>ANY GROUP SIZE</span><span className="hero-foot-center">NO ONE IS ABOVE SUSPICION</span><span>EST. 10–20 MIN</span></div>
          <div className="hero-stamp">THE<br/>CITY<br/><b>NEVER</b><br/>SLEEPS<span>✳</span></div>
        </motion.section>}

        {screen === 'create' && <motion.section key="create" className="form-view" initial={{opacity:0,y:18}} animate={{opacity:1,y:0}} exit={{opacity:0}}>
          <button className="back-link" onClick={() => setScreen('home')}>← BACK</button><div className="eyebrow">HOST SETTINGS</div><h2>Create your<br/><em>private room.</em></h2>
          <label className="field-label">YOUR NAME</label><input className="line-input" value={playerName} onChange={e => setPlayerName(e.target.value)} placeholder="Choose an alias" maxLength={18}/>
          <div className="config-grid">
            <div><label className="field-label">PLAYERS</label><input className="line-input" type="number" min={3} max={24} value={maxPlayers} onChange={e => setMaxPlayers(Number(e.target.value))}/></div>
            <div><label className="field-label">MAFIA</label><input className="line-input" type="number" min={1} max={6} value={mafiaCount} onChange={e => setMafiaCount(Number(e.target.value))}/></div>
            <div><label className="field-label">DOCTORS</label><input className="line-input" type="number" min={0} max={4} value={doctorCount} onChange={e => setDoctorCount(Number(e.target.value))}/></div>
            <div><label className="field-label">COPS</label><input className="line-input" type="number" min={0} max={4} value={copCount} onChange={e => setCopCount(Number(e.target.value))}/></div>
          </div>
          <button className="primary-btn form-submit" onClick={createRoom}>Create room <ArrowUpRight size={17}/></button>
        </motion.section>}

        {screen === 'join' && <motion.section key="join" className="form-view" initial={{opacity:0,y:18}} animate={{opacity:1,y:0}} exit={{opacity:0}}>
          <button className="back-link" onClick={() => setScreen('home')}>← BACK</button><div className="eyebrow">YOU HAVE BEEN INVITED</div><h2>Enter the<br/><em>inner circle.</em></h2>
          <label className="field-label">ROOM CODE</label><input className="line-input code-input" value={roomCode} onChange={e => setRoomCode(e.target.value)} placeholder="E.G. N0IR-28" maxLength={9}/>
          <label className="field-label">YOUR NAME</label><input className="line-input" value={playerName} onChange={e => setPlayerName(e.target.value)} placeholder="Choose an alias" maxLength={18}/>
          <button className="primary-btn form-submit" onClick={joinRoom}>Enter room <ArrowUpRight size={17}/></button>
        </motion.section>}

        {screen === 'lobby' && <motion.section key="lobby" className="lobby-view" initial={{opacity:0,y:18}} animate={{opacity:1,y:0}} exit={{opacity:0}}>
          <div className="eyebrow">PRIVATE ROOM · {code}</div><div className="lobby-heading"><div><h2>The room<br/><em>is waiting.</em></h2><p className="muted-copy">Invite your people. Trust none of them.</p></div><div className="room-code-box"><span>ROOM CODE</span><strong>{code}</strong><div style={{display:'flex',gap:'8px',flexWrap:'wrap'}}><button onClick={() => {navigator.clipboard?.writeText(code);notify('Room code copied.')}}><Copy size={13}/> CODE</button><button onClick={() => {navigator.clipboard?.writeText(shareLink);notify('Shareable link copied.')}}><Copy size={13}/> LINK</button></div></div></div>
          <div className="lobby-rule"/><div className="players-head"><span>PLAYERS <b>{players.length}</b></span><span><i className="live-dot"/> {players.filter(p=>p.online).length} CONNECTED</span></div>
          <div className="player-grid">{players.map((p,i)=><motion.div key={p.id} className={`player-tile ${!p.online?'offline':''}`} initial={{opacity:0,y:12}} animate={{opacity:1,y:0}} transition={{delay:i*.045}}><span className="player-index">0{i+1}</span><span className="player-avatar">{p.name.slice(0,1).toUpperCase()}</span><span className="player-name">{p.id===playerId?`${p.name} (You)`:p.name}</span><span className="player-status">{p.online?'READY':'AWAY'}</span></motion.div>)}</div>
          <div className="lobby-bottom">
            <span>HOST CONTROLS · PRIVATE ROOM</span>
            {playerId === hostId ? (
              <button className="primary-btn" onClick={startGame}>Begin the game <ArrowUpRight size={17}/></button>
            ) : (
              <span className="muted-copy">Waiting for the host to start...</span>
            )}
          </div>
        </motion.section>}

        {screen === 'role' && <motion.section key="role" className="role-view" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}>
          <div className="eyebrow">YOUR IDENTITY IS SECRET</div><h2>Tonight, you are<br/><em>not who they think.</em></h2>
          <motion.button
            className={`role-card ${showRole?'revealed':''} ${showRole && role?.name ? `${role.name.toLowerCase()}-revealed` : ''}`}
            onClick={() => setShowRole(s => !s)}
            whileHover={{ y: -8, rotateX: 6, rotateY: -6, scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            animate={{ rotateY: showRole ? 360 : 0 }}
            transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
          >
            <span className="card-top">MAFIA <span>№ 0{round}</span></span><span className="card-symbol">{showRole ? role?.icon : '✳'}</span><span className="card-role">{showRole ? role?.name : 'YOUR ROLE'}</span><span className="card-desc">{showRole ? role?.desc : 'TAP TO REVEAL YOUR IDENTITY'}</span><span className="card-bottom">{showRole ? role?.team : 'TAP AGAIN TO HIDE'} <span>✳</span></span>
          </motion.button>
          <p className="role-note">Tap the card to flip and hide your role before entering.</p>
          <motion.button className="primary-btn" initial={{opacity:0,y:8}} animate={{opacity:1,y:0}} onClick={() => setScreen('game')}>Enter the city <ArrowUpRight size={17}/></motion.button>
        </motion.section>}

        {screen === 'game' && <motion.section key="game" className="game-view" initial={{opacity:0,y:18}} animate={{opacity:1,y:0}} exit={{opacity:0}}>
          {winner ? (
            <motion.div className={`victory-card ${winner === 'mafia' ? 'mafia-win' : 'villagers-win'}`} initial={{opacity:0,scale:0.9,rotateX:15}} animate={{opacity:1,scale:1,rotateX:0}} transition={{duration:0.7}}>
              <div className="eyebrow">GAME OVER</div>
              <h2>{winner === 'mafia' ? <>Mafia<br/><em>takes the city.</em></> : <>Villagers<br/><em>survived the night.</em></>}</h2>
              {winner === 'mafia' && (
                <div className="mafia-list">
                  <span>THE MAFIA</span>
                  <strong>{mafiaNames.join(' · ')}</strong>
                </div>
              )}
              <div className="hero-actions" style={{justifyContent:'center'}}>
                <button className="primary-btn" onClick={() => { setWinner(null); setScreen('lobby'); }}>Rejoin lobby <ArrowUpRight size={17}/></button>
                <button className="text-btn" onClick={reset}>Leave room <ChevronRight size={15}/></button>
              </div>
            </motion.div>
          ) : (
            <>
              <div className="game-topline"><span>ROOM {code}</span><span>ROUND 0{round}</span><span className="phase-tag">{phase === 'night' ? <><Moon size={13}/> NIGHT PHASE</> : <><Sun size={13}/> DAY · {timeLeft}s</>}</span></div>
              <div className={`phase-banner ${phase}`}><div className="eyebrow">THE CITY {phase === 'night' ? 'FALLS SILENT' : 'WAKES UP'}</div><h2>{phase === 'night' ? <>The night<br/><em>has eyes.</em></> : <>The truth<br/><em>comes out.</em></>}</h2><p>{phase === 'night' ? 'Choose carefully. Every action has a consequence.' : 'Discuss, vote, and uncover the Mafia before the timer runs out.'}</p></div>

              {phase === 'day' && nightSummary.length > 0 && (
                <div className="night-summary-card">
                  <div className="eyebrow">LAST NIGHT</div>
                  {nightSummary.map((line, idx) => <p key={idx}>{line}</p>)}
                </div>
              )}

              {phase === 'night' && voteSummary.length > 0 && (
                <div className="night-summary-card">
                  <div className="eyebrow">VOTING RESULT</div>
                  {voteSummary.map((line, idx) => <p key={idx}>{line}</p>)}
                </div>
              )}

              <div className="game-columns">
                <div className="roster-panel">
                  <div className="panel-title">THE PLAYERS <span>{players.filter(p=>p.alive!==false).length} ALIVE</span></div>
                  {players.map((p,i)=>{
                    const dead = p.alive === false;
                    const canSelect = !dead && (phase === 'day' ? p.id !== playerId : (['Mafia','Doctor','Cop'].includes(role?.name) && (role?.name === 'Doctor' || p.id !== playerId)));
                    const vCount = voteCounts[p.id] || 0;
                    const flashClass = copFlash?.targetId === p.id ? (copFlash.isMafia ? 'cop-flash-mafia' : 'cop-flash-innocent') : '';
                    return (
                      <button key={p.id} disabled={!canSelect} className={`roster-row ${selected===p.id?'selected':''} ${p.id===playerId?'self':''} ${dead?'dead':''} ${flashClass}`} onClick={() => canSelect && setSelected(p.id)}>
                        <span className="roster-number">0{i+1}</span>
                        <span className="roster-avatar">{p.name.slice(0,1)}</span>
                        <span className="roster-name">{p.name}{p.id===playerId&&<small>YOU</small>}{dead&&<small>OUT</small>}</span>
                        {phase === 'day' && !dead && <span className="vote-badge-3d">{vCount} {vCount === 1 ? 'VOTE' : 'VOTES'}</span>}
                        {phase === 'night' && (p.id===playerId?<span className="you-label">YOU</span>:<span className="select-dot"/>)}
                      </button>
                    );
                  })}
                </div>

                <div className="action-panel">
                  <div className="panel-title">{phase==='night'?'YOUR MOVE':'THE FLOOR IS YOURS'} <span>{phase==='day'?`${timeLeft}S LEFT`:'PRIVATE'}</span></div>
                  <div className="action-icon">{phase==='night'?<Moon size={23}/>:<Eye size={23}/>}</div>
                  {!isAlive ? (
                    <><h3>You have been eliminated.</h3><p>Watch the rest of the round unfold silently.</p></>
                  ) : phase === 'night' && !['Mafia', 'Doctor', 'Cop'].includes(role?.name) ? (
                    <><h3>The city sleeps.</h3><p>You are a Villager. Only Mafia, Doctor, and Cop can perform actions at night. Day will begin automatically once they finish.</p></>
                  ) : phase === 'night' && nightSubmitted ? (
                    <><h3>Action recorded.</h3>{copResult && <p className="cop-result-box">{copResult}</p>}<p>Waiting for the remaining special roles to complete their night actions...</p></>
                  ) : (
                    <>
                      <h3>{phase==='night'?'Make your move.':'Who do you suspect?'}</h3>
                      <p>{phase==='night'?'Select a player to perform your night action. Day begins automatically once all special roles act.':'Select the player you believe is working against the city.'}</p>
                      <div className="selected-target">{selected ? `SELECTED · ${players.find(p=>p.id===selected)?.name}` : 'NO PLAYER SELECTED'}</div>
                      <button className="primary-btn action-submit" onClick={phase==='night'?submitNightAction:castVote}>{phase==='night'?'Confirm action':'Cast your vote'} <ArrowUpRight size={16}/></button>
                    </>
                  )}

                  {phase === 'day' && (
                    <div className="chat-box">
                      <div className="panel-title">VOTING CHAT <span>LIVE</span></div>
                      <div className="chat-messages">
                        {chat.length === 0 ? <p className="muted-copy">No messages yet. Start the discussion.</p> : chat.map(m => (
                          <div key={m.id} className="chat-msg"><b>{m.sender}:</b> {m.text}</div>
                        ))}
                      </div>
                      {isAlive && (
                        <form className="chat-form" onSubmit={sendChat}>
                          <input className="line-input" value={chatInput} onChange={e => setChatInput(e.target.value)} placeholder="Say something..." maxLength={200}/>
                          <button type="submit" className="primary-btn chat-send"><Send size={14}/></button>
                        </form>
                      )}
                    </div>
                  )}
                </div>
              </div>
              <div className="game-footer"><span><span className="live-dot"/> LIVE SESSION</span><span>ROUND 0{round}</span><button onClick={reset}><RotateCcw size={13}/> EXIT GAME</button></div>
            </>
          )}
        </motion.section>}
      </AnimatePresence>
    </main>
    <footer className="site-footer"><span>MAFIA © 2025</span><span>TRUST IS A DANGEROUS GAME.</span><span>BUILT FOR THE NIGHT.</span></footer>
    <AnimatePresence>{toast && <motion.div className="toast" initial={{opacity:0,y:12}} animate={{opacity:1,y:0}} exit={{opacity:0,y:8}}>{toast}</motion.div>}</AnimatePresence>
  </div>;
}

createRoot(document.getElementById('root')).render(<React.StrictMode><App /></React.StrictMode>);
