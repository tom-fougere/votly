const sessionId=(new URLSearchParams(location.search).get('session')||'').toUpperCase();
const choiceColors=['#D97873','#6E9FCE','#78A879','#A58BC8','#59AFA6','#D79270','#7E91C4','#C67591'];
const scaleColors=[[233,120,114],[118,169,215],[135,185,133]];
function scaleColor(value,min=0,max=100){const position=max>min?Math.max(0,Math.min(100,(Number(value)-min)/(max-min)*100)):0;const part=position<=50?0:1;const fraction=(position-part*50)/50;return 'rgb('+scaleColors[part].map((channel,index)=>Math.round(channel+(scaleColors[part+1][index]-channel)*fraction)).join(',')+')'}
const hostKey=PulsioStorage.getHost(`pulsioHost:${sessionId}`)||'';
const liveStage=document.getElementById('liveStage');const finishedPanel=document.getElementById('finishedPanel');const errorPanel=document.getElementById('presentationError');
let socket;let lastState;let ended=false;let countdownInterval;let resultsCache;
const headers={'Content-Type':'application/json',Authorization:`Bearer ${hostKey}`};
function showError(text){errorPanel.hidden=false;errorPanel.textContent=text;liveStage.hidden=true;finishedPanel.hidden=true}
function text(element,value){element.textContent=value??''}
function questionHasTimer(state){return state.questionTimed??(Number(state.questions[state.currentQuestion]?.delaySeconds)>0||state.advanceMode==='timed')}
async function fetchJson(url,options={}){const response=await fetch(url,{...options,headers:{...headers,...(options.headers||{})}});const body=await response.json().catch(()=>({}));if(!response.ok)throw new Error(body.error||'Impossible de charger le sondage.');return body}
function renderState(state){lastState=state;document.getElementById('connectionStatus').innerHTML='<i></i> EN DIRECT';if(!state.active){finish();return}liveStage.hidden=false;finishedPanel.hidden=true;errorPanel.hidden=true;text(document.getElementById('pollTitle'),state.title);text(document.getElementById('questionProgress'),`QUESTION ${state.currentQuestion+1} SUR ${state.questions.length}`);const question=state.questions[state.currentQuestion];text(document.getElementById('stageQuestion'),question.text);renderLiveResults(question,state.votes);const isFinal=state.currentQuestion===state.questions.length-1;const next=document.getElementById('stageNext');const timer=document.getElementById('stageTimer');const timed=questionHasTimer(state);const results=document.getElementById('stageResults');if(timed&&!state.questionStarted){results.hidden=true;text(document.getElementById('stageParticipants'),'Les participants attendent le démarrage.');next.textContent='Démarrer le chronomètre →';next.hidden=false;timer.hidden=true;clearInterval(countdownInterval)}else if(timed){results.hidden=false;text(document.getElementById('stageParticipants'),`${state.participantCount} participant${state.participantCount===1?'':'s'} · ${state.votes.length} réponse${state.votes.length===1?'':'s'}`);next.textContent=isFinal?'Terminer le sondage':'Question suivante →';next.hidden=!state.questionLocked;timer.hidden=false;if(state.questionLocked){clearInterval(countdownInterval);text(timer,'Temps écoulé')}else startCountdown(state.questionDeadlineAt)}else{results.hidden=false;text(document.getElementById('stageParticipants'),`${state.participantCount} participant${state.participantCount===1?'':'s'} · ${state.votes.length} réponse${state.votes.length===1?'':'s'}`);next.textContent=isFinal?'Terminer le sondage':'Question suivante →';next.hidden=false;timer.hidden=true;clearInterval(countdownInterval)}if(!document.getElementById('presentationQr').childElementCount&&window.QRCode){const url=`${location.origin}/participant.html?session=${encodeURIComponent(sessionId)}`;new QRCode(document.getElementById('presentationQr'),{text:url,width:144,height:144,colorDark:'#242827',colorLight:'#ffffff',correctLevel:QRCode.CorrectLevel.M});text(document.getElementById('joinCode'),sessionId);document.getElementById('copyParticipantLink').dataset.url=url}}
function renderLiveResults(question,votes){
const results=document.getElementById('stageResults');results.innerHTML='';
if(question.type==='unique'){
 const counts=new Map(question.choices.map(choice=>[choice,0]));
 votes.forEach(v=>counts.set(v.answer,(counts.get(v.answer)||0)+1));
 const total=votes.length;const pie=document.createElement('div');pie.className='result-pie';const layout=document.createElement('div');layout.className='pie-layout';const wrap=document.createElement('div');wrap.className='pie-wrap';const legend=document.createElement('div');legend.className='pie-legend';
 const entries=[...counts].map(([answer,count],index)=>({answer,count,index}));
 if(total){let cursor=0;const stops=[];entries.forEach(({count,index})=>{const start=cursor;cursor+=count/total*100;stops.push(`${choiceColors[index%choiceColors.length]} ${start}% ${cursor}%`)});pie.style.background=`conic-gradient(${stops.join(',')})`}
 wrap.append(pie);layout.append(wrap);results.append(layout);
 entries.sort((a,b)=>b.count-a.count).forEach(({answer,count,index})=>{const row=document.createElement('div');row.className='result-row pie-legend-row';row.style.background=choiceColors[index%choiceColors.length];const label=document.createElement('span');label.className='pie-legend-label';label.textContent=answer;const amount=document.createElement('strong');amount.textContent=`${count} (${total?Math.round(count/total*100):0}%)`;row.append(label,amount);legend.append(row)});results.append(legend);
}else if(question.type==='multiple'){
 const counts=new Map(question.choices.map(choice=>[choice,0]));
 votes.forEach(v=>(Array.isArray(v.answer)?v.answer:[v.answer]).forEach(answer=>counts.set(answer,(counts.get(answer)||0)+1)));
 const total=Math.max(1,votes.length);
 counts.forEach((count,answer,index)=>{
  const row=document.createElement('div');row.className='result-row';
  const line=document.createElement('div');line.className='result-line';
  const label=document.createElement('span');label.textContent=answer;
  const amount=document.createElement('strong');amount.textContent=count+' ('+Math.round(count/total*100)+'%)';line.append(label,amount);
  const bar=document.createElement('div');bar.className='result-bar';
  const percentage=Math.max(0,Math.min(100,Math.round(count/total*100)));
  bar.style.background=percentage===100?choiceColors[index%choiceColors.length]:percentage===0?'#f0eeeb':'linear-gradient(90deg,'+choiceColors[index%choiceColors.length]+' '+percentage+'%,#f0eeeb '+percentage+'%)';
  row.append(line,bar);results.append(row);
 });
}else if(votes.length){
 const values=votes.map(v=>Number(v.answer)).filter(Number.isFinite);
 if(!values.length){appendEmptyResult(results);return}
 const average=values.reduce((sum,value)=>sum+value,0)/values.length;
 const summary=document.createElement('div');summary.className='average-result';
 const label=document.createElement('span');label.textContent=question.type==='slider'?'Moyenne':'Moyenne des réponses';
 const value=document.createElement('strong');value.textContent=Number.isInteger(average)?String(average):average.toFixed(1);summary.append(label,value);
 if(question.type==='slider'){
  const min=Number(question.min??0),max=Number(question.max??100),position=max>min?Math.max(0,Math.min(100,(average-min)/(max-min)*100)):0;
  const averageColor=scaleColor(average,min,max);summary.style.setProperty('--average-color',averageColor);
  const scale=document.createElement('div');scale.className='average-scale';
  const track=document.createElement('div');track.className='average-track';
  const marker=document.createElement('i');marker.style.left=position+'%';marker.style.setProperty('--average-color',averageColor);track.append(marker);
  const limits=document.createElement('div');limits.className='average-limits';limits.innerHTML='<span>'+min+'</span><span>'+max+'</span>';
  scale.append(limits,track);results.append(summary,scale);appendSliderHistogram(results,values,min,max);
 }else results.append(summary);
}else appendEmptyResult(results)
}
function appendSliderHistogram(results,values,min,max){
 const chart=document.createElement('div');chart.className='slider-histogram';const sorted=values.slice().sort((a,b)=>a-b);const n=sorted.length;
 const binCount=Math.max(20,Math.min(40,Math.ceil(Math.sqrt(n)*2)));const width=(max-min)/binCount;const bins=Array(binCount).fill(0);
 sorted.forEach(value=>{const index=Math.min(binCount-1,Math.max(0,Math.floor((value-min)/width)));bins[index]++});const peak=Math.max(...bins,1);
 const bars=document.createElement('div');bars.className='histogram-bars';bins.forEach((count,index)=>{const bin=document.createElement('div');bin.className='histogram-bin';const bar=document.createElement('i');bar.textContent=count?String(count):'';bar.style.height=(count?Math.max(30,count/peak*108):0)+'px';const start=min+index*width,end=index===binCount-1?max:start+width;bar.style.background=scaleColor((start+end)/2,min,max);bin.title=`${start.toFixed(1)} à ${end.toFixed(1)} : ${count} réponse${count===1?'':'s'}`;bin.append(bar);bars.append(bin)});
 chart.append(bars);results.append(chart)
}
function appendEmptyResult(results){const empty=document.createElement('p');empty.className='type-hint';empty.textContent='En attente des réponses…';results.append(empty)}
function startCountdown(deadline){clearInterval(countdownInterval);const timer=document.getElementById('stageTimer');const tick=()=>{const left=Math.max(0,Math.ceil((Number(deadline||Date.now())-Date.now())/1000));const minutes=String(Math.floor(left/60)).padStart(2,'0');const seconds=String(left%60).padStart(2,'0');text(timer,`Temps de réponse restant : ${minutes}:${seconds}`)};tick();countdownInterval=setInterval(tick,250)}
async function finish(){if(ended)return;ended=true;clearInterval(countdownInterval);if(socket&&socket.readyState===WebSocket.OPEN)socket.close();liveStage.hidden=true;finishedPanel.hidden=false;document.getElementById('connectionStatus').innerHTML='SESSION TERMINÉE';document.getElementById('finishedTitle').textContent='Session terminée';document.getElementById('finishedSummary').textContent='Enregistrement des résultats…';try{resultsCache=await fetchJson(`/api/sessions/${encodeURIComponent(sessionId)}/results`);const surveyId=resultsCache.surveyId||sessionStorage.getItem(`pulsioSurveyForSession:${sessionId}`);const survey=PulsioSurveys.get(surveyId)||PulsioSurveys.all().find(item=>item.title===resultsCache.title);if(survey){resultsCache.surveyId=survey.id;survey.results=Array.isArray(survey.results)?survey.results:[];if(!survey.results.some(result=>result.id===resultsCache.id)){survey.results.push(resultsCache);PulsioSurveys.save(survey)}sessionStorage.removeItem(`pulsioSurveyForSession:${sessionId}`);location.replace(`questions.html?survey=${encodeURIComponent(survey.id)}`);return}throw new Error('Le sondage associé est introuvable dans ce navigateur.')}catch(error){document.getElementById('finishedSummary').textContent='Les résultats n’ont pas pu être enregistrés dans le sondage. '+error.message;document.getElementById('exportResults').disabled=false}}
function connect(){const protocol=location.protocol==='https:'?'wss:':'ws:';socket=new WebSocket(`${protocol}//${location.host}/?session=${encodeURIComponent(sessionId)}&role=host&key=${encodeURIComponent(hostKey)}`);socket.addEventListener('message',event=>{const message=JSON.parse(event.data);if(message.type==='state')renderState(message.state)});socket.addEventListener('close',()=>{if(!ended)setTimeout(connect,2500)});socket.addEventListener('error',()=>{text(document.getElementById('connectionStatus'),'RECONNEXION…')})}
document.getElementById('stageNext').addEventListener('click',async()=>{const button=document.getElementById('stageNext');button.disabled=true;try{if(questionHasTimer(lastState)&&!lastState.questionStarted){await fetchJson(`/api/sessions/${encodeURIComponent(sessionId)}/start`,{method:'POST',body:'{}'});return}if(questionHasTimer(lastState)&&!lastState.questionLocked)return;if(lastState.currentQuestion===lastState.questions.length-1)await fetchJson(`/api/sessions/${encodeURIComponent(sessionId)}/end`,{method:'POST',body:'{}'});else await fetchJson(`/api/sessions/${encodeURIComponent(sessionId)}/next`,{method:'POST',body:'{}'})}catch(error){showError(error.message)}finally{button.disabled=false}});
document.getElementById('copyParticipantLink').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(document.getElementById('copyParticipantLink').dataset.url);text(document.getElementById('toast'),'Lien copié.');document.getElementById('toast').classList.add('show');setTimeout(()=>document.getElementById('toast').classList.remove('show'),2200)}catch{text(document.getElementById('toast'),'Copie indisponible : utilisez le code affiché.')}});
document.getElementById('exportResults').addEventListener('click',()=>{if(!resultsCache)return;const columns=['Question','Réponse','Participant','Envoyée le'];const rows=resultsCache.questions.flatMap((question,index)=>{const votes=resultsCache.votes.filter(vote=>vote.questionIndex===index);return votes.length?votes.map(vote=>[question.text,Array.isArray(vote.answer)?vote.answer.join(', '):vote.answer,resultsCache.askName?(vote.name||''):'Anonyme',new Date(vote.at).toLocaleString('fr-FR')]):[[question.text,'Aucune réponse','','']]});const csv=[columns,...rows].map(row=>row.map(value=>`"${String(value??'').replace(/"/g,'""')}"`).join(';')).join('\r\n');const blob=new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'});const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download=`${(resultsCache.title||'sondage').replace(/[^a-z0-9_-]+/gi,'-')}-donnees.csv`;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000)});
if(!sessionId)showError('Code de session manquant. Revenez à la préparation du sondage.');else if(!hostKey)showError('Clé organisateur introuvable dans ce navigateur. Retournez sur l’appareil qui a lancé le sondage.');else{fetchJson(`/api/sessions/${encodeURIComponent(sessionId)}`).then(renderState).catch(error=>showError(error.message));connect()}

