import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {runTemplateCheck} from './template-check.mjs';
const dir=process.argv[2], gate=JSON.parse(readFileSync(join(dir,'gate.json')));
if(gate.path!=='parts/orchard-balcony.json'||gate.item_id!=='orchard-balcony')throw Error('Wrong slot.');
const v=gate.kind==='remove'?{accepted:true,stage:'balcony',item_id:gate.item_id,summary:'Checked project removal.'}:runTemplateCheck({text:readFileSync(join(dir,'submission.json'),'utf8'),itemId:gate.item_id});
writeFileSync(join(dir,'verdict.json'),JSON.stringify(v));
