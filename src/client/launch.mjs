const $=id=>document.getElementById(id);
const key='daily-village:language:v1';
let language='en',failed=false;
try{language=localStorage.getItem(key)==='vi'?'vi':'en'}catch{}
const localPreview=['localhost','127.0.0.1'].includes(location.hostname)&&!globalThis.devvit;
function render(){
  const vi=language==='vi';document.documentElement.lang=language;
  $('launchLanguage').textContent=vi?'EN':'VI';
  $('launchLanguage').lang=vi?'en':'vi';
  $('launchLanguage').setAttribute('aria-label',vi?'Switch language to English':'Switch language to Vietnamese');
  $('launchEyebrow').textContent=vi?'MỖI NGÀY MỘT NGÔI LÀNG NHỎ':'ONE LITTLE VILLAGE, EVERY DAY';
  $('launchDescription').textContent=vi?'Nối nhà với đường, tưới ruộng lúa và xây một làng quê ấm áp.':'Connect houses, water rice fields, and grow a cozy countryside.';
  $('launchPlay').textContent=vi?'Chơi thử thách ngày ↗':'Play daily village ↗';
  $('launchPolicy').textContent=vi?'Quyền riêng tư, điều kiện và hỗ trợ':'Privacy, terms & support';
  $('launchHint').textContent=vi?'Mở toàn bộ trò chơi · Mục tiêu 2–5 phút · Chơi thử không cần đăng nhập':'Opens the full game · 2–5 minute target · Practice without signing in';
  $('launchStatus').textContent=failed?(vi?'Không thể mở trò chơi. Hãy tải lại bài đăng và thử lại.':'Could not open the game. Reload this post and try again.'):
    localPreview?(vi?'Bản xem thử cục bộ — API Reddit được mô phỏng.':'Local preview — Reddit APIs are mocked.'):'';
}
$('launchLanguage').addEventListener('click',()=>{
  language=language==='en'?'vi':'en';try{localStorage.setItem(key,language)}catch{}render();
});
render();
try{
  // Load the official bridge before enabling Play so expansion remains synchronous
  // in the trusted click handler. Standalone preview never imports the Reddit SDK.
  const bridge=localPreview?null:await import('./reddit-launch.mjs');
  for(const [button,entry] of [['launchPlay','game'],['launchPolicy','policy']]){
    $(button).addEventListener('click',event=>{
      try{
        if(localPreview)location.assign(`/${entry}.html`);
        else bridge.openView(event,entry);
      }catch{failed=true;render()}
    });
    $(button).disabled=false;
  }
}catch{failed=true;render()}
