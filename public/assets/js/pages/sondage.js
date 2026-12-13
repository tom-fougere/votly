const draftKey='votlyDraft';
const toastEl=document.getElementById('toast');
const editorChoiceColors=['#D97873','#6E9FCE','#78A879','#A58BC8','#59AFA6','#D79270','#7E91C4','#C67591'];
let toastTimer;
let sessionId='';
const surveyId=new URLSearchParams(location.search).get('survey');
const poll=(surveyId&&VotlySurveys.get(surveyId))||readDraft()||{id:surveyId||VotlySurveys.makeId(),title:'',questions:[],askName:false,advanceMode:'manual',delaySeconds:30,results:[]};
poll.id=poll.id||surveyId||VotlySurveys.makeId();poll.results=Array.isArray(poll.results)?poll.results:[];
poll.questions=Array.isArray(poll.questions)?poll.questions:[];
poll.questions.forEach(question=>{if(question.type==='number')question.type='slider';if(question.type==='stars'||question.type==='likert'){question.scaleStyle=question.type;question.type='scale'}if(question.type==='scale')question.scaleStyle=['stars','likert5'].includes(question.scaleStyle)?question.scaleStyle:'likert'});
poll.askName=!!poll.askName;
poll.fakeVotesEnabled=!!poll.fakeVotesEnabled;
poll.advanceMode=poll.advanceMode==='timed'?'timed':'manual';
poll.delaySeconds=Number(poll.delaySeconds)||30;
if(poll.advanceMode==='timed')poll.questions.forEach(question=>{if(question.delaySeconds===undefined)question.delaySeconds=poll.delaySeconds});

