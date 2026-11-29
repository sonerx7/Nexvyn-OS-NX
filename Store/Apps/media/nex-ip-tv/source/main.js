import {parseM3U, httpURL, provider, apiURL, mapStreams, episodes, MAX_TEXT} from './core.js';

let sources = [], source = null, rows = [], visible = [], groups = [], favourites = [];
let screen = 'home', kind = 'live', search = '', group = 0, onlyFav = false, page = 0;
let status = 'ready', busy = false, active = true, generation = 0, requests = new Set();
let player = null, playing = null, full = false, volume = 0.8, elapsed = 0, info = {};
let form = {mode:0, name:'', url:'', username:'', password:'', save:false};
let previousSeries = null;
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
function button(key,x,y,w,fn,style='default',enabled=true,id='') {
    if (ui.button(TR(key)+(id?'##'+id:''),x,y,w,36,style,undefined,enabled)) fn();
}
function drawHome(w,h) {
    const [sy] = ui.beginScroll('home',16,70,w-32,h-86,Math.max(h-86,310+sources.length*52));
    label(TR('welcome'),8,8,w-64,23);
    gfx.color(theme.text); gfx.wrap(TR('intro'),8,44,w-64,15);
    button('add',8,112,220,()=>{screen='add'; status='ready';},'primary');
    button('sample',240,112,Math.max(180,w-310),()=>loadSource({id:'sample',name:TR('sample'),type:'direct',url:SAMPLE}));
    button('publicTR',8,158,220,()=>loadSource({id:'public-tr',name:TR('publicTR'),type:'m3u',url:'https://iptv-org.github.io/iptv/countries/tr.m3u'}));
    button('publicNews',240,158,Math.max(180,w-310),()=>loadSource({id:'public-news',name:TR('publicNews'),type:'m3u',url:'https://iptv-org.github.io/iptv/categories/news.m3u'}));
    label(TR('sources'),8,222,w-64,18);
    if (!sources.length) label(TR('noSources'),8,262,w-64,15);
    const first = Math.max(0,Math.floor((sy-260)/52));
    const last = Math.min(sources.length,Math.ceil((sy+h)/52));
    for (let i=first;i<last;i++) {
        const s=sources[i], y=260+i*52;
        if (ui.button(s.name+'##source-'+s.id,8,y,w-170,40)) loadSource(s);
        if (ui.button(TR('remove')+'##remove-'+s.id,w-150,y,100,40,'destructive')) {
            sources.splice(i,1); favourites=favourites.filter(f=>!f.startsWith(s.id+':')); persist(); break;
        }
    }
    ui.endScroll();
}
function drawForm(w,h) {
    ui.beginScroll('form',16,70,w-32,h-86,660);
    const width=w-80;
    label(TR('add'),8,8,width,23);
    form.mode=ui.segmented('mode',[TR('m3u'),TR('xtream'),TR('direct')],form.mode,8,52,width,36);
    label(TR('name'),8,102,width); form.name=ui.textfield('name',form.name,8,126,width,36,TR('sourceName'));
    label(TR(form.mode===1?'server':'address'),8,178,width);
    form.url=ui.textfield('address',form.url,8,202,width,36,'https://');
    if(form.mode===1) {
        label(TR('username'),8,254,width); form.username=ui.textfield('username',form.username,8,278,width,36,TR('username'));
        label(TR('password'),8,330,width); form.password=ui.textfield('password',form.password,8,354,width,36,TR('password'),'password');
    }
    form.save=ui.checkbox(TR('save'),form.save,8,408);
    gfx.color(theme.text); gfx.wrap(TR('privacy'),8,444,width,14);
    button('connect',8,516,200,connect,'primary');
    if(form.mode===0) button('import',224,516,width-224,importFile);
    message(8,568,width); ui.endScroll();
}
function toggleFavourite(row) {
    const key=favKey(row), idx=favourites.indexOf(key);
    if(idx>=0) favourites.splice(idx,1); else if(favourites.length<2000) favourites.push(key);
    persist(); filter();
}
function drawPlayer(x,y,w,h) {
    gfx.rect(x,y,w,h,10,0x10151fff);
    if(player!==null) media.draw(player,x,y,w,h,'contain');
    else { gfx.color(0xe5edfaff); gfx.wrap(TR('choose'),x+24,y+h/2-24,w-48,18,'medium','center'); }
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
        drawPlayer(16,70,w-32,h-270); message(24,h-190,w-48); controls(16,h-126,w-32); return;
    }
    if(source.type==='xtream') {
        const keys=['live','vod','series'], idx=keys.indexOf(kind);
        const next=ui.segmented('content',keys.map(k=>TR(k)),idx,16,70,w-32,34);
        if(next!==idx){loadSource(source,keys[next]);return;}
    }
    const top=source.type==='xtream'?116:70;
    const left=Math.max(270,Math.floor(w*0.38)), right=w-left-48;
    const q=ui.textfield('search',search,16,top,left,36,TR('search'),'search');
    const g=ui.dropdown('group',[TR('all'),...groups],group,16,top+44,left,34);
    const fav=ui.checkbox(TR('favourites'),onlyFav,16,top+86);
    if(q!==search||g!==group||fav!==onlyFav){search=q;group=g;onlyFav=fav;filter();}
    const y=top+124, perPage=Math.max(1,Math.floor((h-y-66)/46)), pages=Math.max(1,Math.ceil(visible.length/perPage));
    page=Math.min(page,pages-1);
    for(let i=page*perPage;i<Math.min(visible.length,(page+1)*perPage);i++) {
        const row=visible[i], ry=y+(i-page*perPage)*46;
        if(ui.button(row.name+'##row-'+i,16,ry,left-46,40,playing===row?'primary':'default'))openRow(row);
        if(ui.iconButton(favourites.includes(favKey(row))?'star':'star_border',left-24,ry,40,40,undefined,false,'fav-'+i))toggleFavourite(row);
    }
    if(!visible.length) label(TR(busy?'loading':'empty'),16,y,left,16);
    button('previous',16,h-54,90,()=>{page--;},'default',page>0);
    label((page+1)+' / '+pages,116,h-46,left-210,14);
    button('next',left-74,h-54,90,()=>{page++;},'default',page<pages-1);
    const x=left+32, ph=Math.min(right*9/16,h-top-220);
    label(playing?playing.name:source.name,x,top,right,18);
    drawPlayer(x,top+32,right,ph); controls(x,top+ph+44,right);
    message(x,top+ph+155,right);
    if(previousSeries)button('backSeries',x,h-54,right,()=>{const old=previousSeries;setRows(old);status='ready';});
}
function pauseWork() { active=false; cancel(); if(player!==null)media.pause(player); if(status==='loading')status='cancelled'; }
export default {
    load() {
        active=true;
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
        gfx.clear(theme.bg); label('Nex IP TV',20,18,w-270,25);
        if(screen!=='home')button('home',w-240,16,104,home);
        if(screen==='browse')button(busy?'cancel':'refresh',w-124,16,108,()=>{if(busy){cancel();status='cancelled';}else loadSource(source,kind);});
        if(screen==='home')drawHome(w,h); else if(screen==='add')drawForm(w,h); else drawBrowse(w,h);
    },
    suspend:pauseWork,
    resume(){active=true;},
    focus(focused){if(!focused && player!==null)media.pause(player);},
    close(){pauseWork();stopPlayer();form.password='';sources=sources.filter(s=>s.saved);source=null;rows=[];visible=[];},
    autosave:persist
};
