import test from 'node:test';
import assert from 'node:assert/strict';
import {parseM3U, httpURL, provider, apiURL, streamURL, mapStreams, episodes, MAX_ITEMS} from '../../Store/Apps/media/nex-ip-tv/source/core.js';

test('M3U metadata, commas, relative URLs, duplicates and unsafe schemes', () => {
 const rows = parseM3U('\ufeff#EXTM3U\r\n#EXTINF:-1 tvg-id="abc" group-title="News, World",News, One\r\n../live/a.m3u8\r\nhttps://a.test/b\nhttps://a.test/b\nfile:///secret\njavascript:bad', 'https://a.test/lists/index.m3u');
 assert.equal(rows.length,2); assert.equal(rows[0].name,'News, One');
 assert.equal(rows[0].group,'News, World'); assert.equal(rows[0].url,'https://a.test/live/a.m3u8');
});
test('HLS master and media playlists are not channel lists', () => {
 for (const tag of ['#EXT-X-STREAM-INF:BANDWIDTH=1','#EXT-X-TARGETDURATION:8']) {
  const rows = parseM3U('#EXTM3U\n'+tag+'\npart.ts','https://a.test/watch.m3u8');
  assert.equal(rows.length,1); assert.equal(rows[0].url,'https://a.test/watch.m3u8');
 }
 assert.throws(()=>parseM3U('#EXTM3U\n#EXT-X-TARGETDURATION:8\npart.ts'),/localHLS/);
});
test('limits and malformed responses fail explicitly', () => {
 assert.throws(()=>parseM3U('<html>bad</html>'),/empty/);
 assert.throws(()=>parseM3U('<html>login required</html>','https://tv.test/list.m3u'),/empty/);
 assert.throws(()=>parseM3U('{"error":"expired"}','https://tv.test/list.m3u'),/empty/);
 assert.throws(()=>parseM3U(Array.from({length:MAX_ITEMS+1},(_,i)=>'https://a.test/'+i).join('\n')),/limit/);
 assert.throws(()=>httpURL('javascript:alert(1)'),/url/);
 assert.throws(()=>httpURL('https://user:secret@host.test'),/url/);
});
test('Xtream supports subpaths, encoded credentials and auth URLs', () => {
 const p=provider('https://tv.test/sub/player_api.php?username=a%26b&password=p%2Fq','','');
 assert.equal(p.base,'https://tv.test/sub'); assert.equal(p.username,'a&b');
 const u=new URL(apiURL(p,'get_live_streams'));
 assert.equal(u.searchParams.get('password'),'p/q'); assert.equal(u.searchParams.get('action'),'get_live_streams');
 assert.equal(streamURL(p,'live',12,'m3u8'),'https://tv.test/sub/live/a%26b/p%2Fq/12.m3u8');
 assert.throws(()=>provider('https://tv.test','',''),/credentials/);
 assert.throws(()=>streamURL(p,'live','../secret','mp4'),/response/);
});
test('maps live, VOD, series and ordered episodes; rejects invalid shapes', () => {
 const p=provider('https://tv.test','u','p');
 assert.match(mapStreams([{stream_id:1,name:'TV'}],p,'live')[0].url,/\.m3u8$/);
 assert.match(mapStreams([{stream_id:2,name:'Movie',container_extension:'mkv'}],p,'vod')[0].url,/movie\/u\/p\/2.mkv$/);
 assert.equal(mapStreams([{series_id:3,name:'Show'}],p,'series')[0].seriesId,'3');
 assert.equal(episodes({episodes:{'2':[{id:3,title:'Second',episode_num:1}],'1':[{id:2,title:'First',episode_num:1}]}},p)[0].name,'First');
 assert.throws(()=>mapStreams({error:'denied'},p,'live'),/response/);
});
test('only HTTPS logos are passed to the image loader',()=>{
 const rows=parseM3U('#EXTM3U\n#EXTINF:-1 tvg-logo="images/logo.png",Channel\n/live\n#EXTINF:-1 tvg-logo="data:bad",Other\n/other','https://example.test/list.m3u');
 assert.equal(rows[0].logo,'https://example.test/images/logo.png');
 assert.equal(rows[1].logo,'');
});
