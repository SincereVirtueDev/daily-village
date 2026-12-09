import {translate} from '../../public/locales.mjs';

const key='daily-village:language:v1',button=document.getElementById('policyLanguage');
const nodes=[...document.querySelectorAll('h2,p')].map(node=>[node,node.textContent]);
let language='en';try{language=localStorage.getItem(key)==='vi'?'vi':'en'}catch{}
function render(){
  document.documentElement.lang=language;
  for(const [node,text] of nodes)node.textContent=translate(text,language);
  button.textContent=language==='vi'?'EN':'VI';button.lang=language==='vi'?'en':'vi';
  button.setAttribute('aria-label',language==='vi'?'Switch language to English':'Switch language to Vietnamese');
}
button.addEventListener('click',()=>{
  language=language==='en'?'vi':'en';try{localStorage.setItem(key,language)}catch{}render();
});
render();
