const limits={width_m:[3.55,3.75],projection_m:[.78,1.02],rail_height_m:[.85,1.02],front_pickets:[14,22],side_pickets:[3,6],deck_bars:[21,35]};
export function validate(d){
  if(!d||typeof d!=='object'||Object.keys(d).length!==8||d.slot!=='orchard-balcony'||d.finish!=='blackened-iron') throw Error('Use the eight fields for the orchard-balcony slot and blackened-iron finish.');
  for(const [key,[lo,hi]] of Object.entries(limits)){
    const v=d[key];
    if(!Number.isFinite(v)||v<lo||v>hi||(!key.endsWith('_m')&&!Number.isInteger(v)))throw Error(key+' must be within '+lo+'–'+hi+(!key.endsWith('_m')?' and an integer':' metres'));
  }
  return d;
}
