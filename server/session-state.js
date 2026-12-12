function createSessionState({ sessions, wss }) {
  function publicState(session) {
    const votes = session.votes.filter(vote => vote.questionIndex === session.currentQuestion);
    return {
      id: session.id,
      title: session.title,
      questions: session.questions,
      askName: session.askName,
      currentQuestion: session.currentQuestion,
      active: session.active,
      questionLocked: !!session.questionLocked,
      questionTimed: isTimedQuestion(session),
      questionStarted: session.questionStarted !== false,
      advanceMode: session.advanceMode,
      delaySeconds: session.delaySeconds,
      questionDeadlineAt: session.questionDeadlineAt,
      votes: votes.map(vote => ({ name: vote.name, answer: vote.answer, at: vote.at })),
      participantCount: session.participants.size
    };
  }

  function isTimedQuestion(session) {
    const question = session.questions[session.currentQuestion];
    return Number(question?.delaySeconds) > 0 ||
      (question?.delaySeconds === undefined && session.advanceMode === 'timed');
  }

  function participantState(session) {
    const state = publicState(session);
    const question = session.questions[session.currentQuestion];
    const canAnswer = !isTimedQuestion(session) || session.questionStarted;
    const visibleQuestion = question && (canAnswer ? question : { text: question.text, type: question.type });

    return {
      ...state,
      questions: session.active && visibleQuestion ? [visibleQuestion] : [],
      currentQuestion: session.currentQuestion,
      questionNumber: session.currentQuestion + 1,
      questionCount: session.questions.length,
      votes: []
    };
  }

  function emitState(session) {
    // Chaque changement d'état passe par ici : sert de repère pour le nettoyage des sessions inactives.
    session.lastActivityAt = Date.now();
    const hostState = publicState(session);
    const voterState = participantState(session);

    for (const client of wss.clients) {
      if (client.readyState === 1 && client.sessionId === session.id) {
        const state = client.role === 'host' ? hostState : voterState;
        client.send(JSON.stringify({ type: 'state', state }));
      }
    }
  }

  function findSession(id, response) {
    const session = sessions.get(id);
    if (!session) {
      response.status(404).json({ error: 'Sondage introuvable ou terminé.' });
      return null;
    }
    return session;
  }

  return { publicState, isTimedQuestion, participantState, emitState, findSession };
}

module.exports = createSessionState;
