// Explicit provider rehearsal: a new short-lived QA room, synthetic video, two fresh browsers' contexts.
// Uses no company accounts, existing rooms, camera, microphone or enrollment records.
const {randomUUID}=require('node:crypto');
const http=require('node:http');
const path=require('node:path');
const {chromium}=require('playwright');
require('@next/env').loadEnvConfig(process.cwd());
const {getRoomServiceClient,getLiveKitConfig,createLiveKitToken}=require('../src/utils/livekit.ts');

async function main(){
  const service=getRoomServiceClient(),name=`greenwork-qa-${randomUUID()}`;
  const server=http.createServer((_req,res)=>{res.writeHead(200,{'Content-Type':'text/html'});res.end('<!doctype html><html lang="en"><title>Disposable media check</title><body></body></html>');});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser,created=false,stage='room creation',timer;
  try {
    await service.createRoom({name,emptyTimeout:60,maxParticipants:2});created=true;
    browser=await chromium.launch({executablePath:chromium.executablePath(),args:['--autoplay-policy=no-user-gesture-required']});
    const ws=getLiveKitConfig().wsUrl,script=path.join(path.dirname(require.resolve('livekit-client')),'livekit-client.umd.js');
    async function participant(host){
      const ctx=await browser.newContext();const p=await ctx.newPage();await p.goto(`http://127.0.0.1:${server.address().port}`);await p.addScriptTag({path:script});
      const token=await createLiveKitToken({roomName:name,identity:randomUUID(),name:host?'QA instructor':'QA viewer',canPublish:host,roomAdmin:host,ttlSeconds:120});
      await p.evaluate(async({ws,token})=>{
        const lk=window.LivekitClient,room=window.qaRoom=new lk.Room({adaptiveStream:false,dynacast:false});
        room.on(lk.RoomEvent.TrackSubscribed,track=>{if(track.kind==='video'){const video=track.attach();video.autoplay=true;video.muted=true;document.body.append(video);}});
        room.on(lk.RoomEvent.DataReceived,bytes=>window.qaSignal=new TextDecoder().decode(bytes));
        await room.connect(ws,token,{maxRetries:0,websocketTimeout:10000,peerConnectionTimeout:15000});
      },{ws,token});return p;
    }
    await Promise.race([(async()=>{
      stage='instructor connection';const host=await participant(true);stage='viewer connection';const viewer=await participant(false);
      stage='synthetic video delivery';await host.evaluate(async()=>{const c=document.createElement('canvas');c.width=160;c.height=90;const g=c.getContext('2d');let i=0;const draw=()=>{g.fillStyle=i++%2?'#24543d':'#e8c494';g.fillRect(0,0,160,90);};draw();setInterval(draw,200);await window.qaRoom.localParticipant.publishTrack(c.captureStream(5).getVideoTracks()[0],{name:'QA colour card',source:window.LivekitClient.Track.Source.Camera});});
      await viewer.waitForFunction(()=>document.querySelector('video')?.videoWidth>0,null,{timeout:18000});
      stage='student data message';await viewer.evaluate(()=>window.qaRoom.localParticipant.publishData(new TextEncoder().encode('qa-hand-raised'),{reliable:true}));
      await host.waitForFunction(()=>window.qaSignal==='qa-hand-raised',null,{timeout:8000});
      await Promise.all([host,viewer].map(p=>p.evaluate(()=>window.qaRoom.disconnect())));
      console.log('PASS: two clients connected; viewer decoded synthetic instructor video; instructor received student data.');
    })(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Deadline')),60_000);})]);
  } catch(e){throw Error(`Live classroom rehearsal did not complete at ${stage} (${e.name}).`);}
  finally{clearTimeout(timer);try{await browser?.close();}finally{server.close();if(created){await service.deleteRoom(name);console.log('Disposable QA room removed.');}}}
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
