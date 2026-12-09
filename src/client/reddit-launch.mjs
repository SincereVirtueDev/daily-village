import {requestExpandedMode} from '@devvit/web/client';

export function openView(event,entry){
  requestExpandedMode(event,entry,{title:'Daily Village'});
}
