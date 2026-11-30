// Pure data helpers: no SDK calls and no credential logging.
export const MAX_ITEMS = 20000;
export const MAX_TEXT = 6 * 1024 * 1024;
export function httpURL(value, base) {
    try {
        const u = new URL(String(value).trim(), base || undefined);
        if (!['http:', 'https:'].includes(u.protocol) || !u.hostname || u.username || u.password) throw 0;
        u.hash = '';
        return u.href;
    } catch (_) { throw new Error('url'); }
}
function imageURL(value, base) {
    if (typeof value !== 'string' || !value.trim() || value.length > 2048) return '';
    try {
        const url = httpURL(value, base);
        return url.startsWith('https://') ? url : '';
    } catch (_) { return ''; }
}
export function parseM3U(text, base = '') {
    if (typeof text !== 'string' || text.length > MAX_TEXT) throw new Error('limit');
    if (/^[\s\uFEFF]*[<{\[]/.test(text)) throw new Error('empty');
    const extended = /^[\s\uFEFF]*#EXTM3U\b/.test(text);
    if (/^#EXT-X-(STREAM-INF|TARGETDURATION|MEDIA-SEQUENCE|VERSION):/m.test(text)) {
        if (!base) throw new Error('localHLS');
        return [{name: 'HLS', url: httpURL(base), group: '', id: '', kind: 'live'}];
    }
    const rows = [], seen = new Set();
    let meta = {};
    for (const raw of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
        const line = raw.trim();
        if (!line) continue;
        if (line.startsWith('#EXTINF:')) {
            meta = {}; let quote = '', split = -1;
            for (let i = 8; i < line.length; i++) {
                if (quote) { if (line[i] === quote) quote = ''; }
                else if (line[i] === '"' || line[i] === "'") quote = line[i];
                else if (line[i] === ',') { split = i; break; }
            }
            const attrs = split < 0 ? line : line.slice(0, split);
            for (const m of attrs.matchAll(/([\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) meta[m[1]] = m[2] ?? m[3];
            meta.name = split < 0 ? '' : line.slice(split + 1).trim();
        } else if (line.startsWith('#EXTGRP:')) meta['group-title'] = line.slice(8).trim();
        else if (!line.startsWith('#')) {
            if (!extended && !/^https?:\/\//i.test(line)) { meta = {}; continue; }
            let url;
            try { url = httpURL(line, base); } catch (_) { meta = {}; continue; }
            if (!seen.has(url)) {
                if (rows.length >= MAX_ITEMS) throw new Error('limit');
                seen.add(url);
                rows.push({name: (meta.name || meta['tvg-name'] || String(rows.length + 1)).slice(0, 256),
                    url, group: (meta['group-title'] || '').slice(0, 128), id: meta['tvg-id'] || '', kind: 'live',
                    logo: imageURL(meta['tvg-logo'], base)});
            }
            meta = {};
        }
    }
    if (!rows.length) throw new Error('empty');
    return rows;
}
export function provider(address, username, password) {
    const u = new URL(httpURL(address));
    username = username || u.searchParams.get('username') || '';
    password = password || u.searchParams.get('password') || '';
    if (!username || !password) throw new Error('credentials');
    const path = u.pathname.replace(/\/(?:player_api|get|xmltv)\.php\/?$/i, '').replace(/\/+$/, '');
    return {base: u.origin + path, username, password};
}
export function apiURL(p, action, extra = {}) {
    const u = new URL(p.base + '/player_api.php');
    u.searchParams.set('username', p.username); u.searchParams.set('password', p.password);
    if (action) u.searchParams.set('action', action);
    for (const [k,v] of Object.entries(extra)) u.searchParams.set(k, String(v));
    return u.href;
}
export function streamURL(p, kind, id, extension) {
    if (!/^\d+$/.test(String(id))) throw new Error('response');
    const folder = {live: 'live', vod: 'movie', series: 'series'}[kind];
    if (!folder) throw new Error('response');
    const ext = /^[a-zA-Z0-9]{1,8}$/.test(extension || '') ? extension : (kind === 'live' ? 'm3u8' : 'mp4');
    return p.base + '/' + folder + '/' + encodeURIComponent(p.username) + '/' + encodeURIComponent(p.password) + '/' + id + '.' + ext;
}
export function mapStreams(data, p, kind, categories = []) {
    if (!Array.isArray(data)) throw new Error('response');
    if (data.length > MAX_ITEMS) throw new Error('limit');
    const groups = new Map((Array.isArray(categories) ? categories : []).map(c => [String(c.category_id), String(c.category_name || '')]));
    return data.filter(r => r && /^\d+$/.test(String(kind === 'series' ? r.series_id : r.stream_id))).map(r => ({
        name: String(r.name || r.stream_id || r.series_id).slice(0,256), kind,
        group: groups.get(String(r.category_id)) || String(r.category_id || ''),
        id: String(r.stream_id || r.series_id),
        logo: imageURL(r.stream_icon || r.cover, p.base+'/'),
        ...(kind === 'series' ? {seriesId: String(r.series_id)} : {url: streamURL(p,kind,r.stream_id,r.container_extension)})
    }));
}
export function episodes(data, p) {
    if (!data || !data.episodes || typeof data.episodes !== 'object') throw new Error('response');
    const rows = [];
    for (const season of Object.keys(data.episodes).sort((a,b) => Number(a)-Number(b))) {
        const eps = data.episodes[season];
        if (!Array.isArray(eps)) throw new Error('response');
        for (const e of [...eps].sort((a,b) => Number(a.episode_num)-Number(b.episode_num))) {
            if (!e || !/^\d+$/.test(String(e.id))) continue;
            if (rows.length >= MAX_ITEMS) throw new Error('limit');
            rows.push({name: String(e.title || e.id).slice(0,256), group: String(season), id: String(e.id), kind:'series', url:streamURL(p,'series',e.id,e.container_extension)});
        }
    }
    return rows;
}
