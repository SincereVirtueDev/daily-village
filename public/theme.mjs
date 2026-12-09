// Devvit passes Reddit's appearance through prefers-color-scheme. Standalone
// preview uses the same browser signal; this module never calls Reddit APIs.
const key='daily-village:theme:v1',media=matchMedia('(prefers-color-scheme: dark)');
const valid=value=>['system','light','dark'].includes(value);
function readPreference(){try{const value=localStorage.getItem(key);return valid(value)?value:'system'}catch{return 'system'}}
let preference=readPreference();
function apply(){
  const theme=preference==='system'?(media.matches?'dark':'light'):preference;
  document.documentElement.dataset.theme=theme;
  document.documentElement.dataset.themePreference=preference;
  document.documentElement.style.colorScheme=theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content',theme==='dark'?'#101b16':'#f5f1e5');
  document.dispatchEvent(new CustomEvent('village:theme',{detail:{preference,theme}}));
}
export const getThemePreference=()=>preference;
export function setThemePreference(value){
  if(!valid(value))return false;
  preference=value;let saved=true;
  try{localStorage.setItem(key,value)}catch{saved=false}
  apply();return saved;
}
media.addEventListener('change',apply);
addEventListener('storage',event=>{if(event.key===key||event.key===null){preference=readPreference();apply()}});
apply();
