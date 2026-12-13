const titleField=document.getElementById('surveyTitle');
let homeToastTimer;
function showHomeError(message){const toast=document.getElementById('homeToast');document.getElementById('homeToastText').textContent=message;toast.classList.add('show');clearTimeout(homeToastTimer);homeToastTimer=setTimeout(()=>toast.classList.remove('show'),3200)}
document.getElementById('startForm').addEventListener('submit',event=>{event.preventDefault();const title=titleField.value.trim();if(!title){showHomeError('Saisissez un nom pour créer votre sondage.');titleField.focus();return}const survey={id:VotlySurveys.makeId(),title,questions:[],askName:false,advanceMode:'manual',delaySeconds:30,results:[]};VotlyStorage.set('votlyDraft',JSON.stringify(survey));location.href=`sondage.html?survey=${encodeURIComponent(survey.id)}`});
const demoButton=document.getElementById('createDemoSurvey');
// Le bouton du sondage de test n'est visible que sur l'URL cachée /test.
demoButton.hidden=location.pathname.replace(/\/+$/,'')!=='/test';
demoButton.addEventListener('click',()=>{const survey={id:VotlySurveys.makeId(),title:'Sondage de démonstration',askName:false,advanceMode:'manual',fakeVotesEnabled:true,results:[],questions:[
  {text:'Quel format préférez-vous ?',type:'unique',choices:['Atelier','Conférence','Table ronde']},
  {text:'Quels sujets vous intéressent ?',type:'multiple',choices:['Design','Technologie','Accessibilité','Écologie']},
  {text:'À quel point recommanderiez-vous cet événement ?',type:'slider',min:0,max:10},
  {text:'Classez ces priorités',type:'ranking',choices:['Clarté','Interaction','Durée','Pratique']},
  {text:'Quel est votre niveau de satisfaction ?',type:'scale',scaleStyle:'likert'},
  {text:'Comment jugez-vous l’organisation ?',type:'scale',scaleStyle:'likert5'},
  {text:'Quelle note donnez-vous aux intervenants ?',type:'scale',scaleStyle:'stars'},
  {text:'Placez votre avis sur les deux axes',type:'graph2d',xLabel:'Intérêt',yLabel:'Difficulté',xLow:'Faible',xHigh:'Fort',yLow:'Simple',yHigh:'Complexe'}
]};VotlySurveys.save(survey);VotlyStorage.set('votlyDraft',JSON.stringify(survey));location.href=`sondage.html?survey=${encodeURIComponent(survey.id)}`});
const list=document.getElementById('surveyList');
// Date du dernier vote enregistré dans les sessions terminées du sondage (null si aucun vote).
function lastVoteAt(survey){
  let latest=0;
  for(const result of Array.isArray(survey.results)?survey.results:[]){
    for(const vote of Array.isArray(result?.votes)?result.votes:[])latest=Math.max(latest,Number(vote?.at)||0);
  }
  return latest||null;
}
// Format court : 12/12/2026 18:30. Rien n'est affiché si le sondage n'a encore reçu aucun vote.
function lastVoteLabel(survey){const at=lastVoteAt(survey);if(!at)return'';const date=new Date(at);const pad=value=>String(value).padStart(2,'0');return`${pad(date.getDate())}/${pad(date.getMonth()+1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`}
function render(){
  const surveys=VotlySurveys.all();list.innerHTML='';
  if(!surveys.length){list.innerHTML='<div class="empty-state">Vos sondages apparaîtront ici.</div>';return}
  for(const [index,survey] of surveys.entries()){
    const item=document.createElement('article');item.className='survey-item';
    const icon=document.createElement('span');icon.className=`survey-dot survey-dot-${index%8}`;icon.textContent=String(index+1);icon.setAttribute('aria-hidden','true');
    const name=document.createElement('span');name.className='survey-name';
    const title=document.createElement('strong');title.textContent=survey.title;
    const questionCount=survey.questions?.length||0;const sessionCount=Array.isArray(survey.results)?survey.results.length:0;
    const small=document.createElement('small');small.textContent=`${questionCount} question${questionCount===1?'':'s'} · ${sessionCount} session${sessionCount===1?' terminée':'s terminées'}`;const heading=document.createElement('span');heading.className='survey-heading';const lastVote=document.createElement('span');lastVote.className='survey-last-vote';lastVote.textContent=lastVoteLabel(survey);heading.append(title);if(lastVote.textContent)heading.append(lastVote);name.append(heading,small);
    const edit=document.createElement('a');edit.className='primary-button survey-open-button';edit.href=`sondage.html?survey=${encodeURIComponent(survey.id)}`;edit.textContent='Ouvrir';
    const actions=document.createElement('div');actions.className='survey-item-actions';actions.append(edit);
    const remove=document.createElement('button');remove.type='button';remove.className='survey-delete-button';remove.setAttribute('aria-label',`Supprimer le sondage ${survey.title}`);remove.title='Supprimer le sondage';remove.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6m4-6v6M6 7l1 14h10l1-14M9 7V4h6v3"/></svg>';
    remove.addEventListener('click',()=>{if(confirm(`Supprimer le sondage « ${survey.title} » et ses résultats enregistrés ?`)){VotlySurveys.remove(survey.id);render()}});
    actions.append(remove);item.append(icon,name,actions);list.append(item);
  }
}
render();
document.getElementById('importSurvey').addEventListener('change',async event=>{const file=event.target.files?.[0];if(!file)return;try{const value=JSON.parse(await file.text());const survey=value.survey||value;if(typeof survey.title!=='string'||!Array.isArray(survey.questions)||!survey.questions.length||!survey.questions.every(q=>typeof q.text==='string'&&['unique','multiple','slider','ranking','scale','likert','stars','graph2d'].includes(q.type)))throw new Error('Le fichier ne contient pas un sondage valide.');survey.id=VotlySurveys.makeId();survey.results=Array.isArray(survey.results)?survey.results:[];VotlySurveys.save(survey);render()}catch(error){alert(error.message||'Impossible de lire ce fichier.')}finally{event.target.value=''}});
