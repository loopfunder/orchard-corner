import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {runTemplateCheck} from './desk-check/template-check.mjs';
const slot='parts/orchard-balcony.json';let part=null;
if(existsSync(slot)){const text=readFileSync(slot,'utf8');runTemplateCheck({text,itemId:'orchard-balcony'});part=JSON.parse(text);}
writeFileSync('parts/catalog.json',JSON.stringify({balcony:part})+'\n');
