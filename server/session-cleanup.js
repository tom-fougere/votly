const HOUR = 60 * 60 * 1000;
const DEFAULT_TTL_HOURS = 48;

// Délai d'inactivité après lequel une session est supprimée de sessions.json.
// VOTLY_SESSION_TTL_HOURS=0 désactive le nettoyage.
function readTtlMs(value = process.env.VOTLY_SESSION_TTL_HOURS) {
  if (value === undefined || value === '') return DEFAULT_TTL_HOURS * HOUR;
  const hours = Number(value);
  if (!Number.isFinite(hours) || hours < 0) {
    console.warn(`VOTLY_SESSION_TTL_HOURS invalide (${value}), utilisation de ${DEFAULT_TTL_HOURS} h.`);
    return DEFAULT_TTL_HOURS * HOUR;
  }
  return hours * HOUR;
}

function lastActivity(session) {
  const lastVote = session.votes?.length ? session.votes[session.votes.length - 1].at : 0;
  return Math.max(Number(session.lastActivityAt) || 0, Number(session.startedAt) || 0, Number(lastVote) || 0);
}

function createSessionCleanup({ sessions, wss, saveSessions, ttlMs = readTtlMs(), now = Date.now }) {
  function purgeExpiredSessions() {
    if (!ttlMs) return [];
    const limit = now() - ttlMs;
    const removed = [];

    for (const session of sessions.values()) {
      if (lastActivity(session) >= limit) continue;
      if (session.timer) clearTimeout(session.timer);
      sessions.delete(session.id);
      removed.push(session.id);
    }

    if (!removed.length) return removed;
    const ids = new Set(removed);
    for (const client of wss?.clients || []) {
      if (ids.has(client.sessionId)) client.close(1000, 'Session expirée');
    }
    saveSessions();
    console.log(`Nettoyage : ${removed.length} session(s) inactive(s) supprimée(s).`);
    return removed;
  }

  function startCleanup() {
    if (!ttlMs) return null;
    purgeExpiredSessions();
    // Vérifie au plus toutes les heures, plus souvent si le délai est court.
    const interval = setInterval(purgeExpiredSessions, Math.max(60 * 1000, Math.min(HOUR, ttlMs)));
    interval.unref();
    return interval;
  }

  return { purgeExpiredSessions, startCleanup };
}

module.exports = { createSessionCleanup, readTtlMs, lastActivity };
