import {evaluate,neighbors} from './engine.mjs';

// These describe this completed board only; they are not account achievements.
export function villageHighlights(challenge,board){
  const result=evaluate(challenge,board);
  if(!result.valid||!result.complete)return [];
  const highlights=['Village builder'];
  if(board.some((tile,i)=>tile==='tree'&&neighbors(i).filter(j=>board[j]==='home').length>=2))highlights.push('Bamboo neighbors');
  if(result.remaining>=1)highlights.push('Careful builder');
  return highlights;
}
