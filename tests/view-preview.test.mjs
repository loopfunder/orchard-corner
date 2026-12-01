import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {previewItem} from '../viewer/preview.mjs';

test('file and proposal previews retain the verified original mount after removal and route new bytes to the replacement',async()=>{
  const text='{"slot":"fixture"}\n';
  const archive={sha256:createHash('sha256').update(text).digest('hex'),anchor:{name:'archive',at:[1,2,3]},envelope:{min:[0,0,0],max:[1,2,3]}};
  const replacement={name:'replacement',at:[1,2,4]}, envelope={min:[0,0,1],max:[1,2,4]};
  for (const anchor of [archive.anchor,replacement]) {
    const item={item_id:'fixture',archivedMount:archive,spec:{family:'legacy-balcony',anchor,
      envelope:anchor===replacement ? envelope : archive.envelope,replacement_anchor:replacement,replacement_envelope:envelope}};
    const original=await previewItem(item,text), resubmitted=await previewItem(item,text.trim());
    assert.deepEqual(original.spec.anchor,archive.anchor);
    assert.deepEqual(original.spec.envelope,archive.envelope);
    assert.deepEqual(resubmitted.spec.anchor,replacement);
    assert.deepEqual(resubmitted.spec.envelope,envelope);
    assert.deepEqual(item.spec.anchor,anchor);
  }
});
