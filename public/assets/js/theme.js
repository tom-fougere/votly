// Palette et libellés partagés entre la vue votant, la vue présentateur et l'éditeur,
// pour qu'un même choix ou un même niveau d'échelle ait la même couleur et le même texte partout.
window.VotlyTheme = (() => {
  const choiceColors = ['#e97872', '#76a9d7', '#87b985', '#ad96cf', '#69b5ae', '#e6a17f', '#8799cd', '#ce829e'];
  const starColors = ['#e97872', '#e6a17f', '#ad96cf', '#69b5ae', '#87b985'];
  const scaleLabels = {
    likert5: ['Pas satisfait', 'Plutôt pas satisfait', 'Ni satisfait ni insatisfait', 'Plutôt satisfait', 'Très satisfait'],
    likert6: ['Pas du tout satisfait', 'Peu satisfait', 'Plutôt insatisfait', 'Plutôt satisfait', 'Satisfait', 'Totalement satisfait'],
    five: ['Pas satisfait', 'Peu satisfait', 'Moyennement satisfait', 'Satisfait', 'Totalement satisfait'],
    four: ['Pas satisfait', 'Plutôt pas satisfait', 'Plutôt satisfait', 'Totalement satisfait'],
    stars: ['1 étoile', '2 étoiles', '3 étoiles', '4 étoiles', '5 étoiles']
  };
  const scalePalettes = {
    5: ['#e97872', '#e6a17f', '#76a9d7', '#69b5ae', '#87b985'],
    6: ['#e97872', '#e6a17f', '#ce829e', '#ad96cf', '#69b5ae', '#87b985']
  };
  const gradient = [[233, 120, 114], [118, 169, 215], [135, 185, 133]];

  function scaleStyle(question) {
    if (question.type === 'stars') return 'stars';
    if (question.type === 'likert') return 'likert';
    return question.scaleStyle || 'likert';
  }
  function scaleMax(question) {
    const style = scaleStyle(question);
    return Number(question.scaleMax) || (style === 'likert5' || style === 'stars' ? 5 : 6);
  }
  function labelsFor(style, maximum) {
    if (style === 'stars') return scaleLabels.stars;
    if (style === 'likert5') return scaleLabels.likert5;
    if (maximum === 6) return scaleLabels.likert6;
    if (maximum === 5) return scaleLabels.five;
    return scaleLabels.four;
  }
  function paletteFor(maximum) {
    return scalePalettes[maximum] || scalePalettes[6];
  }
  // Couleur continue rouge → bleu → vert, utilisée par le curseur et l'histogramme.
  function gradientColor(value, min = 0, max = 100) {
    const position = max > min ? Math.max(0, Math.min(100, (Number(value) - min) / (max - min) * 100)) : 0;
    const part = position <= 50 ? 0 : 1;
    const fraction = (position - part * 50) / 50;
    return 'rgb(' + gradient[part].map((channel, index) => Math.round(channel + (gradient[part + 1][index] - channel) * fraction)).join(',') + ')';
  }
  return {
    choiceColors,
    starColors,
    choiceColor: index => choiceColors[index % choiceColors.length],
    scaleStyle,
    scaleMax,
    labelsFor,
    paletteFor,
    gradientColor
  };
})();
