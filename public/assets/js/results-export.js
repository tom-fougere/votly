// Export CSV des résultats : une ligne par réponse, lisible pour tous les types de question.
(function () {
  const typeLabels = {
    unique: 'Choix unique',
    multiple: 'Choix multiple',
    slider: 'Curseur',
    ranking: 'Classement',
    scale: 'Échelle',
    likert: 'Échelle',
    stars: 'Étoiles',
    graph2d: 'Graphique 2D'
  };

  function typeLabel(question) {
    if (question.type === 'scale' && question.scaleStyle === 'stars') return typeLabels.stars;
    return typeLabels[question.type] || question.type || '';
  }

  function frNumber(value) {
    return Number(value).toLocaleString('fr-FR', { useGrouping: false, maximumFractionDigits: 2 });
  }

  // Renvoie [réponse lisible, valeur numérique éventuelle].
  function formatAnswer(question, answer) {
    if (answer === null || answer === undefined) return ['', ''];
    switch (question.type) {
      case 'multiple':
        return [Array.isArray(answer) ? answer.join(', ') : String(answer), ''];
      case 'ranking':
        return [Array.isArray(answer) ? answer.map((item, index) => `${index + 1}. ${item}`).join(' | ') : String(answer), ''];
      case 'slider':
        return [frNumber(answer), Number(answer)];
      case 'scale':
      case 'likert':
      case 'stars': {
        const value = Number(answer);
        // Mêmes libellés que les vues votant et présentateur (theme.js).
        const style = VotlyTheme.scaleStyle(question);
        const max = VotlyTheme.scaleMax(question);
        if (style === 'stars') return [`${value} étoile${value > 1 ? 's' : ''} sur ${max}`, value];
        const label = VotlyTheme.labelsFor(style, max)[value - 1];
        return [label ? `${value}/${max} – ${label}` : `${value}/${max}`, value];
      }
      case 'graph2d': {
        const x = Number(answer && answer.x);
        const y = Number(answer && answer.y);
        return [`${question.xLabel || 'Axe horizontal'} : ${frNumber(x)} ; ${question.yLabel || 'Axe vertical'} : ${frNumber(y)}`, ''];
      }
      default:
        return [Array.isArray(answer) ? answer.join(', ') : String(answer), ''];
    }
  }

  function formatDate(timestamp) {
    return timestamp ? new Date(timestamp).toLocaleString('fr-FR') : '';
  }

  function sessionRows(result, sessionNumber, fallbackQuestions) {
    const questions = result.questions || fallbackQuestions || [];
    const votes = result.votes || [];
    const startedAt = formatDate(result.createdAt || result.startedAt);
    return questions.flatMap((question, index) => {
      const answers = votes.filter(vote => vote.questionIndex === index);
      const base = [sessionNumber, startedAt, index + 1, question.text, typeLabel(question)];
      if (!answers.length) return [[...base, 'Aucune réponse', '', '', '']];
      return answers.map(vote => [
        ...base,
        ...formatAnswer(question, vote.answer),
        result.askName ? (vote.name || '') : 'Anonyme',
        formatDate(vote.at)
      ]);
    });
  }

  const columns = ['Session', 'Session lancée le', 'N° question', 'Question', 'Type', 'Réponse', 'Valeur', 'Participant', 'Réponse envoyée le'];

  function cell(value) {
    const text = typeof value === 'number' ? frNumber(value) : String(value ?? '');
    return `"${text.replace(/"/g, '""')}"`;
  }

  function download(rows, filename) {
    const csv = [columns, ...rows].map(row => row.map(cell).join(';')).join('\r\n');
    const blob = new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  function fileName(title, suffix) {
    return `${(title || 'sondage').replace(/[^a-z0-9_-]+/gi, '-')}-${suffix}.csv`;
  }

  window.VotlyResultsExport = { formatAnswer, sessionRows, download, fileName, columns };
})();
