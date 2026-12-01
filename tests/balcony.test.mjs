import test from 'node:test';
import assert from 'node:assert/strict';
test('street view checker accepts a fitted balcony and rejects misplaced or excessive geometry',async()=>{
 const {validate}=await import('../viewer/balcony.mjs').catch(()=>({}));
 assert.equal(typeof validate,'function','Missing balcony validator');
 const design={slot:'orchard-balcony',width_m:3.60,projection_m:.87,rail_height_m:.88,front_pickets:16,side_pickets:3,deck_bars:25,finish:'blackened-iron'};
 assert.doesNotThrow(()=>validate(design));
 for(const overrides of [{width_m:9},{front_pickets:1e30},{side_pickets:3.5},{slot:'elsewhere'},{extra:true}]) assert.throws(()=>validate({...design,...overrides}));
});
