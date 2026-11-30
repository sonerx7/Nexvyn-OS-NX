import {parseM3U, httpURL, provider, apiURL, mapStreams, episodes, MAX_TEXT} from './core.js';

let sources = [], source = null, rows = [], visible = [], groups = [], favourites = [];
let screen = 'home', kind = 'live', search = '', group = 0, onlyFav = false, page = 0;
let status = 'ready', busy = false, active = true, generation = 0, requests = new Set();
let player = null, playing = null, full = false, volume = 0.8, elapsed = 0, info = {};
let form = {mode:0, name:'', url:'', username:'', password:'', save:false};
let previousSeries = null;
let artwork = null;
let backdrop = null;
let firstRun = false;
let regionIndex = 0;
let muted = false;
let history = [];
let recorded = null;
const SAMPLE = 'https://test-streams.mux.dev/x36xhzz/url_6/193039199_mp4_h264_aac_hq_7.m3u8';
const publicSources = [
    {id:'public-tr', title:'publicTR', type:'m3u', url:'https://iptv-org.github.io/iptv/countries/tr.m3u'},
    {id:'public-news', title:'publicNews', type:'m3u', url:'https://iptv-org.github.io/iptv/categories/news.m3u'},
    {id:'sample', title:'sample', type:'direct', url:SAMPLE}
];
const countrySources = [
    ['tr','Türkiye'], ['us','United States'], ['uk','United Kingdom'], ['de','Deutschland'],
    ['fr','France'], ['es','España'], ['it','Italia'], ['nl','Nederland'],
    ['ca','Canada'], ['au','Australia'], ['br','Brasil'], ['mx','México'],
    ['ar','Argentina'], ['jp','日本'], ['kr','대한민국'], ['in','India'],
    ['pk','Pakistan'], ['sa','Saudi Arabia'], ['ae','United Arab Emirates'], ['za','South Africa'],
    ['gr','Ελλάδα'], ['pt','Portugal'], ['id','Indonesia'], ['pl','Polska']
].map(([code,name])=>({id:'public-'+code,name,type:'m3u',url:'https://iptv-org.github.io/iptv/countries/'+code+'.m3u'}));
const allSources = () => [publicSources[2], publicSources[1], ...countrySources, ...sources];
const regions = [
    ['featuredCountries',['tr','us','uk','de','fr','es','jp','br']],
    ['europe',['tr','uk','de','fr','es','it','nl','gr','pt','pl']],
    ['americas',['us','ca','br','mx','ar']],
    ['asiaPacific',['au','jp','kr','in','pk','id']],
    ['moreRegions',['sa','ae','za']]
];
const sourceLabel = s => s.title ? TR(s.title) : s.name;
const ERROR_KEYS = new Set(['url','credentials','empty','limit','localHLS','response','network','auth','file','playback','storage']);
function error(e) { status = ERROR_KEYS.has(e && e.message) ? e.message : 'network'; }
function persist() {
    try { store.set('sources', sources.filter(s => s.saved)); store.set('favourites', favourites); store.set('volume',volume); }
    catch (_) { status = 'storage'; }
}
function cancel() {
    generation++;
    for (const id of requests) net.cancel(id);
    requests.clear(); busy = false;
}
function stopPlayer() {
    if (player !== null) { media.close(player); player = null; }
    playing = null; full = false; info = {}; recorded = null;
}
// Credentials and URLs are never displayed in errors or logged.
function request(url, token, json = false) {
    return new Promise((resolve, reject) => {
        let id;
        id = net.request({url, method:'GET', timeout:25, maxBytes:MAX_TEXT, redirects:false,
            ...(json ? {responseType:'json'} : {})}, res => {
            requests.delete(id);
            if (!active || token !== generation) { resolve(null); return; }
            if (!res || !res.ok) { reject(new Error(res && [401,403].includes(res.status) ? 'auth' : 'network')); return; }
            resolve(json ? res.data : res.body);
        });
        requests.add(id);
    });
}
function favKey(row) { return source.id + ':' + (row.id || row.name) + ':' + row.kind; }
function filter() {
    const needle = search.toLowerCase();
    visible = rows.filter(r => (!group || r.group === groups[group-1]) && (!onlyFav || favourites.includes(favKey(r))) && r.name.toLowerCase().includes(needle));
    page = 0;
}
function setRows(next) {
    rows = next; groups = [...new Set(rows.map(r => r.group).filter(Boolean))].sort();
    group = 0; search = ''; previousSeries = null; filter();
}
async function loadSource(s, nextKind = 'live', resumeKey = '') {
    cancel(); stopPlayer(); source = s; kind = nextKind; screen = 'browse';
    rows = []; visible = []; groups = []; group = 0; page = 0; previousSeries = null;
    status = 'loading'; busy = true; const token = generation;
    try {
        let next;
        if (s.type === 'xtream') {
            const auth = await request(apiURL(s.account), token, true);
            if (token !== generation || !active) return;
            if (!auth || !auth.user_info || Number(auth.user_info.auth) !== 1 || (auth.user_info.status && auth.user_info.status !== 'Active')) throw new Error('auth');
            const action = {live:'get_live_streams',vod:'get_vod_streams',series:'get_series'}[kind];
            // Category failures need not make otherwise playable streams unavailable.
            let categories = [];
            try { categories = await request(apiURL(s.account, 'get_' + (kind === 'series' ? 'series' : kind) + '_categories'),token,true); } catch (_) {}
            if (token !== generation || !active) return;
            const data = await request(apiURL(s.account,action),token,true);
            if (token !== generation || !active) return;
            next = mapStreams(data,s.account,kind,categories);
        } else if (s.type === 'direct') next = [{name:sourceLabel(s),url:httpURL(s.url),group:'',id:'',kind:'live'}];
        else {
            const text = s.type === 'file' ? s.text : await request(s.url,token);
            if (token !== generation || !active) return;
            next = parseM3U(text,s.url || '');
        }
        if (token !== generation || !active) return;
        setRows(next); status = next.length ? 'ready' : 'empty';
        if (resumeKey) {
            const match = next.find(row => favKey(row) === resumeKey);
            if (match) openRow(match);
            else status = 'empty';
        }
    } catch (e) { if (token === generation && active) error(e); }
    finally { if (token === generation) busy = false; }
}
async function openRow(row) {
    if (row.seriesId) {
        cancel(); busy = true; status = 'loading'; const token = generation;
        try {
            const data = await request(apiURL(source.account,'get_series_info',{series_id:row.seriesId}),token,true);
            if (token !== generation || !active) return;
            const old = rows; setRows(episodes(data,source.account)); previousSeries = old;
            status = rows.length ? 'ready' : 'empty';
        } catch (e) { if (token === generation && active) error(e); }
        finally { if (token === generation) busy = false; }
        return;
    }
    stopPlayer();
    try {
        player = media.open(httpURL(row.url),{autoplay:true,volume,muted});
        if (player === null || player === undefined || player < 0) { player = null; throw new Error('playback'); }
        playing = row; status = 'opening';
    } catch (_) { status = 'playback'; }
}
function addSource(s) {
    if (sources.length >= 32) { status = 'limit'; return; }
    s.id = String(Date.now()) + '-' + String(Math.random()).slice(2,8);
    sources.push(s); completeSetup(); persist(); form.password = ''; form.url = ''; form.username = '';
    loadSource(s);
}
function connect() {
    try {
        const s = {name:form.name.trim() || TR('sourceName'),saved:form.save};
        if (form.mode === 1) { s.type = 'xtream'; s.account = provider(form.url,form.username,form.password); }
        else { s.type = form.mode === 2 ? 'direct' : 'm3u'; s.url = httpURL(form.url); }
        addSource(s);
    } catch (e) { error(e); }
}
function importFile() {
    const token = generation;
    ui.openFile(path => {
        if (!path || !active || token !== generation) return;
        try {
            const text = fs.read(path);
            if (typeof text !== 'string') throw new Error('file');
            parseM3U(text);
            addSource({name:form.name.trim() || TR('imported'),type:'file',text,saved:form.save});
        } catch (e) { error(e); }
    },['.m3u','.m3u8'],TR('import'));
}
function home() { cancel(); stopPlayer(); screen = firstRun ? 'setup' : 'home'; status = 'ready'; }
function completeSetup() {
    firstRun=false;
    try { store.set('setupComplete',true); } catch (_) { status='storage'; }
}
function rememberPlayback() {
    if (!playing || recorded === playing || previousSeries) return;
    recorded = playing;
    const key = favKey(playing);
    history = [{ key, sourceId:source.id, kind, name:playing.name }, ...history.filter(item=>item.key!==key)].slice(0,12);
    saveHistory();
}
function saveHistory() {
    const savedIds = new Set(allSources().filter(s=>s.id.startsWith('public-') || s.id==='sample' || s.saved).map(s=>s.id));
    try { store.set('history',history.filter(item=>savedIds.has(item.sourceId))); }
    catch (_) { status = 'storage'; }
}
function fitImage(image,x,y,w,h,cover=false) {
    if(!image || !image.width || !image.height) return false;
    const scale=(cover?Math.max:Math.min)(w/image.width,h/image.height);
    const iw=image.width*scale, ih=image.height*scale;
    if(cover) gfx.clip(x,y,w,h);
    gfx.draw(image,x+(w-iw)/2,y+(h-ih)/2,iw,ih);
    if(cover) gfx.unclip();
    return true;
}
function palette() {
    return theme.dark ? {canvas:'#161719', rail:'#1d1f22', rule:'#35383d', ink:'#f4f4f5', soft:'#a0a4ad', accent:'#a0ccff', selected:'#27364a'}
        : {canvas:'#fbfaf8', rail:'#f2f1ee', rule:'#dedbd5', ink:'#141618', soft:'#555d66', accent:'#0057a8', selected:'#e1edfc'};
}
function paintedText(value,x,y,size,ink,font='sans') {
    gfx.color(ink); gfx.text(value,x,y,size,font);
}
function channelRow(id,name,detail,x,y,w,selected=false,logo='') {
    const c=palette();
    const clicked = ui.row(id,x,y,w,53,selected);
    if(selected) { panel(x,y+7,3,38,c.accent,2); }
    panel(x+8,y+6,48,40,logo?'#f8f8f8':c.selected,8);
    const thumbnail=logo ? gfx.imageUrl(logo,112) : null;
    if(!fitImage(thumbnail,x+10,y+10,42,32)) {
        gfx.icon('live_tv',x+32,y+26,20,c.accent);
    }
    label(name,x+66,y+(detail?6:16),w-72,16);
    if(detail) label(detail,x+66,y+28,w-72,12,theme.text2 ?? theme.text);
    return clicked;
}
function label(text,x,y,w,size=16,color=theme.text) {
    gfx.clip(x,y,w,size*2); gfx.color(color); gfx.text(text,x,y,size,'medium','left',w); gfx.unclip();
}
function message(x,y,w) { gfx.color(theme.text); gfx.wrap(TR(status),x,y,w,14); }
function panel(x,y,w,h,fill=theme.window ?? theme.bg,r=14) {
    gfx.color(fill); gfx.rect(x,y,w,h,r);
}
function openForm() { screen='add'; status='ready'; }
function drawSetup(w,h) {
    const c=palette(), left=Math.round(w*.55), artX=left+28, artW=w-artX-28;
    const titleY=78, listY=224, footerY=h-58;
    paintedText(TR('setupTitle'),32,titleY,32,c.ink,'bold');
    gfx.color(c.soft); gfx.wrap(TR('setupIntro'),33,titleY+46,left-65,16);
    regionIndex=ui.segmented('setup-regions',regions.map(([key])=>TR(key)),regionIndex,32,166,left-61,40);
    const codes=regions[regionIndex][1];
    const [scroll]=ui.beginScroll('setup-countries',32,listY,left-61,footerY-listY-14,codes.length*48);
    for(let i=Math.max(0,Math.floor(scroll/48));i<Math.min(codes.length,Math.ceil((scroll+footerY-listY)/48));i++) {
        const s=countrySources.find(item=>item.id==='public-'+codes[i]), width=left-61, y=i*48;
        if(ui.row(s.name+'##country-'+s.id,0,y,width,47,false)) {completeSetup();loadSource(s);}
        const code=codes[i].toUpperCase();
        label(code,10,y+14,36,13,c.accent);
        label(s.name,58,y+11,width-106,17,c.ink);
        gfx.icon('chevron_right',width-16,y+23,20,c.soft);
        panel(0,y+47,width,1,c.rule,0);
    }
    ui.endScroll();
    button('later',32,footerY,164,()=>{completeSetup();home();},'plain');
    button('sample',199,footerY,170,()=>{completeSetup();loadSource(publicSources[2]);},'plain');

    panel(left,72,1,h-94,c.rule,0);
    const artH=Math.min(382,h-246);
    if(!fitImage(backdrop,artX,78,artW,artH,true))panel(artX,78,artW,artH,c.rail,8);
    label(TR('ownSource'),artX,artH+95,artW,23,c.ink);
    gfx.color(c.soft); gfx.wrap(TR('ownHint'),artX,artH+131,artW,15);
    button('add',artX,footerY,Math.min(230,artW),openForm,'primary');
}
function button(key,x,y,w,fn,style='default',enabled=true,id='') {
    if (ui.button(TR(key)+(id?'##'+id:''),x,y,w,42,style,undefined,enabled)) fn();
}
function drawHome(w,h) {
    const c=palette(), width=w-64, right=Math.floor(width*.55), left=right-20, rightW=width-right;
    const contentH=Math.max(h-82, 292+Math.max(sources.length,history.length)*53);
    const [sy] = ui.beginScroll('home',32,68,width,h-82,contentH);
    paintedText(TR('welcome'),0,16,32,c.ink,'bold');
    gfx.color(c.soft); gfx.wrap(TR('intro'),0,66,left-20,16);
    button('add',0,112,Math.min(250,left),openForm,'primary');
    label(TR('live'),right,18,rightW,20,c.ink);
    for(let i=0;i<publicSources.length;i++) {
        const s=publicSources[i];
        if(ui.button(TR(s.title),right,50+i*39,rightW,36,'plain')) loadSource(s);
    }
    panel(0,192,width,1,c.rule,0);
    label(TR('sources'),0,213,left,22,c.ink);
    label(TR('recent'),right,213,rightW,22,c.ink);
    if(!sources.length) label(TR('noSources'),0,260,left,15,c.soft);
    if(!history.length) label(TR('noRecent'),right,260,rightW,15,c.soft);
    const first = Math.max(0,Math.floor((sy-252)/52));
    const last = Math.min(sources.length,Math.ceil((sy+h-252)/52));
    for (let i=first;i<last;i++) {
        const s=sources[i], y=252+i*52;
        if(channelRow(s.name+'##source-'+s.id,s.name,'',13,y,left-145)) loadSource(s);
        if (ui.button(TR('remove')+'##remove-'+s.id,left-117,y+3,103,42,'destructive')) {
            sources.splice(i,1); favourites=favourites.filter(f=>!f.startsWith(s.id+':'));
            history=history.filter(item=>item.sourceId!==s.id); saveHistory(); persist(); break;
        }
    }
    const available = allSources();
    for(let i=first;i<Math.min(history.length,Math.ceil((sy+h-252)/52));i++) {
        const item=history[i], saved=available.find(s=>s.id===item.sourceId);
        if(saved && channelRow('recent-'+i,item.name,sourceLabel(saved),right+13,252+i*52,rightW-26)) loadSource(saved,item.kind,item.key);
    }
    ui.endScroll();
}
function drawForm(w,h) {
    const c=palette(), total=w-48, width=Math.round(total*0.64)-40, side=width+72;
    ui.beginScroll('form',20,68,total,h-82,480);
    panel(side-20,10,1,390,c.rule,0);
    paintedText(TR('add'),20,7,31,c.ink,'bold');
    form.mode=ui.segmented('mode',[TR('m3u'),TR('xtream'),TR('direct')],form.mode,20,58,width,42);
    label(TR('name'),20,118,width); form.name=ui.textfield('name',form.name,20,142,width,42,TR('sourceName'));
    label(TR(form.mode===1?'server':'address'),20,200,width);
    form.url=ui.textfield('address',form.url,20,224,width,42,'https://');
    if(form.mode===1) {
        const half=(width-14)/2;
        label(TR('username'),20,282,half); form.username=ui.textfield('username',form.username,20,306,half,42,TR('username'));
        label(TR('password'),34+half,282,half); form.password=ui.textfield('password',form.password,34+half,306,half,42,TR('password'),'password');
    }
    gfx.icon('lock_outline',side+17,37,28,c.accent);
    form.save=ui.checkbox(TR('save'),form.save,side,75);
    gfx.color(c.soft); gfx.wrap(TR('privacy'),side,116,total-side-18,15);
    const actionY=form.mode===1?372:290;
    button('connect',20,actionY,Math.min(200,width/2),connect,'primary');
    if(form.mode===0) button('import',234,actionY,width-214,importFile);
    if(status!=='ready') message(20,actionY+55,width);
    ui.endScroll();
}
function toggleFavourite(row) {
    const key=favKey(row), idx=favourites.indexOf(key);
    if(idx>=0) favourites.splice(idx,1); else if(favourites.length<2000) favourites.push(key);
    persist(); filter();
}
function drawPlayer(x,y,w,h) {
    panel(x,y,w,h,'#070809',0);
    if(player!==null) media.draw(player,x,y,w,h,'contain');
    if(player===null || info.state==='failed' || status==='opening' || status==='loading') {
        gfx.gradient(x,y,w,h,'#191c20','#070809');
        const mid=y+h/2;
        const playable=player===null && !busy && visible.some(row=>row.url);
        if(playable) {
            panel(x+w/2-30,mid-62,60,60,'#faf9f7',30);
            if(ui.iconButton('play_arrow',x+w/2-30,mid-62,60,60,'#101114',false,'player-start')) {
                openRow(visible.find(row=>row.url));
            }
        } else {
            gfx.icon(info.state==='failed'?'error_outline':busy || player!==null?'hourglass_empty':'live_tv',x+w/2,mid-28,39,'#e7f6ff');
        }
        const key=player===null?(status==='ready'?'choose':status):status;
        gfx.color('#d7dadf'); gfx.wrap(TR(key),x+26,mid+18,w-52,17,'medium','center');
    }
}
function playerIcon(icon,id,x,y,action,on=false) {
    if(ui.iconButton(icon,x,y,43,42,'#f3f3f5',on,id)) action();
}
function controls(x,y,w) {
    if(!playing) return;
    panel(x,y,w,48,'#101114',0);
    playerIcon('skip_previous','player-previous',x+5,y+3,()=>zap(-1));
    const paused=['paused','ended'].includes(info.state);
    playerIcon(paused?'play_arrow':'pause','player-play',x+51,y+3,()=>{if(player!==null) {if(paused) media.play(player); else media.pause(player);}},true);
    playerIcon('skip_next','player-next',x+97,y+3,()=>zap(1));
    playerIcon('stop','player-stop',x+143,y+3,stopPlayer);
    playerIcon(muted?'volume_off':'volume_up','player-mute',x+w-190,y+3,()=>{muted=!muted;if(player!==null)media.set(player,{muted});});
    const v=ui.slider('volume',volume,0,1,x+w-142,y+12,86,0.05);
    if(v!==volume){volume=v;muted=false;if(player!==null)media.set(player,{volume,muted});persist();}
    playerIcon(full?'fullscreen_exit':'fullscreen','player-expand',x+w-49,y+3,()=>{full=!full;});
    if(info.duration>0 && !info.live) {
        const pos=Number(info.position)||0;
        const target=ui.slider('seek',pos,0,info.duration,x+60,y+58,w-120,1);
        const time=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
        label(time(pos),x+6,y+58,46,13,'#e8ebef');
        label(time(info.duration),x+w-51,y+58,46,13,'#e8ebef');
        if(Math.abs(target-pos)>1 && player!==null)media.seek(player,target);
    }
}
function zap(delta) {
    const list=visible.filter(r=>r.url); if(!list.length)return;
    const idx=list.indexOf(playing); openRow(list[(idx+delta+list.length)%list.length]);
}
function drawBrowse(w,h) {
    if(full) {
        panel(0,59,w,h-59,'#070809',0);
        drawPlayer(0,60,w,h-145); controls(0,h-85,w); return;
    }
    const c=palette(), top=60, left=Math.max(285,Math.min(350,Math.floor(w*.29)));
    const x=left+1, right=w-x, listX=16, listW=left-32;
    panel(0,top,left,h-top,c.rail,0);
    panel(left,top,1,h-top,c.rule,0);
    panel(x,top,right,h-top,'#0c0d0f',0);
    let listY=top+51;
    const options=allSources();
    const current=options.findIndex(s=>s.id===source.id);
    if(previousSeries)button('backSeries',listX,top+9,listW,()=>{const old=previousSeries;stopPlayer();setRows(old);status='ready';});
    else {
        const chosen=ui.dropdown('sources',options.map(sourceLabel),current,listX,top+9,listW,38);
        if(chosen!==current && options[chosen]) { loadSource(options[chosen]); return; }
    }
    if(source.type==='xtream') {
        const keys=['live','vod','series'], idx=keys.indexOf(kind);
        const next=ui.segmented('content',keys.map(k=>TR(k)),idx,listX,listY,listW,38);
        if(next!==idx){loadSource(source,keys[next]);return;}
        listY+=46;
    }
    const q=ui.textfield('search',search,listX,listY,listW,40,TR('search'),'search');
    const g=ui.dropdown('group',[TR('all'),...groups],group,listX,listY+47,listW,37);
    const fav=ui.checkbox(TR('favourites'),onlyFav,listX,listY+94);
    if(q!==search||g!==group||fav!==onlyFav){search=q;group=g;onlyFav=fav;filter();}
    panel(listX,listY+114,listW,1,c.rule,0);
    const y=listY+120, perPage=Math.max(1,Math.floor((h-y-62)/55)), pages=Math.max(1,Math.ceil(visible.length/perPage));
    page=Math.min(page,pages-1);
    for(let i=page*perPage;i<Math.min(visible.length,(page+1)*perPage);i++) {
        const row=visible[i], ry=y+(i-page*perPage)*55;
        if(channelRow(row.name+'##row-'+i,row.name,row.group,listX,ry,listW-44,playing===row,row.logo))openRow(row);
        if(ui.iconButton(favourites.includes(favKey(row))?'star':'star_border',listX+listW-40,ry,40,44,undefined,false,'fav-'+i))toggleFavourite(row);
    }
    if(!visible.length) { gfx.color(theme.text2 ?? theme.text); gfx.wrap(TR(busy?'loading':'empty'),listX,y,listW,15); }
    button('previous',listX,h-56,96,()=>{page--;},'plain',page>0);
    label((page+1)+'/'+pages,listX+105,h-42,listW-201,14,c.soft);
    button('next',listX+listW-92,h-56,92,()=>{page++;},'plain',page<pages-1);
    const videoY=top+58, ph=h-videoY-(playing?81:13);
    label(playing?playing.name:sourceLabel(source),x+20,top+15,right-102,24,'#f4f4f5');
    if(rows.length)label(String(visible.length)+' / '+rows.length,w-78,top+21,67,13,'#a5a8b2');
    drawPlayer(x,videoY,right,ph); controls(x+4,videoY+ph,right-8);
}
function pauseWork() { active=false; cancel(); if(player!==null)media.pause(player); if(status==='loading')status='cancelled'; }
export default {
    load() {
        active=true;
        artwork=gfx.image('bundle:/icon.png');
        backdrop=gfx.image('bundle:/studio.jpg');
        const saved=store.get('sources',[]), fav=store.get('favourites',[]), recent=store.get('history',[]);
        sources=Array.isArray(saved)?saved.filter(s=>s&&s.saved&&typeof s.name==='string'&&typeof s.id==='string'&&['xtream','m3u','direct','file'].includes(s.type)).slice(0,32):[];
        favourites=Array.isArray(fav)?fav.filter(v=>typeof v==='string').slice(0,2000):[];
        const validIds=new Set(allSources().map(s=>s.id));
        firstRun=!store.get('setupComplete',false);
        screen=firstRun?'setup':'home';
        history=Array.isArray(recent)?recent.filter(item=>item && validIds.has(item.sourceId) && typeof item.name==='string' && typeof item.key==='string' && ['live','vod','series'].includes(item.kind)).slice(0,12):[];
        volume=Math.max(0,Math.min(1,Number(store.get('volume',0.8))||0));
    },
    update(dt) {
        elapsed+=dt;
        if(player!==null&&elapsed>0.25){
            elapsed=0; info=media.info(player)||{};
            status=info.state==='failed'?'playback':info.buffering?'loading':info.state==='opening'?'opening':'ready';
            if(info.state==='playing' && !info.buffering) rememberPlayback();
        }
    },
    draw(w,h) {
        const c=palette(); gfx.clear(c.canvas); panel(0,59,w,1,c.rule,0);
        if(artwork) gfx.draw(artwork,24,14,30,30);
        label('Nex IP TV',66,18,w-330,22,c.ink);
        if(screen!=='home' && screen!=='setup')button('home',w-256,9,116,home);
        if(screen==='home')button('countries',w-193,9,173,()=>{screen='setup';});
        if(screen==='browse')button(busy?'cancel':'refresh',w-132,9,112,()=>{if(busy){cancel();status='cancelled';}else loadSource(source,kind);});
        if(screen==='setup')drawSetup(w,h); else if(screen==='home')drawHome(w,h); else if(screen==='add')drawForm(w,h); else drawBrowse(w,h);
    },
    suspend:pauseWork,
    resume(){active=true;},
    focus(focused){if(!focused && player!==null)media.pause(player);},
    close(){pauseWork();stopPlayer();form.password='';sources=sources.filter(s=>s.saved);source=null;rows=[];visible=[];},
    autosave:persist
};
