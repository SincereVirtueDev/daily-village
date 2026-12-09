// QA oracle: no imports from the implementation, solver, rating or server.
// Explicit costs and coordinate/BFS logic come from the published game rules.
export function inspectVillage(puzzle,board){
  const costs={home:2,farm:2,tree:1,well:2,road:1},adj=i=>Array.from({length:25},(_,j)=>j).filter(j=>Math.abs(i%5-j%5)+Math.abs(Math.floor(i/5)-Math.floor(j/5))===1);
  if(!Array.isArray(board)||board.length!==25)throw Error('25 cells required');
  let spent=0;
  for(let i=0;i<25;i++){
    if(puzzle.base[i]!=='empty'){if(board[i]!==puzzle.base[i])throw Error('Terrain changed')}
    else if(board[i]!=='empty'){if(!Object.hasOwn(costs,board[i]))throw Error('Unknown building');spent+=costs[board[i]]}
  }
  if(spent>puzzle.budget)throw Error('Budget exceeded');
  const road=new Set(),queue=[];
  for(let i=0;i<25;i++)if(puzzle.base[i]==='road'){road.add(i);queue.push(i)}
  while(queue.length){const i=queue.shift();for(const j of adj(i))if(board[j]==='road'&&!road.has(j)){road.add(j);queue.push(j)}}
  const ready={home:0,farm:0,tree:0},issues=[];let points=0,links=0;
  for(let i=0;i<25;i++){
    const tile=board[i],near=adj(i);
    if(tile==='home'){
      if(near.some(j=>road.has(j))){ready.home++;points+=6+2*near.filter(j=>board[j]==='tree').length}
      else issues.push(i);
    }
    if(tile==='farm'){if(near.some(j=>board[j]==='pond'||board[j]==='well')){ready.farm++;points+=5}else issues.push(i)}
    if(tile==='tree'){if(near.some(j=>board[j]==='home')){ready.tree++;points+=3}else issues.push(i)}
    if(['home','farm','tree'].includes(tile))links+=near.filter(j=>j>i&&['home','farm','tree'].includes(board[j])).length;
  }
  return {points,spent,left:puzzle.budget-spent,ready,links,complete:issues.length===0&&Object.entries(puzzle.goals).every(([type,count])=>ready[type]>=count)};
}
