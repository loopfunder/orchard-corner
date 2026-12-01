// Runs from the trusted event-base checkout, after receipt verification.
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readBaseJson, loadProject, finish, safeText, decodeUtf8, readBoundedFile } from './lib/common.mjs';
import { verifyReceipt } from './receipt.mjs';
import { runTemplateCheck } from './template-check.mjs';

const out = process.argv[2], stage = 'balcony';
try {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const project = loadProject(join(root,'desk/project.json'));
  const gate = readBaseJson(join(out,'gate.json'));
  const id = verifyReceipt({out,project,gate});
  let verdict;
  if (gate.kind === 'remove') {
    verdict = {accepted:true,stage,item_id:id,summary:'Checked project removal.'};
  } else {
    const data = decodeUtf8(readBoundedFile(join(out,gate.file),gate.bytes,{nonExecutable:true}));
    if (data.reason) throw Error(data.reason);
    verdict = runTemplateCheck({text:data.text,itemId:id});
  }
  process.exitCode = finish(out,verdict);
} catch (error) {
  process.exitCode = finish(out,{accepted:false,stage,reason:safeText(error.message)});
}
