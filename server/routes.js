const crypto = require('node:crypto');

function registerRoutes({ app, sessions, saveSessions, publicState, participantState, isTimedQuestion, emitState, findSession }) {
  function requireHost(session, request, response) {
    if (request.get('authorization') === `Bearer ${session.hostKey}`) return true;
    response.status(403).json({ error: 'Accès animateur requis.' });
    return false;
  }

  function scheduleTimedQuestion(session, preserveDeadline = false) {
    if (session.timer) clearTimeout(session.timer);
    session.timer = null;

    if (!session.active || !isTimedQuestion(session) || !session.questionStarted || session.questionLocked) {
      session.questionDeadlineAt = null;
      return;
    }

    if (!preserveDeadline || !session.questionDeadlineAt) {
      const delay = Number(session.questions[session.currentQuestion].delaySeconds) || session.delaySeconds;
      session.questionDeadlineAt = Date.now() + delay * 1000;
    }

    const wait = Math.max(0, session.questionDeadlineAt - Date.now());
    session.timer = setTimeout(() => lockQuestion(session), wait);
  }

  function lockQuestion(session) {
    if (!session.active || !isTimedQuestion(session) || session.questionLocked) return;
    session.questionLocked = true;
    session.questionDeadlineAt = null;
    session.timer = null;
    saveSessions();
    emitState(session);
  }

  function startQuestion(session) {
    if (!session.active || !isTimedQuestion(session) || session.questionStarted) return false;
    session.questionStarted = true;
    session.questionLocked = false;
    scheduleTimedQuestion(session);
    saveSessions();
    emitState(session);
    return true;
  }

  function advance(session) {
    if (!session.active) return;
    if (session.timer) clearTimeout(session.timer);
    session.timer = null;

    if (session.currentQuestion < session.questions.length - 1) {
      session.currentQuestion++;
      session.questionLocked = false;
      session.questionStarted = !isTimedQuestion(session);
      scheduleTimedQuestion(session);
    } else {
      session.active = false;
      session.questionDeadlineAt = null;
    }

    saveSessions();
    emitState(session);
  }

  app.post('/api/sessions', (request, response) => {
    const { title, questions, askName, advanceMode, delaySeconds } = request.body || {};
    if (typeof title !== 'string' || !title.trim() || !Array.isArray(questions) || !questions.length) {
      return response.status(400).json({ error: 'Ajoutez un nom et au moins une question.' });
    }

    const valid = questions.every(question =>
      question && typeof question.text === 'string' && question.text.trim() &&
      ['unique', 'multiple', 'slider', 'ranking', 'scale', 'likert', 'stars', 'graph2d'].includes(question.type) &&
      (['unique', 'multiple', 'ranking'].includes(question.type)
        ? Array.isArray(question.choices) && question.choices.length >= 2
        : ['slider'].includes(question.type) ? Number.isFinite(Number(question.min ?? 0)) &&
          Number.isFinite(Number(question.max ?? 100)) &&
          Number(question.min ?? 0) < Number(question.max ?? 100) : true)
    );
    if (!valid) return response.status(400).json({ error: 'Vérifiez les questions et leurs choix.' });

    const id = crypto.randomBytes(5).toString('hex').toUpperCase();
    const hostKey = crypto.randomBytes(24).toString('base64url');
    const session = {
      id,
      hostKey,
      surveyId: typeof request.body.surveyId === 'string' ? request.body.surveyId : null,
      startedAt: Date.now(),
      title: title.trim(),
      questions: questions.map(question => ({
        text: question.text.trim(),
        type: question.type,
        choices: question.choices || [],
        ...(question.type === 'slider'
          ? { min: Number(question.min ?? 0), max: Number(question.max ?? 100) }
          : {}),
        ...(question.type === 'graph2d' ? {
          xLabel: String(question.xLabel || 'Axe horizontal').slice(0, 60),
          yLabel: String(question.yLabel || 'Axe vertical').slice(0, 60),
          xLow: String(question.xLow || 'Peu').slice(0, 60),
          xHigh: String(question.xHigh || 'Beaucoup').slice(0, 60),
          yLow: String(question.yLow || 'Peu').slice(0, 60),
          yHigh: String(question.yHigh || 'Beaucoup').slice(0, 60)
        } : {}),
        ...(question.type === 'scale' || question.type === 'likert' || question.type === 'stars' ? { scaleMax: question.type === 'scale' && question.scaleStyle !== 'stars' ? (question.scaleStyle === 'likert5' ? 5 : 6) : 5, scaleStyle: question.scaleStyle === 'stars' || question.type === 'stars' ? 'stars' : question.scaleStyle === 'likert5' ? 'likert5' : 'likert' } : {}),
        ...(Number(question.delaySeconds) > 0
          ? { delaySeconds: Math.max(5, Math.min(600, Number(question.delaySeconds))) }
          : {})
      })),
      askName: !!askName,
      advanceMode: advanceMode === 'timed' ? 'timed' : 'manual',
      delaySeconds: Math.max(5, Math.min(600, Number(delaySeconds) || 30)),
      currentQuestion: 0,
      active: true,
      questionLocked: false,
      votes: [],
      participants: new Map(),
      questionDeadlineAt: null,
      timer: null
    };

    sessions.set(id, session);
    session.questionStarted = !isTimedQuestion(session);
    scheduleTimedQuestion(session);
    saveSessions();
    response.status(201).json({ ...publicState(session), hostKey });
  });

  app.get('/api/sessions/:id', (request, response) => {
    const session = findSession(request.params.id.toUpperCase(), response);
    if (!session || !requireHost(session, request, response)) return;
    response.json(publicState(session));
  });

  app.get('/api/sessions/:id/status', (request, response) => {
    const session = findSession(request.params.id.toUpperCase(), response);
    if (!session) return;
    const deviceId = String(request.query.device || '');
    response.json({
      state: participantState(session),
      hasVoted: session.votes.some(vote =>
        vote.deviceId === deviceId && vote.questionIndex === session.currentQuestion),
      name: session.participants.get(deviceId) || ''
    });
  });

  app.get('/api/sessions/:id/results', (request, response) => {
    const session = findSession(request.params.id.toUpperCase(), response);
    if (!session || !requireHost(session, request, response)) return;
    response.json({
      id: session.id,
      surveyId: session.surveyId,
      createdAt: session.startedAt,
      title: session.title,
      askName: session.askName,
      participantCount: session.participants.size,
      questions: session.questions,
      votes: session.votes.map(({ questionIndex, answer, name, at }) =>
        ({ questionIndex, answer, name, at }))
    });
  });

  app.post('/api/sessions/:id/votes', (request, response) => {
    const session = findSession(request.params.id.toUpperCase(), response);
    if (!session) return;
    const { deviceId, name, answer, questionIndex } = request.body || {};
    const question = session.questions[session.currentQuestion];

    if (!session.active) return response.status(409).json({ error: 'Le sondage est terminé.' });
    if (isTimedQuestion(session) && !session.questionStarted) {
      return response.status(409).json({ error: 'L’animateur n’a pas encore démarré le temps de réponse.' });
    }
    if (session.questionLocked) {
      return response.status(409).json({ error: 'Le temps pour répondre à cette question est écoulé.' });
    }
    if (questionIndex !== session.currentQuestion) {
      return response.status(409).json({ error: 'La question a changé. Affichez la nouvelle question avant de répondre.' });
    }
    if (typeof deviceId !== 'string' || deviceId.length > 100) {
      return response.status(400).json({ error: 'Identifiant appareil invalide.' });
    }
    if (session.askName && (!name || !String(name).trim())) {
      return response.status(400).json({ error: 'Votre nom est requis.' });
    }
    if (session.votes.some(vote =>
      vote.deviceId === deviceId && vote.questionIndex === session.currentQuestion)) {
      return response.status(409).json({ error: 'Votre réponse a déjà été enregistrée.' });
    }

    const invalidAnswer =
      (question.type === 'unique' && !question.choices.includes(answer)) ||
      (question.type === 'multiple' &&
        (!Array.isArray(answer) || !answer.length || answer.some(choice => !question.choices.includes(choice)))) ||
      (question.type === 'slider' &&
        (!Number.isFinite(Number(answer)) || Number(answer) < Number(question.min ?? 0) ||
          Number(answer) > Number(question.max ?? 100)));
    const malformed =
      (question.type === 'ranking' && (!Array.isArray(answer) || answer.length !== question.choices.length || new Set(answer).size !== question.choices.length || answer.some(item => !question.choices.includes(item)))) ||
      (['scale', 'likert', 'stars'].includes(question.type) && (!Number.isInteger(Number(answer)) || Number(answer) < 1 || Number(answer) > (question.type === 'scale' ? Number(question.scaleMax) || (question.scaleStyle === 'stars' || question.scaleStyle === 'likert5' ? 5 : 6) : 5))) ||
      (question.type === 'graph2d' && (!answer || !Number.isFinite(Number(answer.x)) || !Number.isFinite(Number(answer.y)) || Number(answer.x) < 0 || Number(answer.x) > 100 || Number(answer.y) < 0 || Number(answer.y) > 100));
    if (invalidAnswer || malformed) return response.status(400).json({ error: 'Réponse invalide.' });

    if (!session.participants.has(deviceId)) {
      session.participants.set(deviceId, session.askName ? String(name).trim() : '');
    }
    session.votes.push({
      deviceId,
      name: session.askName ? String(name).trim() : null,
      questionIndex: session.currentQuestion,
      answer,
      at: Date.now()
    });
    saveSessions();
    emitState(session);
    response.status(201).json({ ok: true });
  });

  app.post('/api/sessions/:id/start', (request, response) => {
    const session = findSession(request.params.id.toUpperCase(), response);
    if (!session || !requireHost(session, request, response)) return;
    if (!startQuestion(session)) {
      return response.status(409).json({ error: 'Cette question ne nécessite pas de démarrage du chronomètre.' });
    }
    response.json(publicState(session));
  });

  app.post('/api/sessions/:id/next', (request, response) => {
    const session = findSession(request.params.id.toUpperCase(), response);
    if (!session || !requireHost(session, request, response)) return;
    if (isTimedQuestion(session) && !session.questionLocked) {
      return response.status(409).json({ error: 'Attendez la fin du compte à rebours.' });
    }
    advance(session);
    response.json(publicState(session));
  });

  app.post('/api/sessions/:id/end', (request, response) => {
    const session = findSession(request.params.id.toUpperCase(), response);
    if (!session || !requireHost(session, request, response)) return;
    if (isTimedQuestion(session) && !session.questionLocked) {
      return response.status(409).json({ error: 'Attendez la fin du compte à rebours.' });
    }
    session.active = false;
    session.questionDeadlineAt = null;
    if (session.timer) clearTimeout(session.timer);
    session.timer = null;
    saveSessions();
    emitState(session);
    response.json({ ok: true });
  });

  return { scheduleTimedQuestion };
}

module.exports = registerRoutes;