function readDraft(){try{return JSON.parse(VotlyStorage.get(draftKey,['pulsioDraft','pulseDraft'])||'null')}catch{return null}}
function saveDraft(){VotlyStorage.set(draftKey,JSON.stringify(poll));if(poll.title&&poll.questions.length)VotlySurveys.save(poll)}
// Les sessions terminées gardent une copie des questions, et les votes de choix
// contiennent le texte de la réponse. Quand l'animateur corrige un texte, on reporte
// la correction dans ces copies, uniquement là où l'ancien texte correspond exactement.
const textKeys=['xLabel','yLabel','xLow','xHigh','yLow','yHigh'];
let savedTexts=snapshotTexts();
function snapshotTexts(){return{title:poll.title,questions:JSON.parse(JSON.stringify(poll.questions))}}
function renameAnswer(answer,from,to){if(Array.isArray(answer))return answer.map(item=>item===from?to:item);return answer===from?to:answer}
function syncSavedResults(){
  const before=savedTexts;savedTexts=snapshotTexts();
  if(!poll.results.length)return;let changed=false;
  for(const result of poll.results){
    if(before.title!==poll.title&&result.title===before.title){result.title=poll.title;changed=true}
    poll.questions.forEach((question,index)=>{
      const previous=before.questions[index],saved=result.questions?.[index];
      if(!previous||!saved||previous.type!==question.type||saved.type!==question.type)return;
      if(previous.text!==question.text&&saved.text===previous.text){saved.text=question.text;changed=true}
      textKeys.forEach(key=>{if(previous[key]!==question[key]&&saved[key]===previous[key]){saved[key]=question[key];changed=true}});
      if(!Array.isArray(question.choices)||!Array.isArray(previous.choices)||!Array.isArray(saved.choices)||previous.choices.length!==question.choices.length)return;
      question.choices.forEach((choice,choiceIndex)=>{
        const from=previous.choices[choiceIndex];
        if(from===choice||saved.choices[choiceIndex]!==from||!choice.trim()||saved.choices.includes(choice))return;
        saved.choices[choiceIndex]=choice;
        (result.votes||[]).forEach(vote=>{if(vote.questionIndex===index)vote.answer=renameAnswer(vote.answer,from,choice)});
        changed=true;
      });
    });
  }
  if(changed)saveDraft();
}
function toast(text){toastEl.textContent=text;toastEl.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>toastEl.classList.remove('show'),2800)}
function esc(text){return String(text).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function csvCell(value){return `"${String(value??'').replace(/"/g,'""')}"`}
function resultRows(result,sessionNumber){const questions=result.questions||poll.questions;const votes=result.votes||[];return questions.flatMap((question,index)=>{const answers=votes.filter(vote=>vote.questionIndex===index);return answers.length?answers.map(vote=>[sessionNumber,new Date(result.createdAt||Date.now()).toLocaleString('fr-FR'),question.text,Array.isArray(vote.answer)?vote.answer.join(', '):vote.answer,result.askName?(vote.name||''):'Anonyme',new Date(vote.at).toLocaleString('fr-FR')]):[[sessionNumber,new Date(result.createdAt||Date.now()).toLocaleString('fr-FR'),question.text,'Aucune réponse','','']]})}
function downloadCsv(rows,filename){const csv=[['Session','Lancée le','Question','Réponse','Participant','Envoyée le'],...rows].map(row=>row.map(csvCell).join(';')).join('\r\n');const blob=new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'});const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download=filename;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000)}
function sessionParticipantCount(result){if(Number.isFinite(Number(result.participantCount)))return Number(result.participantCount);const votes=result.votes||[];const questions=result.questions||poll.questions||[];return Math.max(0,...questions.map((_,index)=>votes.filter(vote=>vote.questionIndex===index).length))}
function sessionAverageResponses(result){const questionCount=(result.questions||poll.questions||[]).length;return questionCount?(result.votes||[]).length/questionCount:0}
function renderSavedSessions(){const section=document.getElementById('surveySessions');const list=document.getElementById('surveySessionsList');const sessions=(poll.results||[]).slice().sort((a,b)=>Number(a.createdAt||0)-Number(b.createdAt||0));document.getElementById('questionsEditor').open=!sessions.length;document.getElementById('savedResultsHint').hidden=!sessions.length;if(!sessions.length){section.hidden=true;return}section.hidden=false;document.getElementById('exportAllSessions').onclick=()=>{const rows=sessions.flatMap((result,index)=>resultRows(result,index+1));downloadCsv(rows,`${(poll.title||'sondage').replace(/[^a-z0-9_-]+/gi,'-')}-toutes-sessions.csv`)};document.getElementById('deleteAllSessions').onclick=()=>{if(!confirm(`Supprimer les ${sessions.length} sessions terminées et tous leurs résultats ?`))return;poll.results=[];saveDraft();renderSavedSessions()};list.innerHTML='';sessions.forEach((result,index)=>{const row=document.createElement('div');row.className='saved-session';const info=document.createElement('div');info.className='saved-session-info';const date=new Date(result.createdAt||Date.now());const dateText=date.toLocaleDateString('fr-FR');const title=document.createElement('strong');title.textContent=`Session ${dateText}`;const meta=document.createElement('small');const participantCount=sessionParticipantCount(result);const average=sessionAverageResponses(result);const averageText=average.toLocaleString('fr-FR',{maximumFractionDigits:1});const timeText=date.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'});meta.textContent=`${timeText} · ${participantCount} participant${participantCount===1?'':'s'} · ${averageText} réponse${average===1?'':'s'} par question`;info.append(title,meta);const actions=document.createElement('div');actions.className='saved-session-actions';const download=document.createElement('button');download.type='button';download.className='survey-export-button';download.textContent='Télécharger les résultats';download.addEventListener('click',()=>downloadCsv(resultRows(result,index+1),`${(poll.title||'sondage').replace(/[^a-z0-9_-]+/gi,'-')}-session-${index+1}.csv`));const remove=document.createElement('button');remove.type='button';remove.className='survey-delete-button';remove.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6m4-6v6M5 7l1 14h12l1-14M9 7V4h6v3"/></svg>';remove.setAttribute('aria-label',`Supprimer la session du ${dateText}`);remove.addEventListener('click',()=>{if(!confirm(`Supprimer la session du ${dateText} et ses résultats ?`))return;poll.results=poll.results.filter(saved=>saved!==result);saveDraft();renderSavedSessions()});actions.append(download,remove);row.append(info,actions);list.append(row)})}

function addQuestion(){poll.questions.push({text:'',type:'unique',choices:['','']});renderQuestions();document.querySelector('.question-card-full:last-child .question-text')?.focus()}
function renderQuestions(){
  const list=document.getElementById('questionList');list.innerHTML='';
  poll.questions.forEach((q,index)=>{
    const card=document.createElement('article');card.className='question-card-full';card.style.setProperty('--question-color',['#e97872','#76a9d7','#87b985','#ad96cf','#69b5ae','#e6a17f','#8799cd','#ce829e'][index%8]);
    card.innerHTML=`<div class="question-card-heading"><span class="question-number">${index+1}</span><input class="question-text" placeholder="Écrivez votre question…" value="${esc(q.text)}" aria-label="Question ${index+1}"><button class="remove-question" aria-label="Supprimer la question">×</button></div><label class="type-label">Type de réponse<select class="question-type"><option value="unique">Choix unique</option><option value="multiple">Choix multiple</option><option value="slider">Curseur</option><option value="ranking">Classement</option><option value="scale">Échelle de satisfaction</option><option value="graph2d">Graphique 2D</option></select></label><div class="choices-editor"></div><div class="question-timer"><label class="question-timer-toggle"><input type="checkbox" class="question-timer-enabled"><span>Limiter le temps de réponse</span></label><label class="question-timer-duration"><span>Temps de réponse</span><span class="seconds-input"><input class="question-timer-seconds" type="number" min="5" max="600" step="1"><span>secondes</span></span></label></div>`;
    const qInput=card.querySelector('.question-text');qInput.addEventListener('input',()=>{q.text=qInput.value;saveDraft()});qInput.addEventListener('change',syncSavedResults);
    const type=card.querySelector('.question-type');type.value=q.type;
    type.addEventListener('change',()=>{q.type=type.value;if(q.type==='unique'||q.type==='multiple')q.choices=q.choices?.length>=2?q.choices:['',''];if(q.type==='slider'){q.min=Number.isFinite(Number(q.min))?Number(q.min):0;q.max=Number.isFinite(Number(q.max))?Number(q.max):100}saveDraft();renderQuestions()});
    card.querySelector('.remove-question').addEventListener('click',()=>{poll.questions.splice(index,1);saveDraft();renderQuestions()});
    const choices=card.querySelector('.choices-editor');
    const timerEnabled=card.querySelector('.question-timer-enabled'),timerDuration=card.querySelector('.question-timer-duration'),timerSeconds=card.querySelector('.question-timer-seconds');
    timerEnabled.checked=Number(q.delaySeconds)>0;timerSeconds.value=Number(q.delaySeconds)>0?q.delaySeconds:30;timerDuration.hidden=!timerEnabled.checked;
    timerEnabled.addEventListener('change',()=>{if(timerEnabled.checked){q.delaySeconds=Number(timerSeconds.value)||30;timerDuration.hidden=false}else{delete q.delaySeconds;timerDuration.hidden=true}saveDraft()});
    timerSeconds.addEventListener('input',()=>{q.delaySeconds=Math.max(5,Math.min(600,Number(timerSeconds.value)||5));saveDraft()});
    if(q.type==='unique'||q.type==='multiple'||q.type==='ranking'){
      choices.innerHTML='<div class="choices-title">Réponses possibles <small>(l’animateur les définit ici)</small></div>';
      q.choices=Array.isArray(q.choices)?q.choices:['',''];
      q.choices.forEach((choice,choiceIndex)=>{
        const row=document.createElement('div');row.className='choice-row';const bullet=document.createElement('span');bullet.className=`choice-bullet ${q.type==='multiple'?'square':''} ${q.type==='ranking'?'ranking':''}`;if(q.type==='ranking')bullet.textContent=String(choiceIndex+1);
        const input=document.createElement('input');input.placeholder=`Réponse ${choiceIndex+1}`;input.value=choice;input.setAttribute('aria-label',`Réponse ${choiceIndex+1} de la question ${index+1}`);input.addEventListener('input',()=>{q.choices[choiceIndex]=input.value;saveDraft()});input.addEventListener('change',syncSavedResults);row.append(bullet,input);
        if(q.choices.length>2){const remove=document.createElement('button');remove.className='remove-choice';remove.textContent='×';remove.setAttribute('aria-label','Supprimer cette réponse');remove.addEventListener('click',()=>{q.choices.splice(choiceIndex,1);saveDraft();renderQuestions()});row.append(remove)}choices.append(row);
      });
      if(q.type==='ranking'){choices.querySelector('.choices-title').innerHTML='Éléments à classer <small>(les participants les ordonneront)</small>';}
      const add=document.createElement('button');add.className='add-choice';add.textContent='＋ Ajouter un élément';add.addEventListener('click',()=>{q.choices.push('');saveDraft();renderQuestions();document.querySelector(`.question-card-full:nth-child(${index+1}) .choice-row:last-of-type input`)?.focus()});choices.append(add);
    }else if(q.type==='slider'){
      q.min=Number.isFinite(Number(q.min))?Number(q.min):0;q.max=Number.isFinite(Number(q.max))?Number(q.max):100;
      choices.innerHTML='<div class="slider-limits-editor"><label>Valeur minimale<input class="slider-min" type="number" step="1" value="'+q.min+'"></label><label>Valeur maximale<input class="slider-max" type="number" step="1" value="'+q.max+'"></label></div><p class="type-hint">Les participants répondront avec un curseur dans cet intervalle.</p>';
      const minInput=choices.querySelector('.slider-min'),maxInput=choices.querySelector('.slider-max');
      minInput.addEventListener('input',()=>{q.min=Number(minInput.value);saveDraft()});maxInput.addEventListener('input',()=>{q.max=Number(maxInput.value);saveDraft()});
    }else if(q.type==='scale'){
      q.scaleStyle=['stars','likert5'].includes(q.scaleStyle)?q.scaleStyle:'likert';
      choices.innerHTML='<div class="question-controls-row"><label class="scale-style-editor">Présentation<select class="scale-style"><option value="likert">Satisfaction (6 choix, sans neutre)</option><option value="likert5">Satisfaction (5 choix, avec neutre)</option><option value="stars">Étoiles (5 niveaux)</option></select></label></div><p class="scale-options-description type-hint"></p>';
      const style=choices.querySelector('.scale-style'),styleRow=choices.querySelector('.question-controls-row'),typeLabel=card.querySelector('.type-label'),description=choices.querySelector('.scale-options-description');style.value=q.scaleStyle;styleRow.prepend(typeLabel);const descriptions={likert:'Options : 1. Pas du tout satisfait · 2. Peu satisfait · 3. Plutôt insatisfait · 4. Plutôt satisfait · 5. Satisfait · 6. Totalement satisfait',likert5:'Options : 1. Pas satisfait · 2. Plutôt pas satisfait · 3. Ni satisfait ni insatisfait · 4. Plutôt satisfait · 5. Très satisfait'};const updateDescription=()=>{description.textContent=descriptions[q.scaleStyle]||'';description.hidden=q.scaleStyle==='stars'};updateDescription();style.addEventListener('change',()=>{q.scaleStyle=style.value;updateDescription();saveDraft()});
    }else if(q.type==='graph2d'){
      q.xLabel=q.xLabel||'Axe horizontal';q.yLabel=q.yLabel||'Axe vertical';q.xLow=['','Valeur basse'].includes(q.xLow||'')?'Peu':q.xLow;q.xHigh=['','Valeur haute'].includes(q.xHigh||'')?'Beaucoup':q.xHigh;q.yLow=['','Valeur basse'].includes(q.yLow||'')?'Peu':q.yLow;q.yHigh=['','Valeur haute'].includes(q.yHigh||'')?'Beaucoup':q.yHigh;
      choices.innerHTML='<div class="slider-limits-editor"><label>Axe horizontal<input class="axis-x" maxlength="60"></label><label>Axe vertical<input class="axis-y" maxlength="60"></label></div><div class="graph2d-extremes-editor"><label>Horizontal · gauche<input class="x-low" maxlength="60"></label><label>Horizontal · droite<input class="x-high" maxlength="60"></label><label>Vertical · bas<input class="y-low" maxlength="60"></label><label>Vertical · haut<input class="y-high" maxlength="60"></label></div>';
      const fields={xLabel:choices.querySelector('.axis-x'),yLabel:choices.querySelector('.axis-y'),xLow:choices.querySelector('.x-low'),xHigh:choices.querySelector('.x-high'),yLow:choices.querySelector('.y-low'),yHigh:choices.querySelector('.y-high')};Object.entries(fields).forEach(([key,input])=>{input.value=q[key];input.addEventListener('input',()=>{q[key]=input.value;saveDraft()});input.addEventListener('change',syncSavedResults)});
    }
    list.append(card);
  });
  if(!poll.questions.length)list.innerHTML='<div class="empty-questions">Ajoutez votre première question pour commencer.</div>';
  savedTexts=snapshotTexts();
}

const titleInput=document.getElementById('pageTitle');
titleInput.value=poll.title||'';
titleInput.addEventListener('input',()=>{const title=titleInput.value.trim();if(!title)return;poll.title=title;saveDraft()});
titleInput.addEventListener('change',()=>{const title=titleInput.value.trim();if(!title){titleInput.value=poll.title||'';toast('Le nom du sondage ne peut pas être vide.');return}titleInput.value=title;syncSavedResults()});
titleInput.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();titleInput.blur()}});
document.getElementById('askName').checked=poll.askName;
document.getElementById('askName').addEventListener('change',event=>{poll.askName=event.target.checked;saveDraft()});
document.getElementById('fakeVotesEnabled').checked=poll.fakeVotesEnabled;
document.getElementById('fakeVotesEnabled').addEventListener('change',event=>{poll.fakeVotesEnabled=event.target.checked;saveDraft()});
document.getElementById('addQuestion').addEventListener('click',addQuestion);
renderQuestions();if(!poll.questions.length)addQuestion();
renderSavedSessions();
// Filet de sécurité si la page est quittée avant que le champ en cours perde le focus.
addEventListener('pagehide',syncSavedResults);
document.getElementById('exportSurvey').addEventListener('click',()=>{const blob=new Blob([JSON.stringify(poll,null,2)],{type:'application/json'});const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download=`${(poll.title||'sondage').replace(/[^a-z0-9_-]+/gi,'-')}.json`;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000)});

