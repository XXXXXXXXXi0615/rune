export const PREFERENCES_KEY='moonlex:study:preferences:v1';
export interface StudyPreferences {autoSpeak:boolean;hintSeen:boolean}
export function loadPreferences():StudyPreferences {try {const raw:unknown=JSON.parse(localStorage.getItem(PREFERENCES_KEY)??'null');if(raw&&typeof raw==='object')return {autoSpeak:'autoSpeak'in raw&&raw.autoSpeak===true,hintSeen:'hintSeen'in raw&&raw.hintSeen===true};}catch{/* Storage may be blocked; defaults stay usable. */}return {autoSpeak:false,hintSeen:false};}
export function savePreferences(value:StudyPreferences):boolean {try{localStorage.setItem(PREFERENCES_KEY,JSON.stringify(value));return true;}catch{return false;}}
