const draftKey='pulsioDraft';
const toastEl=document.getElementById('toast');
const editorChoiceColors=['#D97873','#6E9FCE','#78A879','#A58BC8','#59AFA6','#D79270','#7E91C4','#C67591'];
let toastTimer;
let sessionId='';
const surveyId=new URLSearchParams(location.search).get('survey');
const poll=(surveyId&&PulsioSurveys.get(surveyId))||readDraft()||{id:surveyId||PulsioSurveys.makeId(),title:'',questions:[],askName:false,advanceMode:'manual',delaySeconds:30,results:[]};
poll.id=poll.id||surveyId||PulsioSurveys.makeId();poll.results=Array.isArray(poll.results)?poll.results:[];
poll.questions=Array.isArray(poll.questions)?poll.questions:[];
poll.questions.forEach(question=>{if(question.type==='number')question.type='slider'});
poll.askName=!!poll.askName;
poll.advanceMode=poll.advanceMode==='timed'?'timed':'manual';
poll.delaySeconds=Number(poll.delaySeconds)||30;
if(poll.advanceMode==='timed')poll.questions.forEach(question=>{if(question.delaySeconds===undefined)question.delaySeconds=poll.delaySeconds});

function readDraft(){try{return JSON.parse(PulsioStorage.get(draftKey,'pulseDraft')||'null')}catch{return null}}
function saveDraft(){PulsioStorage.set(draftKey,JSON.stringify(poll));if(poll.title&&poll.questions.length)PulsioSurveys.save(poll)}
function toast(text){toastEl.textContent=text;toastEl.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>toastEl.classList.remove('show'),2800)}
function esc(text){return String(text).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function csvCell(value){return `"${String(value??'').replace(/"/g,'""')}"`}
function resultRows(result,sessionNumber){const questions=result.questions||poll.questions;const votes=result.votes||[];return questions.flatMap((question,index)=>{const answers=votes.filter(vote=>vote.questionIndex===index);return answers.length?answers.map(vote=>[sessionNumber,new Date(result.createdAt||Date.now()).toLocaleString('fr-FR'),question.text,Array.isArray(vote.answer)?vote.answer.join(', '):vote.answer,result.askName?(vote.name||''):'Anonyme',new Date(vote.at).toLocaleString('fr-FR')]):[[sessionNumber,new Date(result.createdAt||Date.now()).toLocaleString('fr-FR'),question.text,'Aucune réponse','','']]})}
function downloadCsv(rows,filename){const csv=[['Session','Lancée le','Question','Réponse','Participant','Envoyée le'],...rows].map(row=>row.map(csvCell).join(';')).join('\r\n');const blob=new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'});const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download=filename;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000)}
function renderSavedSessions(){const section=document.getElementById('surveySessions');const list=document.getElementById('surveySessionsList');const sessions=(poll.results||[]).slice().sort((a,b)=>Number(a.createdAt||0)-Number(b.createdAt||0));document.getElementById('questionsEditor').open=!sessions.length;if(!sessions.length){section.hidden=true;return}section.hidden=false;document.getElementById('exportAllSessions').onclick=()=>{const rows=sessions.flatMap((result,index)=>resultRows(result,index+1));downloadCsv(rows,`${(poll.title||'sondage').replace(/[^a-z0-9_-]+/gi,'-')}-toutes-sessions.csv`)};document.getElementById('deleteAllSessions').onclick=()=>{if(!confirm(`Supprimer les ${sessions.length} sessions terminées et tous leurs résultats ?`))return;poll.results=[];saveDraft();renderSavedSessions()};list.innerHTML='';sessions.forEach((result,index)=>{const row=document.createElement('div');row.className='saved-session';const info=document.createElement('div');info.className='saved-session-info';const date=new Date(result.createdAt||Date.now());const title=document.createElement('strong');title.textContent=`Session ${date.toLocaleDateString('fr-FR')}`;const meta=document.createElement('small');meta.textContent=`${date.toLocaleString('fr-FR')} · ${(result.votes||[]).length} réponse(s)`;info.append(title,meta);const actions=document.createElement('div');actions.className='saved-session-actions';const download=document.createElement('button');download.type='button';download.className='survey-export-button';download.textContent='Télécharger les résultats';download.addEventListener('click',()=>downloadCsv(resultRows(result,index+1),`${(poll.title||'sondage').replace(/[^a-z0-9_-]+/gi,'-')}-session-${index+1}.csv`));const remove=document.createElement('button');remove.type='button';remove.className='survey-delete-button';remove.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6m4-6v6M5 7l1 14h12l1-14M9 7V4h6v3"/></svg>';remove.setAttribute('aria-label',`Supprimer la session du ${date.toLocaleDateString('fr-FR')}`);remove.addEventListener('click',()=>{if(!confirm(`Supprimer la session du ${date.toLocaleDateString('fr-FR')} et ses résultats ?`))return;poll.results=poll.results.filter(saved=>saved!==result);saveDraft();renderSavedSessions()});actions.append(download,remove);row.append(info,actions);list.append(row)})}

function addQuestion(){poll.questions.push({text:'',type:'unique',choices:['','']});renderQuestions();document.querySelector('.question-card-full:last-child .question-text')?.focus()}
function renderQuestions(){
  const list=document.getElementById('questionList');list.innerHTML='';
  poll.questions.forEach((q,index)=>{
    const card=document.createElement('article');card.className='question-card-full';
    card.innerHTML=`<div class="question-card-heading"><span class="question-number">${index+1}</span><input class="question-text" placeholder="Écrivez votre question…" value="${esc(q.text)}" aria-label="Question ${index+1}"><button class="remove-question" aria-label="Supprimer la question">×</button></div><label class="type-label">Type de réponse<select class="question-type"><option value="unique">Choix unique</option><option value="multiple">Choix multiple</option><option value="slider">Curseur</option></select></label><div class="choices-editor"></div><div class="question-timer"><label class="question-timer-toggle"><input type="checkbox" class="question-timer-enabled"><span>Limiter le temps de réponse</span></label><label class="question-timer-duration"><span>Temps de réponse</span><span class="seconds-input"><input class="question-timer-seconds" type="number" min="5" max="600" step="1"><span>secondes</span></span></label></div>`;
    const qInput=card.querySelector('.question-text');qInput.addEventListener('input',()=>{q.text=qInput.value;saveDraft()});
    const type=card.querySelector('.question-type');type.value=q.type;
    type.addEventListener('change',()=>{q.type=type.value;if(q.type==='unique'||q.type==='multiple')q.choices=q.choices?.length>=2?q.choices:['',''];if(q.type==='slider'){q.min=Number.isFinite(Number(q.min))?Number(q.min):0;q.max=Number.isFinite(Number(q.max))?Number(q.max):100}saveDraft();renderQuestions()});
    card.querySelector('.remove-question').addEventListener('click',()=>{poll.questions.splice(index,1);saveDraft();renderQuestions()});
    const choices=card.querySelector('.choices-editor');
    const timerEnabled=card.querySelector('.question-timer-enabled'),timerDuration=card.querySelector('.question-timer-duration'),timerSeconds=card.querySelector('.question-timer-seconds');
    timerEnabled.checked=Number(q.delaySeconds)>0;timerSeconds.value=Number(q.delaySeconds)>0?q.delaySeconds:30;timerDuration.hidden=!timerEnabled.checked;
    timerEnabled.addEventListener('change',()=>{if(timerEnabled.checked){q.delaySeconds=Number(timerSeconds.value)||30;timerDuration.hidden=false}else{delete q.delaySeconds;timerDuration.hidden=true}saveDraft()});
    timerSeconds.addEventListener('input',()=>{q.delaySeconds=Math.max(5,Math.min(600,Number(timerSeconds.value)||5));saveDraft()});
    if(q.type==='unique'||q.type==='multiple'){
      choices.innerHTML='<div class="choices-title">Réponses possibles <small>(l’animateur les définit ici)</small></div>';
      q.choices=Array.isArray(q.choices)?q.choices:['',''];
      q.choices.forEach((choice,choiceIndex)=>{
        const row=document.createElement('div');row.className='choice-row';const bullet=document.createElement('span');bullet.className=`choice-bullet ${q.type==='multiple'?'square':''}`;
        const input=document.createElement('input');input.placeholder=`Réponse ${choiceIndex+1}`;input.value=choice;input.style.backgroundColor=`color-mix(in srgb, ${editorChoiceColors[choiceIndex%editorChoiceColors.length]} 12%, white)`;input.setAttribute('aria-label',`Réponse ${choiceIndex+1} de la question ${index+1}`);input.addEventListener('input',()=>{q.choices[choiceIndex]=input.value;saveDraft()});row.append(bullet,input);
        if(q.choices.length>2){const remove=document.createElement('button');remove.className='remove-choice';remove.textContent='×';remove.setAttribute('aria-label','Supprimer cette réponse');remove.addEventListener('click',()=>{q.choices.splice(choiceIndex,1);saveDraft();renderQuestions()});row.append(remove)}choices.append(row);
      });
      const add=document.createElement('button');add.className='add-choice';add.textContent='＋ Ajouter une réponse';add.addEventListener('click',()=>{q.choices.push('');saveDraft();renderQuestions();document.querySelector(`.question-card-full:nth-child(${index+1}) .choice-row:last-of-type input`)?.focus()});choices.append(add);
    }else if(q.type==='slider'){
      q.min=Number.isFinite(Number(q.min))?Number(q.min):0;q.max=Number.isFinite(Number(q.max))?Number(q.max):100;
      choices.innerHTML='<div class="slider-limits-editor"><label>Valeur minimale<input class="slider-min" type="number" step="1" value="'+q.min+'"></label><label>Valeur maximale<input class="slider-max" type="number" step="1" value="'+q.max+'"></label></div><p class="type-hint">Les participants répondront avec un curseur dans cet intervalle.</p>';
      const minInput=choices.querySelector('.slider-min'),maxInput=choices.querySelector('.slider-max');
      minInput.addEventListener('input',()=>{q.min=Number(minInput.value);saveDraft()});maxInput.addEventListener('input',()=>{q.max=Number(maxInput.value);saveDraft()});
    }
    list.append(card);
  });
  if(!poll.questions.length)list.innerHTML='<div class="empty-questions">Ajoutez votre première question pour commencer.</div>';
}

document.getElementById('pageTitle').textContent=poll.title||'Préparez vos questions';
document.getElementById('askName').checked=poll.askName;
document.getElementById('askName').addEventListener('change',event=>{poll.askName=event.target.checked;saveDraft()});
document.getElementById('addQuestion').addEventListener('click',addQuestion);
renderQuestions();if(!poll.questions.length)addQuestion();
renderSavedSessions();
document.getElementById('exportSurvey').addEventListener('click',()=>{const blob=new Blob([JSON.stringify(poll,null,2)],{type:'application/json'});const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download=`${(poll.title||'sondage').replace(/[^a-z0-9_-]+/gi,'-')}.json`;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000)});

async function api(path,options={}){const response=await fetch(path,{headers:{'Content-Type':'application/json',...(options.headers||{})},...options});const body=await response.json().catch(()=>({}));if(!response.ok)throw new Error(body.error||'Erreur de connexion au serveur.');return body}
document.getElementById('launchBtn').addEventListener('click',async()=>{
  poll.title=poll.title||readDraft()?.title||'';poll.askName=document.getElementById('askName').checked;poll.advanceMode='manual';
  if(!poll.title){toast('Donnez un nom au sondage avant de continuer.');return}
  const bad=poll.questions.findIndex(q=>!q.text.trim()||((q.type==='unique'||q.type==='multiple')&&(q.choices.length<2||q.choices.some(choice=>!choice.trim())))||(q.type==='slider'&&(!Number.isFinite(Number(q.min))||!Number.isFinite(Number(q.max))||Number(q.min)>=Number(q.max))));
  if(bad>=0){toast(`Complétez la question ${bad+1} et ses réponses.`);document.querySelectorAll('.question-card-full')[bad]?.scrollIntoView({behavior:'smooth',block:'center'});return}
  try{const state=await api('/api/sessions',{method:'POST',body:JSON.stringify({...poll,surveyId:poll.id})});PulsioStorage.setHost(`pulsioHost:${state.id}`,state.hostKey);sessionStorage.setItem(`pulsioSurveyForSession:${state.id}`,poll.id);PulsioSurveys.save(poll);location.href=`presentation.html?session=${encodeURIComponent(state.id)}`}
  catch(error){toast(`${error.message} Lancez le serveur avec npm start.`)}
});
