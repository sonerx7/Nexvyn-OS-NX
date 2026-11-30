import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const strings=JSON.parse(readFileSync(new URL('../../Store/Apps/media/nex-ip-tv/source/lang/en.json',import.meta.url)));
let serial=0;
async function harness(saved={}) {
 const values=structuredClone({setupComplete:true,...saved}), requests=[], players=[], calls=[], labels=[];
 let click='', fields={}, mode=0, remember=false, content=0;
 globalThis.TR=k=>{assert.ok(k in strings,'translation '+k);return strings[k];};
 globalThis.theme={bg:0,text:0};
 globalThis.gfx=Object.fromEntries(['clip','unclip','clear','color','rect','text','wrap'].map(k=>[k,(...args)=>{if(k==='wrap')labels.push(args[0]);}]));
 globalThis.gfx.image=()=>null;
 globalThis.gfx.icon=()=>{};
 globalThis.gfx.gradient=()=>{};
 globalThis.gfx.imageUrl=(url)=>{calls.push(['image',url]);return null;};
 globalThis.store={get:(k,d)=>values[k]??d,set:(k,v)=>{values[k]=structuredClone(v);}};
 globalThis.fs={read:()=> '#EXTM3U\n#EXTINF:-1 tvg-logo="https://tv.test/logo.png",Local channel\nhttps://tv.test/live.m3u8'};
 globalThis.net={request:(o,cb)=>{requests.push({o,cb});return requests.length;},cancel:id=>calls.push(['cancel',id])};
 globalThis.media={open:(url,opts)=>{players.push({url,opts});return players.length;},close:id=>calls.push(['close',id]),pause:id=>calls.push(['pause',id]),play:id=>calls.push(['play',id]),draw:()=>{},set:()=>{},seek:()=>{},info:()=>({state:'playing'})};
 function clicked(label){labels.push(label);if(click===label){click='';return true;}return false;}
 globalThis.ui={button:clicked,iconButton:()=>false,beginScroll:()=>[0,0],endScroll:()=>{},textfield:(id,text)=>fields[id]??text,segmented:(_id,_items,selected)=>_id==='mode'?mode:_id==='content'?content:selected,dropdown:(_id,_items,v)=>v,checkbox:(_label,v)=>_label===strings.save?remember:v,slider:(_id,v)=>v,openFile:cb=>cb('picked.m3u')};
 const app=(await import('../../Store/Apps/media/nex-ip-tv/source/main.js?test='+serial++)).default;
 globalThis.ui.row=clicked;
 globalThis.ui.iconButton=(_icon,_x,_y,_w,_h,_tint,_on,id)=>clicked(id);
 app.load();
 return {app,values,requests,players,calls,labels,content:v=>{content=v;},draw:()=>app.draw(1180,700),click:(v)=>{click=v;app.draw(1180,700);},form:(v,m=0,s=false)=>{fields=v;mode=m;remember=s;},flush:async()=>{for(let i=0;i<12;i++)await Promise.resolve();}};
}
test('first run offers regional browsing and saves when a country opens',async()=>{
 const h=await harness({setupComplete:false});h.draw();
 assert.equal(h.labels.filter(s=>s.includes('##country-')).length,8);
 h.click('日本##country-public-jp');
 assert.equal(h.values.setupComplete,true);
 assert.match(h.requests[0].o.url,/\/countries\/jp\.m3u$/);h.app.close();
});
test('recent streams reopen and temporary sources are not written to history',async()=>{
 const h=await harness();h.click(strings.sample);await h.flush();h.click('Free HLS demo##row-0');h.app.update(1);
 assert.equal(h.values.history[0].sourceId,'sample');assert.ok(!JSON.stringify(h.values.history).includes('https://'));
 h.click(strings.home);h.click('recent-0');await h.flush();assert.equal(h.players.length,2);
 h.click(strings.home);h.click(strings.add);h.form({name:'Private',address:'https://tv.test/live?token=private'},2);h.click(strings.connect);
 await h.flush();h.click('Private##row-0');h.app.update(1);assert.equal(h.values.history.length,1);h.app.close();
});
test('demo opens through media API; focus pauses and close releases it',async()=>{
 const h=await harness();h.click(strings.sample);await h.flush();h.click('Free HLS demo##row-0');
 assert.equal(h.players.length,1);assert.match(h.players[0].url,/test-streams.mux.dev/);
 h.app.focus(false);assert.ok(h.calls.some(c=>c[0]==='pause'));
 h.app.close();assert.ok(h.calls.some(c=>c[0]==='close'));
});
test('credentials are session-only unless explicitly remembered',async()=>{
 for(const save of [false,true]) {
  const h=await harness();h.click(strings.add);h.form({name:'Provider',address:'https://tv.test',username:'u',password:'secret'},1,save);h.click(strings.connect);
  assert.equal(h.values.sources.length,save?1:0);
  assert.equal(JSON.stringify(h.values).includes('secret'),save);
  h.app.suspend();assert.ok(h.calls.some(c=>c[0]==='cancel'));
  h.requests[0].cb({ok:true,data:{user_info:{auth:1,status:'Active'}}});await h.flush();
  assert.equal(h.requests.length,1,'late auth must not start category/list requests');h.app.close();
 }
});
test('imported M3U survives reopen when saved',async()=>{
 let h=await harness();h.click(strings.add);h.form({name:'Local'},0,true);h.click(strings.import);await h.flush();
 assert.equal(h.values.sources[0].type,'file');const saved=h.values;h.app.close();
 h=await harness(saved);h.click('Local##source-'+saved.sources[0].id);await h.flush();h.draw();
 assert.ok(h.calls.some(c=>c[0]==='image'&&c[1]==='https://tv.test/logo.png'));
 h.click('player-start');assert.equal(h.players[0].url,'https://tv.test/live.m3u8');h.app.close();
});
test('network failures stay recoverable and never expose credentials',async()=>{
 const h=await harness();h.click(strings.add);h.form({address:'https://tv.test/list?password=secret'});h.click(strings.connect);
 h.requests[0].cb({ok:false,status:403,error:'https://tv.test/?password=secret'});await h.flush();h.draw();
 assert.ok(!h.labels.join(' ').includes('secret'));h.click(strings.refresh);assert.equal(h.requests.length,2);h.app.close();
});
test('eight locales render home and form at minimum size',async()=>{
 const h=await harness();
 for(const lang of ['en','tr','de','es','fr','ja','ko','zh']) {
  const dict=JSON.parse(readFileSync(new URL('../../Store/Apps/media/nex-ip-tv/source/lang/'+lang+'.json',import.meta.url)));
  globalThis.TR=k=>{assert.ok(dict[k]);return dict[k];};h.app.draw(920,620);
  h.click(dict.add);h.app.draw(920,620);h.click(dict.home);
 }
 h.app.close();
});
test('player buttons have separate IDs and expanded playback errors remain visible',async()=>{
 const h=await harness();h.click(strings.sample);await h.flush();h.click('Free HLS demo##row-0');h.labels.length=0;h.draw();
 assert.equal(h.labels.filter(s=>s===strings.previous).length,1);
 assert.ok(h.labels.includes('player-previous'));
 h.click('player-expand');globalThis.media.info=()=>({state:'failed'});h.app.update(1);h.labels.length=0;h.draw();
 assert.ok(h.labels.includes(strings.playback));h.app.close();
});
test('Xtream live, films and series load and episodes play',async()=>{
 const h=await harness();h.click(strings.add);h.form({name:'TV',address:'https://tv.test',username:'u',password:'p'},1);h.click(strings.connect);
 async function answer(data){h.requests.at(-1).cb({ok:true,data});await h.flush();}
 for(let mode=0;mode<3;mode++){
  if(mode){h.content(mode);h.draw();}
  await answer({user_info:{auth:1,status:'Active'}});await answer([{category_id:1,category_name:'Category'}]);
  await answer(mode===2?[{series_id:9,name:'Show',category_id:1}]:[{stream_id:7,name:'Title',category_id:1}]);
  if(mode===2){h.click('Show##row-0');await answer({episodes:{1:[{id:88,title:'Episode',episode_num:1}]}});h.click('Episode##row-0');}
  else h.click('Title##row-0');
 }
 assert.deepEqual(h.players.map(p=>new URL(p.url).pathname),['/live/u/p/7.m3u8','/movie/u/p/7.mp4','/series/u/p/88.mp4']);h.app.close();
});
