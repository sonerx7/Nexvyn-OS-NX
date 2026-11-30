import {parseM3U, httpURL, provider, apiURL, mapStreams, episodes, MAX_TEXT} from './core.js';

let sources = [], source = null, rows = [], visible = [], groups = [], favourites = [];
let screen = 'home', kind = 'live', search = '', group = 0, onlyFav = false, page = 0;
let status = 'ready', busy = false, active = true, generation = 0, requests = new Set();
let player = null, playing = null, full = false, volume = 0.8, elapsed = 0, info = {};
let form = {mode:0, name:'', url:'', username:'', password:'', save:false};
let previousSeries = null;
let artwork = null;
const SAMPLE = 'https://test-streams.mux.dev/x36xhzz/url_6/193039199_mp4_h264_aac_hq_7.m3u8';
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
    playing = null; full = false; info = {};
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
async function loadSource(s, nextKind = 'live') {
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
        } else if (s.type === 'direct') next = [{name:s.name,url:httpURL(s.url),group:'',id:'',kind:'live'}];
        else {
            const text = s.type === 'file' ? s.text : await request(s.url,token);
            if (token !== generation || !active) return;
            next = parseM3U(text,s.url || '');
        }
        if (token !== generation || !active) return;
        setRows(next); status = next.length ? 'ready' : 'empty';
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
        player = media.open(httpURL(row.url),{autoplay:true,volume});
        if (player === null || player === undefined || player < 0) { player = null; throw new Error('playback'); }
        playing = row; status = 'opening';
    } catch (_) { status = 'playback'; }
}
function addSource(s) {
    if (sources.length >= 32) { status = 'limit'; return; }
    s.id = String(Date.now()) + '-' + String(Math.random()).slice(2,8);
    sources.push(s); persist(); form.password = ''; form.url = ''; form.username = '';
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
function home() { cancel(); stopPlayer(); screen = 'home'; status = 'ready'; }
function label(text,x,y,w,size=16,color=theme.text) {
    gfx.clip(x,y,w,size*2); gfx.color(color); gfx.text(text,x,y,size,'medium','left',w); gfx.unclip();
}
function message(x,y,w) { gfx.color(theme.text); gfx.wrap(TR(status),x,y,w,14); }
function panel(x,y,w,h,fill=theme.window ?? theme.bg,r=14) {
    gfx.color(fill); gfx.rect(x,y,w,h,r);
}
function openForm() { screen='add'; status='ready'; }
function button(key,x,y,w,fn,style='default',enabled=true,id='') {
    if (ui.button(TR(key)+(id?'##'+id:''),x,y,w,42,style,undefined,enabled)) fn();
}
function drawHome(w,h) {
    const width=w-40, col=(width-26)/3;
    const [sy] = ui.beginScroll('home',20,68,width,h-82,Math.max(h-82,360+sources.length*52));
    gfx.color(11,30,44,255); gfx.rect(0,0,width,206,18);
    const artSize=170;
    if(artwork) gfx.draw(artwork,width-artSize-34,18,artSize,artSize);
    gfx.color(51,224,220,255); gfx.rect(24,29,34,4,2);
    label(TR('welcome'),24,48,width-artSize-82,28,'#33e0dc');
    gfx.color(176,203,218,255); gfx.wrap(TR('intro'),24,92,width-artSize-82,16);
    button('add',24,145,220,openForm,'primary');

    label(TR('live'),0,226,width,20);
    button('publicTR',0,260,col,()=>loadSource({id:'public-tr',name:TR('publicTR'),type:'m3u',url:'https://iptv-org.github.io/iptv/countries/tr.m3u'}));
    button('publicNews',col+13,260,col,()=>loadSource({id:'public-news',name:TR('publicNews'),type:'m3u',url:'https://iptv-org.github.io/iptv/categories/news.m3u'}));
    button('sample',2*(col+13),260,col,()=>loadSource({id:'sample',name:TR('sample'),type:'direct',url:SAMPLE}));
    label(TR('sources'),0,326,width,20);
    if (!sources.length) label(TR('noSources'),0,366,width,15,theme.text2 ?? theme.text);
    const first = Math.max(0,Math.floor((sy-360)/52));
    const last = Math.min(sources.length,Math.ceil((sy+h-350)/52));
    for (let i=first;i<last;i++) {
        const s=sources[i], y=360+i*52;
        if (ui.button(s.name+'##source-'+s.id,0,y,width-130,44)) loadSource(s);
        if (ui.button(TR('remove')+'##remove-'+s.id,width-116,y,116,44,'destructive')) {
            sources.splice(i,1); favourites=favourites.filter(f=>!f.startsWith(s.id+':')); persist(); break;
        }
    }
    ui.endScroll();
}
function drawForm(w,h) {
    const total=w-40, width=Math.round(total*0.65)-40, side=width+60;
    ui.beginScroll('form',20,68,total,h-82,480);
    panel(0,0,width+40,470,theme.sidebar ?? theme.bg);
    panel(side,0,total-side,300,theme.sidebar ?? theme.bg);
    label(TR('add'),20,16,width,24);
    form.mode=ui.segmented('mode',[TR('m3u'),TR('xtream'),TR('direct')],form.mode,20,58,width,42);
    label(TR('name'),20,118,width); form.name=ui.textfield('name',form.name,20,142,width,42,TR('sourceName'));
    label(TR(form.mode===1?'server':'address'),20,200,width);
    form.url=ui.textfield('address',form.url,20,224,width,42,'https://');
    if(form.mode===1) {
        const half=(width-14)/2;
        label(TR('username'),20,282,half); form.username=ui.textfield('username',form.username,20,306,half,42,TR('username'));
        label(TR('password'),34+half,282,half); form.password=ui.textfield('password',form.password,34+half,306,half,42,TR('password'),'password');
    }
    form.save=ui.checkbox(TR('save'),form.save,side+18,22);
    gfx.color(theme.text2 ?? theme.text); gfx.wrap(TR('privacy'),side+18,66,total-side-36,15);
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
    gfx.color(16,21,31,255);
    gfx.rect(x,y,w,h,10);
    if(player!==null) media.draw(player,x,y,w,h,'contain');
    else {
        if(artwork) gfx.draw(artwork,x+(w-84)/2,y+h/2-72,84,84);
        gfx.color(205,221,234,255); gfx.wrap(TR('choose'),x+24,y+h/2+26,w-48,17,'medium','center');
    }
}
function controls(x,y,w) {
    if(!playing) return;
    const bw=Math.max(64,(w-32)/5);
    button('previous',x,y,bw,()=>zap(-1),'default',true,'player-previous');
    button(info.state==='paused'?'play':'pause',x+bw+8,y,bw,()=>{ if(player!==null) { if(info.state==='paused') media.play(player); else media.pause(player); }});
    button('next',x+(bw+8)*2,y,bw,()=>zap(1),'default',true,'player-next');
    button('stop',x+(bw+8)*3,y,bw,stopPlayer);
    button(full?'back':'fullscreen',x+(bw+8)*4,y,bw,()=>{full=!full;});
    label(TR('volume'),x,y+48,90,14);
    const v=ui.slider('volume',volume,0,1,x+96,y+50,w-100,0.05);
    if(v!==volume){volume=v;if(player!==null)media.set(player,{volume});persist();}
    if(info.duration>0 && !info.live) {
        const pos=Number(info.position)||0;
        const target=ui.slider('seek',pos,0,info.duration,x,y+80,w,1);
        if(Math.abs(target-pos)>1 && player!==null)media.seek(player,target);
    }
}
function zap(delta) {
    const list=visible.filter(r=>r.url); if(!list.length)return;
    const idx=list.indexOf(playing); openRow(list[(idx+delta+list.length)%list.length]);
}
function drawBrowse(w,h) {
    if(full) {
        drawPlayer(20,70,w-40,h-225); message(24,h-149,w-48); controls(20,h-119,w-40); return;
    }
    const top=70, left=Math.max(285,Math.min(380,Math.floor(w*0.34)));
    const x=left+34, right=w-x-20, listX=33, listW=left-26;
    panel(20,top,left,h-top-16,theme.sidebar ?? theme.bg);
    panel(x,top,right,h-top-16,theme.window ?? theme.bg);
    let listY=top+51;
    label(source.name,listX,top+13,listW-64,17);
    label(String(visible.length),20+left-62,top+16,56,13,theme.text2 ?? theme.text);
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
    const y=listY+126, perPage=Math.max(1,Math.floor((h-y-78)/49)), pages=Math.max(1,Math.ceil(visible.length/perPage));
    page=Math.min(page,pages-1);
    for(let i=page*perPage;i<Math.min(visible.length,(page+1)*perPage);i++) {
        const row=visible[i], ry=y+(i-page*perPage)*49;
        if(ui.button(row.name+'##row-'+i,listX,ry,listW-44,44,playing===row?'primary':'default'))openRow(row);
        if(ui.iconButton(favourites.includes(favKey(row))?'star':'star_border',listX+listW-40,ry,40,44,undefined,false,'fav-'+i))toggleFavourite(row);
    }
    if(!visible.length) { gfx.color(theme.text2 ?? theme.text); gfx.wrap(TR(busy?'loading':'empty'),listX,y,listW,15); }
    button('previous',listX,h-68,96,()=>{page--;},'default',page>0);
    label((page+1)+' / '+pages,listX+107,h-54,listW-205,14);
    button('next',listX+listW-92,h-68,92,()=>{page++;},'default',page<pages-1);
    const playerX=x+13, playerW=right-26;
    const videoY=top+53, ph=Math.min(playerW*9/16,h-videoY-148);
    label(playing?playing.name:source.name,playerX,top+13,playerW,21);
    drawPlayer(playerX,videoY,playerW,ph); controls(playerX,videoY+ph+12,playerW);
    if(status!=='ready') message(playerX,videoY+ph+(playing?116:16),playerW);
    if(previousSeries)button('backSeries',playerX,h-66,Math.min(220,playerW),()=>{const old=previousSeries;stopPlayer();setRows(old);status='ready';});
}
function pauseWork() { active=false; cancel(); if(player!==null)media.pause(player); if(status==='loading')status='cancelled'; }
export default {
    load() {
        active=true;
        artwork=gfx.image('bundle:/icon.png');
        const saved=store.get('sources',[]), fav=store.get('favourites',[]);
        sources=Array.isArray(saved)?saved.filter(s=>s&&s.saved&&typeof s.name==='string'&&typeof s.id==='string'&&['xtream','m3u','direct','file'].includes(s.type)).slice(0,32):[];
        favourites=Array.isArray(fav)?fav.filter(v=>typeof v==='string').slice(0,2000):[];
        volume=Math.max(0,Math.min(1,Number(store.get('volume',0.8))||0));
    },
    update(dt) {
        elapsed+=dt;
        if(player!==null&&elapsed>0.25){elapsed=0;info=media.info(player)||{};status=info.state==='failed'?'playback':info.buffering?'loading':info.state==='opening'?'opening':'ready';}
    },
    draw(w,h) {
        gfx.clear(theme.bg); panel(0,0,w,60,theme.sidebar ?? theme.bg,0);
        if(artwork) gfx.draw(artwork,20,12,36,36);
        label('Nex IP TV',66,17,w-330,24);
        if(screen!=='home')button('home',w-256,9,116,home);
        if(screen==='browse')button(busy?'cancel':'refresh',w-132,9,112,()=>{if(busy){cancel();status='cancelled';}else loadSource(source,kind);});
        if(screen==='home')drawHome(w,h); else if(screen==='add')drawForm(w,h); else drawBrowse(w,h);
    },
    suspend:pauseWork,
    resume(){active=true;},
    focus(focused){if(!focused && player!==null)media.pause(player);},
    close(){pauseWork();stopPlayer();form.password='';sources=sources.filter(s=>s.saved);source=null;rows=[];visible=[];},
    autosave:persist
};
