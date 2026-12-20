import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const ROLE_DEFS = {
  Mafia: { name: 'Mafia', desc: 'The city sleeps. You decide who doesn’t wake up.', icon: '♠', team: 'THE UNDERGROUND' },
  Doctor: { name: 'Doctor', desc: 'One life can be saved tonight. Choose wisely.', icon: '＋', team: 'THE CITY' },
  Cop: { name: 'Cop', desc: 'Every lie leaves a footprint. Find the truth.', icon: '⌕', team: 'THE CITY' },
  Villager: { name: 'Villager', desc: 'Listen closely. The truth is somewhere in the room.', icon: '◌', team: 'THE CITY' },
};

function assignRoles(players, config) {
  const count = players.length;
  const mafiaCount = Math.min(config.mafiaCount ?? (count > 10 ? 2 : 1), count);
  const doctorCount = Math.min(config.doctorCount ?? (count > 10 ? 2 : 1), Math.max(0, count - mafiaCount));
  const copCount = Math.min(config.copCount ?? 1, Math.max(0, count - mafiaCount - doctorCount));

  const pool = [];
  for (let i = 0; i < mafiaCount; i++) pool.push(ROLE_DEFS.Mafia);
  for (let i = 0; i < doctorCount; i++) pool.push(ROLE_DEFS.Doctor);
  for (let i = 0; i < copCount; i++) pool.push(ROLE_DEFS.Cop);
  while (pool.length < count) pool.push(ROLE_DEFS.Villager);

  const shuffled = pool.slice(0, count).sort(() => Math.random() - 0.5);
  const roles = {};
  players.forEach((p, idx) => {
    roles[p.id] = shuffled[idx];
  });
  return roles;
}

function checkWinner(room) {
  const living = room.players.filter((p) => p.alive !== false);
  const livingMafia = living.filter((p) => room.roles[p.id]?.name === 'Mafia').length;
  const livingInnocents = living.length - livingMafia;
  if (livingMafia === 0) return 'villagers';
  if (livingMafia >= livingInnocents) return 'mafia';
  return null;
}

