const legacyNamespace = 'pulsio';

function migrateStorageValue(storage, key, legacyKeys = []) {
  const current = storage.getItem(key);
  if (current !== null) return current;

  const aliases = Array.isArray(legacyKeys) ? legacyKeys : [legacyKeys];
  for (const alias of aliases) {
    if (!alias) continue;
    const legacyValue = storage.getItem(alias);
    if (legacyValue === null) continue;
    storage.setItem(key, legacyValue);
    storage.removeItem(alias);
    return legacyValue;
  }

  return null;
}

function legacyKeyFor(key) {
  return key.replace(/^votly/, legacyNamespace);
}

window.VotlyStorage = {
  get(key, legacyKeys = []) {
    return migrateStorageValue(localStorage, key, legacyKeys);
  },
  set(key, value) {
    localStorage.setItem(key, value);
  },
  getHost(key) {
    return migrateStorageValue(sessionStorage, key, [legacyKeyFor(key)]);
  },
  setHost(key, value) {
    sessionStorage.setItem(key, value);
  },
  getSession(key) {
    return migrateStorageValue(sessionStorage, key, [legacyKeyFor(key)]);
  },
  setSession(key, value) {
    sessionStorage.setItem(key, value);
  },
  removeSession(key) {
    sessionStorage.removeItem(key);
    sessionStorage.removeItem(legacyKeyFor(key));
  }
};

window.VotlySurveys = {
  all() {
    try {
      const raw = migrateStorageValue(localStorage, 'votlySurveys', [`${legacyNamespace}Surveys`]) || '[]';
      const surveys = JSON.parse(raw);
      return Array.isArray(surveys) ? surveys : [];
    } catch {
      return [];
    }
  },
  save(survey) {
    const surveys = this.all();
    const index = surveys.findIndex(row => row.id === survey.id);
    if (index < 0) surveys.unshift(survey);
    else surveys[index] = { ...surveys[index], ...survey };
    localStorage.setItem('votlySurveys', JSON.stringify(surveys));
    return survey;
  },
  remove(id) {
    const surveys = this.all().filter(row => row.id !== id);
    localStorage.setItem('votlySurveys', JSON.stringify(surveys));
  },
  get(id) {
    return this.all().find(row => row.id === id) || null;
  },
  makeId() {
    return crypto.randomUUID();
  }
};
