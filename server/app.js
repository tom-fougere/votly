const path = require('node:path');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const express = require('express');
const { WebSocketServer } = require('ws');
const createSessionState = require('./session-state');
const registerRoutes = require('./routes');

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });
const sessions = new Map();
const { publicState, isTimedQuestion, participantState, emitState, findSession } =
  createSessionState({ sessions, wss });
const dataPath = process.env.VOTLY_DATA_FILE
  ? path.resolve(process.env.VOTLY_DATA_FILE)
  : path.join(__dirname, '..', 'sessions.json');

function saveSessions() {
  const rows = [...sessions.values()].map(({ timer, ...session }) => ({
    ...session,
    participants: [...session.participants.entries()]
  }));
  fs.writeFileSync(dataPath, JSON.stringify(rows, null, 2));
}

app.use(express.json({ limit: '256kb' }));
app.use(express.static(path.join(__dirname, '..', 'public')));
// Page d'accueil avec le bouton « sondage de test complet » visible.
app.get('/test', (request, response) => {
  if (request.path !== '/test') return response.redirect(301, '/test');
  response.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});
app.get('/api/network-address', (_request, response) => {
  const addresses = Object.values(os.networkInterfaces()).flat().filter(address =>
    address && address.family === 'IPv4' && !address.internal && !address.address.startsWith('169.254.')
  );
  response.json({ address: addresses[0]?.address || null });
});

const { scheduleTimedQuestion } = registerRoutes({
  app,
  sessions,
  saveSessions,
  publicState,
  participantState,
  isTimedQuestion,
  emitState,
  findSession
});

try {
  for (const row of JSON.parse(fs.readFileSync(dataPath, 'utf8'))) {
    row.participants = new Map(row.participants || []);
    row.timer = null;
    row.questionDeadlineAt = row.questionDeadlineAt || null;
    if (row.questionStarted === undefined) {
      row.questionStarted = !isTimedQuestion(row) || !!row.questionDeadlineAt || !!row.questionLocked;
    }
    sessions.set(row.id, row);
    scheduleTimedQuestion(row, true);
  }
} catch {}

wss.on('connection', (socket, request) => {
  const url = new URL(request.url, 'http://localhost');
  const id = (url.searchParams.get('session') || '').toUpperCase();
  const session = sessions.get(id);
  if (!session) {
    socket.close(1008, 'Session introuvable');
    return;
  }

  socket.sessionId = id;
  socket.role = url.searchParams.get('role') || 'participant';
  if (socket.role === 'host' && url.searchParams.get('key') !== session.hostKey) {
    socket.close(1008, 'Accès animateur requis');
    return;
  }

  const state = socket.role === 'host' ? publicState(session) : participantState(session);
  socket.send(JSON.stringify({ type: 'state', state }));
});

const port = Number(process.env.PORT) || 3000;
server.listen(port, '0.0.0.0', () => console.log('Votly est disponible sur http://localhost:' + port));