function mafiaRoomsPlugin() {
  const rooms = new Map();

  const readBody = (req) =>
    new Promise((resolve) => {
      let data = '';
      req.on('data', (chunk) => (data += chunk));
      req.on('end', () => {
        try {
          resolve(data ? JSON.parse(data) : {});
        } catch {
          resolve({});
        }
      });
    });

  const sendJson = (res, status, payload) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(payload));
  };

  return {
    name: 'mafia-rooms-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/api/rooms')) return next();

        const url = req.url.split('?')[0];

        if (req.method === 'POST' && url === '/api/rooms') {
          const body = await readBody(req);
          const code = String(Math.floor(1000 + Math.random() * 9000));
          const host = {
            id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
            name: (body.name || 'Host').trim() || 'Host',
            online: true,
            alive: true,
          };
          const config = {
            maxPlayers: Math.max(3, Number(body.maxPlayers) || 8),
            mafiaCount: Math.max(1, Number(body.mafiaCount) || 1),
            doctorCount: Math.max(0, Number(body.doctorCount) ?? 1),
            copCount: Math.max(0, Number(body.copCount) ?? 1),
          };
          rooms.set(code, {
            code,
            hostId: host.id,
            config,
            players: [host],
            started: false,
            phase: 'night',
            round: 1,
            roles: {},
            nightActions: {},
            nightSummary: [],
            voteSummary: [],
            votes: {},
            votingEndsAt: null,
            chat: [],
            winner: null,
          });
          return sendJson(res, 200, { code, hostId: host.id, players: [host], playerId: host.id, config });
        }

        const match = url.match(/^\/api\/rooms\/([A-Z0-9-]+)(\/join|\/start|\/action|\/vote|\/chat|\/resolve-vote)?$/i);
        if (!match) return sendJson(res, 404, { error: 'Not found' });

        const code = match[1].toUpperCase();
        const action = match[2] || '';
        const room = rooms.get(code);

        if (!room) return sendJson(res, 404, { error: 'Room not found' });

        if (req.method === 'GET' && !action) {
          const mafiaNames = room.players
            .filter((p) => room.roles[p.id]?.name === 'Mafia')
            .map((p) => p.name);
          return sendJson(res, 200, {
            code: room.code,
            hostId: room.hostId,
            config: room.config,
            players: room.players,
            started: room.started,
            phase: room.phase,
            round: room.round,
            roles: room.roles,
            nightSummary: room.nightSummary,
            voteSummary: room.voteSummary,
            votes: room.votes,
            votingEndsAt: room.votingEndsAt,
            chat: room.chat,
            winner: room.winner,
            mafiaNames,
          });
        }

        if (req.method === 'POST' && action === '/join') {
          const body = await readBody(req);
          if (room.players.length >= room.config.maxPlayers) {
            return sendJson(res, 400, { error: 'Room is full' });
          }
          const player = {
            id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
            name: (body.name || `Player ${room.players.length + 1}`).trim(),
            online: true,
            alive: true,
          };
          room.players.push(player);
          return sendJson(res, 200, { code, hostId: room.hostId, players: room.players, playerId: player.id, config: room.config });
        }

        if (req.method === 'POST' && action === '/start') {
          const body = await readBody(req);
          if (body.playerId !== room.hostId) {
            return sendJson(res, 403, { error: 'Only the host can start the game' });
          }
          room.started = true;
          room.phase = 'night';
          room.round = 1;
          room.nightActions = {};
          room.nightSummary = [];
          room.voteSummary = [];
          room.votes = {};
          room.chat = [];
          room.winner = null;
          room.players.forEach((p) => (p.alive = true));
          room.roles = assignRoles(room.players, room.config);
          return sendJson(res, 200, {
            code: room.code,
            players: room.players,
            started: room.started,
            phase: room.phase,
            round: room.round,
            roles: room.roles,
          });
        }

        if (req.method === 'POST' && action === '/action') {
          const body = await readBody(req);
          const { playerId, targetId } = body;
          const playerRole = room.roles[playerId]?.name;
          if (!['Mafia', 'Doctor', 'Cop'].includes(playerRole)) {
            return sendJson(res, 403, { error: 'Only special roles can perform night actions' });
          }
          if (room.phase !== 'night') {
            return sendJson(res, 400, { error: 'Actions can only be performed at night' });
          }
          room.nightActions[playerId] = { role: playerRole, targetId };

          let copResult = null;
          let copTargetId = null;
          let copIsMafia = false;
          if (playerRole === 'Cop') {
            const targetPlayer = room.players.find((p) => p.id === targetId);
            copIsMafia = room.roles[targetId]?.name === 'Mafia';
            copTargetId = targetId;
            copResult = `${targetPlayer?.name || 'Player'} is ${copIsMafia ? 'MAFIA' : 'NOT Mafia'}.`;
          }

          const eligibleIds = room.players
            .filter((p) => p.alive !== false && ['Mafia', 'Doctor', 'Cop'].includes(room.roles[p.id]?.name))
            .map((p) => p.id);

          const allDone = eligibleIds.every((id) => Boolean(room.nightActions[id]));
          if (allDone) {
            const mafiaTargets = Object.values(room.nightActions)
              .filter((a) => a.role === 'Mafia')
              .map((a) => a.targetId);
            const doctorSaves = Object.values(room.nightActions)
              .filter((a) => a.role === 'Doctor')
              .map((a) => a.targetId);

            const summary = [];
            const killedId = mafiaTargets[0];
            if (killedId) {
              const target = room.players.find((p) => p.id === killedId);
              if (doctorSaves.includes(killedId)) {
                summary.push(`${target?.name || 'Someone'} was saved by the Doctor.`);
              } else {
                if (target) target.alive = false;
                summary.push(`${target?.name || 'Someone'} was killed.`);
              }
            } else {
              summary.push('The night passed quietly.');
            }

            room.nightSummary = summary;
            room.nightActions = {};
            room.votes = {};
            room.chat = [];
            room.winner = checkWinner(room);
            if (!room.winner) {
              room.phase = 'day';
              room.votingEndsAt = Date.now() + 150000;
            }
          }

          return sendJson(res, 200, {
            phase: room.phase,
            round: room.round,
            allDone,
            copResult,
            copTargetId,
            copIsMafia,
            winner: room.winner,
          });
        }

        if (req.method === 'POST' && action === '/vote') {
          const body = await readBody(req);
          const { playerId, targetId } = body;
          const voter = room.players.find((p) => p.id === playerId);
          if (!voter || voter.alive === false) {
            return sendJson(res, 403, { error: 'Eliminated players cannot vote' });
          }
          if (room.phase !== 'day') {
            return sendJson(res, 400, { error: 'Voting is only open during the day' });
          }
          room.votes[playerId] = targetId;
          return sendJson(res, 200, { votes: room.votes });
        }

        if (req.method === 'POST' && action === '/chat') {
          const body = await readBody(req);
          if (room.phase !== 'day') {
            return sendJson(res, 400, { error: 'Chat is only open during voting' });
          }
          const sender = room.players.find((p) => p.id === body.playerId);
          if (!sender || sender.alive === false) {
            return sendJson(res, 403, { error: 'Eliminated players cannot chat' });
          }
          const text = (body.text || '').trim();
          if (text) {
            room.chat.push({
              id: Date.now().toString(36) + Math.random().toString(36).slice(2, 4),
              sender: sender.name,
              text: text.slice(0, 200),
            });
          }
          return sendJson(res, 200, { chat: room.chat });
        }

        if (req.method === 'POST' && action === '/resolve-vote') {
          if (room.phase !== 'day') {
            return sendJson(res, 200, { phase: room.phase, winner: room.winner });
          }
          const counts = {};
          Object.values(room.votes).forEach((tid) => {
            counts[tid] = (counts[tid] || 0) + 1;
          });
          let topId = null;
          let topCount = 0;
          Object.entries(counts).forEach(([tid, c]) => {
            if (c > topCount) {
              topCount = c;
              topId = tid;
            }
          });
          if (topId) {
            const ejected = room.players.find((p) => p.id === topId);
            if (ejected) ejected.alive = false;
            room.voteSummary = [`${ejected?.name || 'Someone'} was voted out.`];
          } else {
            room.voteSummary = ['No one was voted out.'];
          }
          room.winner = checkWinner(room);
          if (!room.winner) {
            room.phase = 'night';
            room.round += 1;
            room.votes = {};
            room.chat = [];
            room.votingEndsAt = null;
          }
          return sendJson(res, 200, { phase: room.phase, round: room.round, winner: room.winner });
        }

        return sendJson(res, 405, { error: 'Method not allowed' });
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), mafiaRoomsPlugin()],
});