async function api(path,options={}){const response=await fetch(path,{headers:{'Content-Type':'application/json',...(options.headers||{})},...options});const body=await response.json().catch(()=>({}));if(!response.ok)throw new Error(body.error||'Erreur de connexion au serveur.');return body}
document.getElementById('launchBtn').addEventListener('click',async()=>{
  poll.title=poll.title||readDraft()?.title||'';poll.askName=document.getElementById('askName').checked;poll.advanceMode='manual';
  if(!poll.title){toast('Donnez un nom au sondage avant de continuer.');return}
  const bad=poll.questions.findIndex(q=>!q.text.trim()||(['unique','multiple','ranking'].includes(q.type)&&(q.choices.length<2||q.choices.some(choice=>!choice.trim())))||(q.type==='slider'&&(!Number.isFinite(Number(q.min))||!Number.isFinite(Number(q.max))||Number(q.min)>=Number(q.max))));
  if(bad>=0){toast(`Complétez la question ${bad+1} et ses réponses.`);document.querySelectorAll('.question-card-full')[bad]?.scrollIntoView({behavior:'smooth',block:'center'});return}
  try{const state=await api('/api/sessions',{method:'POST',body:JSON.stringify({...poll,surveyId:poll.id})});VotlyStorage.setHost(`votlyHost:${state.id}`,state.hostKey);VotlyStorage.setSession(`votlySurveyForSession:${state.id}`,poll.id);VotlySurveys.save(poll);location.href=`presentation.html?session=${encodeURIComponent(state.id)}`}
  catch(error){toast(`${error.message} Lancez le serveur avec npm start.`)}
});
