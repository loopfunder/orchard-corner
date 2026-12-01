// Optional offline-capable capture tool. Serve the published site before running.
import {mkdir,mkdtemp,rename,rm,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {spawn} from 'node:child_process';
import {once} from 'node:events';

if (process.argv.includes('--help')) {
  console.log('node tools/make-replay.mjs [site URL] [output directory]\nDefaults: http://127.0.0.1:8000/ and shots/. Requires Playwright Chromium and ffmpeg.');
  process.exit(0);
}
const url=new URL(process.argv[2] || 'http://127.0.0.1:8000/');
url.searchParams.set('replay','1');
const out=resolve(process.argv[3] || 'shots');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const flags=['--use-gl=angle','--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader'];
if (process.env.SINGLE_PROCESS==='1') flags.push('--single-process','--in-process-gpu','--disable-gpu');
const frames=await mkdtemp(join(tmpdir(),'orchard-frames-'));
let browser;
try {
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:flags});
  const page=await browser.newPage({viewport:{width:1280,height:960},reducedMotion:'reduce'});
  page.setDefaultTimeout(120000);
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>document.querySelector('#replay-panel')?.hidden===false &&
    document.querySelector('#replay-date').textContent.includes('Loading')===false &&
    document.querySelector('canvas').dataset.ready==='true' && document.querySelector('#hotspots button'));
  const max=Number(await page.locator('#scrubber').getAttribute('max'));
  // Render each sampled historical state with the same scrubber as the viewer.
  // Fixed timestamps keep playback independent of the GPU or network speed.
  const duration=Math.min(40,max*.25), intervals=Math.min(max,Math.ceil(duration*24));
  const manifest=[];
  for (let i=0;i<=intervals;i++) {
    const step=intervals ? Math.round(i*max/intervals) : 0;
    await page.locator('#scrubber').evaluate((range,next)=>{
      range.value=String(next);
      range.dispatchEvent(new Event('input'));
      return new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
    },step);
    const name=String(i).padStart(5,'0')+'.jpg';
    await page.screenshot({path:join(frames,name),type:'jpeg',quality:90});
    manifest.push("file '"+name+"'",'duration '+(i===intervals?1.6:duration/intervals+(i===0?.4:0)));
    if (i===intervals) manifest.push("file '"+name+"'");
  }
  await writeFile(join(frames,'frames.txt'),manifest.join('\n')+'\n');
  await mkdir(out,{recursive:true});
  const stage=await mkdtemp(join(out,'.replay-'));
  try {
    const ffmpeg=spawn('ffmpeg',['-loglevel','error','-f','concat','-i',join(frames,'frames.txt'),'-r','24',
      '-c:v','libvpx-vp9','-pix_fmt','yuv420p','-b:v','0','-crf','34',join(stage,'replay.webm')],{stdio:'inherit'});
    const [code]=await once(ffmpeg,'exit');
    if (code!==0) throw Error('Replay encoding failed');
    await page.screenshot({path:join(stage,'replay.jpg'),type:'jpeg',quality:92});
    for (const name of ['replay.webm','replay.jpg']) await rename(join(stage,name),join(out,name));
    console.log('Saved replay.webm and replay.jpg in '+out);
  } finally {await rm(stage,{recursive:true,force:true});}
} finally {
  await browser?.close();
  await rm(frames,{recursive:true,force:true});
}
