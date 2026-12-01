import {validate} from '../../viewer/balcony.mjs';
import {parseStrictJson} from './lib/strict-json.mjs';
export function runTemplateCheck({text,itemId}){
  if(itemId!=='orchard-balcony')throw Error('Unknown balcony slot');
  validate(parseStrictJson(text,{maxDepth:2,maxLength:4096}));
  return {accepted:true,stage:'balcony',item_id:itemId,summary:'Dimensions, railing counts, deck bars and finish fit the Orchard attachment.'};
}
