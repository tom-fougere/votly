window.PulsioStorage={
  get(key,legacyKey){
    let value=localStorage.getItem(key);
    if(value!==null)return value;
    if(!legacyKey)return null;
    value=localStorage.getItem(legacyKey);
    if(value!==null){localStorage.setItem(key,value);localStorage.removeItem(legacyKey)}
    return value;
  },
  set(key,value){localStorage.setItem(key,value)},
  getHost(key){return sessionStorage.getItem(key)},
  setHost(key,value){sessionStorage.setItem(key,value)}
};
window.PulsioSurveys={
  all(){try{const value=JSON.parse(localStorage.getItem('pulsioSurveys')||'[]');return Array.isArray(value)?value:[]}catch{return[]}},
  save(survey){const rows=this.all();const index=rows.findIndex(row=>row.id===survey.id);if(index<0)rows.unshift(survey);else rows[index]={...rows[index],...survey};localStorage.setItem('pulsioSurveys',JSON.stringify(rows));return survey},
  remove(id){const rows=this.all().filter(row=>row.id!==id);localStorage.setItem('pulsioSurveys',JSON.stringify(rows))},
  get(id){return this.all().find(row=>row.id===id)||null},
  makeId(){return crypto.randomUUID()}
};
