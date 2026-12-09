// Shared result/account cards reuse the original countryside building artwork.
const artwork={'Village builder':'home','Bamboo neighbors':'tree','Careful builder':'farm'};
export function renderAwards(container,awards,tr,emptyMessage=''){
  container.replaceChildren();
  if(!awards.length){
    if(emptyMessage){const item=document.createElement('li');item.className='empty-state';item.textContent=tr(emptyMessage);container.append(item)}
    return;
  }
  for(const label of awards){
    const item=document.createElement('li'),name=document.createElement('span');
    if(artwork[label]){
      const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),use=document.createElementNS(svg.namespaceURI,'use');
      svg.setAttribute('viewBox','0 0 64 64');svg.setAttribute('aria-hidden','true');use.setAttribute('href',`#art-${artwork[label]}`);svg.append(use);item.append(svg);
    }
    name.textContent=tr(label);item.append(name);container.append(item);
  }
}
