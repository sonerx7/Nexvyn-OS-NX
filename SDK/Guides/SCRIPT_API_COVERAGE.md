# Script API coverage

Every function registered for the script runtimes (`gfx`, `ui`, `g3d`, `fs`, `store`, `sys`, `audio`, `input`, `timer`, `net`, `media`, `phys`, `nav`, `nxui`, `json`, `TR`) with its arguments and the section of the [script reference](../Reference/SDK.md) that explains it. `?` marks an optional argument. Lua, JavaScript, Python `"python3"` and C use the same names; return shapes per language are in the reference. A function that needs a permission or a minimum SDK says so in its reference section: set `permissions` and `minSdk` in `app.json` accordingly.

Functions whose only reference entry is a table row have a working example in the last part of this guide. The full call shapes of the larger systems are in the reference sections `nexvyn.game`, `phys`, `nav`, `g3d.renderer("pbr")` and the per-language chapters.

## (global)

| Function | Arguments | Reference section |
|---|---|---|
| `TR` | `key, ...` | [1. Package layout](../Reference/SDK.md#1-package-layout) |

## audio

| Function | Arguments | Reference section |
|---|---|---|
| `audio.tone` | `freq, sec?, volume?, wave?` | [8. System — `sys`, `audio`, `timer`, `TR`](../Reference/SDK.md#8-system--sys-audio-timer-tr) |
| `audio.play` | `name, volume?, loops?` | [8. System — `sys`, `audio`, `timer`, `TR`](../Reference/SDK.md#8-system--sys-audio-timer-tr) |
| `audio.stop` | `channel?` | [8. System — `sys`, `audio`, `timer`, `TR`](../Reference/SDK.md#8-system--sys-audio-timer-tr) |
| `audio.stopAll` | `` | [SDK versions](../Reference/SDK.md#sdk-versions) |
| `audio.music` | `path` | [8. System — `sys`, `audio`, `timer`, `TR`](../Reference/SDK.md#8-system--sys-audio-timer-tr) |
| `audio.musicStop` | `` | [8. System — `sys`, `audio`, `timer`, `TR`](../Reference/SDK.md#8-system--sys-audio-timer-tr) |
| `audio.musicPause` | `paused?` | [8. System — `sys`, `audio`, `timer`, `TR`](../Reference/SDK.md#8-system--sys-audio-timer-tr) |

## fs

| Function | Arguments | Reference section |
|---|---|---|
| `fs.read` | `path` | [app.json](../Reference/SDK.md#appjson) |
| `fs.write` | `path, data` | [app.json](../Reference/SDK.md#appjson) |
| `fs.append` | `path, data` | [6. Files — `fs`](../Reference/SDK.md#6-files--fs) |
| `fs.exists` | `path` | [6. Files — `fs`](../Reference/SDK.md#6-files--fs) |
| `fs.isdir` | `path` | [6. Files — `fs`](../Reference/SDK.md#6-files--fs) |
| `fs.list` | `path?, hidden?` | [6. Files — `fs`](../Reference/SDK.md#6-files--fs) |
| `fs.mkdir` | `path` | [6. Files — `fs`](../Reference/SDK.md#6-files--fs) |
| `fs.remove` | `path, permanently?` | [6. Files — `fs`](../Reference/SDK.md#6-files--fs) |
| `fs.rename` | `src, dst` | [6. Files — `fs`](../Reference/SDK.md#6-files--fs) |
| `fs.copy` | `src, dst` | [6. Files — `fs`](../Reference/SDK.md#6-files--fs) |
| `fs.path` | `path` | [app.json](../Reference/SDK.md#appjson) |
| `fs.dir` | `which` | [6. Files — `fs`](../Reference/SDK.md#6-files--fs) |
| `fs.unzip` | `zipPath, destDir, callback?, progress?` | [SDK versions](../Reference/SDK.md#sdk-versions) |
| `fs.folderGrants` | `` | [SDK versions](../Reference/SDK.md#sdk-versions) |
| `fs.folderGranted` | `path` | [6. Files — `fs`](../Reference/SDK.md#6-files--fs) |
| `fs.revokeFolder` | `path` | [6. Files — `fs`](../Reference/SDK.md#6-files--fs) |
| `fs.savePath` | `` | [SDK versions](../Reference/SDK.md#sdk-versions) |
| `fs.saveBackup` | `slot, callback?` | [6. Files — `fs`](../Reference/SDK.md#6-files--fs) |
| `fs.saveRestore` | `slot, callback?` | [6. Files — `fs`](../Reference/SDK.md#6-files--fs) |
| `fs.saveBackups` | `` | [6. Files — `fs`](../Reference/SDK.md#6-files--fs) |
| `fs.saveDeleteBackup` | `slot, callback?` | [6. Files — `fs`](../Reference/SDK.md#6-files--fs) |

## g3d

| Function | Arguments | Reference section |
|---|---|---|
| `g3d.mesh` | `kind, a?, b?, c?, d?` | [8b. 3D — `g3d`](../Reference/SDK.md#8b-3d--g3d) |
| `g3d.load` | `path, size?` | [8b. 3D — `g3d`](../Reference/SDK.md#8b-3d--g3d) |
| `g3d.custom` | `vertices, indices, colors?, flat?, uvs?` | [8b. 3D — `g3d`](../Reference/SDK.md#8b-3d--g3d) |
| `g3d.begin` | `x, y, w, h, fov?, near?, far?` | [8b. 3D — `g3d`](../Reference/SDK.md#8b-3d--g3d) |
| `g3d.camera` | `ex, ey, ez, tx, ty, tz, ux?, uy?, uz?` | [8b. 3D — `g3d`](../Reference/SDK.md#8b-3d--g3d) |
| `g3d.light` | `dx, dy, dz, ambient?, color?` | [8b. 3D — `g3d`](../Reference/SDK.md#8b-3d--g3d) |
| `g3d.fog` | `color, start, end` | [8b. 3D — `g3d`](../Reference/SDK.md#8b-3d--g3d) |
| `g3d.draw` | `mesh, x?, y?, z?, rx?, ry?, rz?, sx?, sy?, sz?, tint?, flags?` | [8b. 3D — `g3d`](../Reference/SDK.md#8b-3d--g3d) |
| `g3d.line` | `x1, y1, z1, x2, y2, z2, color?, width?` | [8b. 3D — `g3d`](../Reference/SDK.md#8b-3d--g3d) |
| `g3d.point` | `x, y, z, size?, color?` | [8b. 3D — `g3d`](../Reference/SDK.md#8b-3d--g3d) |
| `g3d.project` | `x, y, z` | [8b. 3D — `g3d`](../Reference/SDK.md#8b-3d--g3d) |
| `g3d.finish` | `` | [8b. 3D — `g3d`](../Reference/SDK.md#8b-3d--g3d) |
| `g3d.gpu` | `` | [8b. 3D — `g3d`](../Reference/SDK.md#8b-3d--g3d) |
| `g3d.setColor` | `mesh, color` | example below (registered; no reference table row) |
| `g3d.flat` | `mesh, flat?` | example below (registered; no reference table row) |
| `g3d.triangles` | `mesh` | [3D models — `g3d.model` (SDK 1.8)](../Reference/SDK.md#3d-models--g3dmodel-sdk-18) |
| `g3d.setTexture` | `mesh, path?` | example below (registered; no reference table row) |
| `g3d.texture` | `mesh` | example below (registered; no reference table row) |
| `g3d.free` | `mesh` | [3D models — `g3d.model` (SDK 1.8)](../Reference/SDK.md#3d-models--g3dmodel-sdk-18) |
| `g3d.model` | `path, size?` | [SDK versions](../Reference/SDK.md#sdk-versions) |
| `g3d.loadModel` | `path, size?, callback?` | [2. Program structure](../Reference/SDK.md#2-program-structure) |
| `g3d.drawMatrix` | `obj, matrix, tint?, flags?` | [SDK versions](../Reference/SDK.md#sdk-versions) |
| `g3d.modelInfo` | `model` | [3D models — `g3d.model` (SDK 1.8)](../Reference/SDK.md#3d-models--g3dmodel-sdk-18) |
| `g3d.modelPlay` | `model, clip, loop?, speed?, fade?` | [3D models — `g3d.model` (SDK 1.8)](../Reference/SDK.md#3d-models--g3dmodel-sdk-18) |
| `g3d.modelStop` | `model, fade?` | [3D models — `g3d.model` (SDK 1.8)](../Reference/SDK.md#3d-models--g3dmodel-sdk-18) |
| `g3d.modelUpdate` | `model, dt` | [3D models — `g3d.model` (SDK 1.8)](../Reference/SDK.md#3d-models--g3dmodel-sdk-18) |
| `g3d.modelTime` | `model, t?` | [3D models — `g3d.model` (SDK 1.8)](../Reference/SDK.md#3d-models--g3dmodel-sdk-18) |
| `g3d.modelClip` | `model` | [3D models — `g3d.model` (SDK 1.8)](../Reference/SDK.md#3d-models--g3dmodel-sdk-18) |
| `g3d.modelPlaying` | `model` | [3D models — `g3d.model` (SDK 1.8)](../Reference/SDK.md#3d-models--g3dmodel-sdk-18) |
| `g3d.modelNode` | `model, name, x?, y?, z?, rx?, ry?, rz?, sx?, sy?, sz?` | [3D models — `g3d.model` (SDK 1.8)](../Reference/SDK.md#3d-models--g3dmodel-sdk-18) |
| `g3d.modelNodeMatrix` | `model, name, x?, y?, z?, rx?, ry?, rz?, sx?, sy?, sz?` | [3D models — `g3d.model` (SDK 1.8)](../Reference/SDK.md#3d-models--g3dmodel-sdk-18) |
| `g3d.renderer` | `name?` | [SDK versions](../Reference/SDK.md#sdk-versions) |
| `g3d.caps` | `` | [SDK versions](../Reference/SDK.md#sdk-versions) |
| `g3d.rendererInfo` | `` | [Modern rendering — `g3d.renderer("pbr")` (SDK 1.9)](../Reference/SDK.md#modern-rendering--g3drendererpbr-sdk-19) |
| `g3d.addLight` | `options` | [SDK versions](../Reference/SDK.md#sdk-versions) |
| `g3d.updateLight` | `id, options` | [Modern rendering — `g3d.renderer("pbr")` (SDK 1.9)](../Reference/SDK.md#modern-rendering--g3drendererpbr-sdk-19) |
| `g3d.removeLight` | `id` | [Modern rendering — `g3d.renderer("pbr")` (SDK 1.9)](../Reference/SDK.md#modern-rendering--g3drendererpbr-sdk-19) |
| `g3d.clearLights` | `` | [Modern rendering — `g3d.renderer("pbr")` (SDK 1.9)](../Reference/SDK.md#modern-rendering--g3drendererpbr-sdk-19) |
| `g3d.lights` | `` | [Modern rendering — `g3d.renderer("pbr")` (SDK 1.9)](../Reference/SDK.md#modern-rendering--g3drendererpbr-sdk-19) |
| `g3d.shadows` | `options` | [SDK versions](../Reference/SDK.md#sdk-versions) |
| `g3d.postfx` | `options` | [SDK versions](../Reference/SDK.md#sdk-versions) |
| `g3d.environment` | `options` | [SDK versions](../Reference/SDK.md#sdk-versions) |
| `g3d.material` | `obj, options?, name?` | [SDK versions](../Reference/SDK.md#sdk-versions) |
| `g3d.drawInstanced` | `obj, transforms, tint?, flags?, stride?` | [SDK versions](../Reference/SDK.md#sdk-versions) |

## gfx

| Function | Arguments | Reference section |
|---|---|---|
| `gfx.color` | `c, g?, b?, a?` | [3. Drawing — `gfx`](../Reference/SDK.md#3-drawing--gfx) |
| `gfx.clear` | `color?` | [2. Program structure](../Reference/SDK.md#2-program-structure) |
| `gfx.rect` | `x, y, w, h, r?, color?` | [3. Drawing — `gfx`](../Reference/SDK.md#3-drawing--gfx) |
| `gfx.rectLine` | `x, y, w, h, r?, width?` | [3. Drawing — `gfx`](../Reference/SDK.md#3-drawing--gfx) |
| `gfx.circle` | `x, y, r, color?` | [3. Drawing — `gfx`](../Reference/SDK.md#3-drawing--gfx) |
| `gfx.circleLine` | `x, y, r, width?` | [3. Drawing — `gfx`](../Reference/SDK.md#3-drawing--gfx) |
| `gfx.line` | `x1, y1, x2, y2, width?` | [3. Drawing — `gfx`](../Reference/SDK.md#3-drawing--gfx) |
| `gfx.lines` | `points, width?, closed?` | [3. Drawing — `gfx`](../Reference/SDK.md#3-drawing--gfx) |
| `gfx.poly` | `points, color?` | [3. Drawing — `gfx`](../Reference/SDK.md#3-drawing--gfx) |
| `gfx.gradient` | `x, y, w, h, c1?, c2?, horizontal?, r?` | [3. Drawing — `gfx`](../Reference/SDK.md#3-drawing--gfx) |
| `gfx.arc` | `x, y, r, a0, a1, width?` | [3. Drawing — `gfx`](../Reference/SDK.md#3-drawing--gfx) |
| `gfx.pie` | `x, y, r, a0, a1` | [3. Drawing — `gfx`](../Reference/SDK.md#3-drawing--gfx) |
| `gfx.shadow` | `x, y, w, h, r?, blur?, dy?` | [3. Drawing — `gfx`](../Reference/SDK.md#3-drawing--gfx) |
| `gfx.text` | `s, x, y, size?, font?, align?, w?` | [3. Drawing — `gfx`](../Reference/SDK.md#3-drawing--gfx) |
| `gfx.textWidth` | `s, size?, font?` | [3. Drawing — `gfx`](../Reference/SDK.md#3-drawing--gfx) |
| `gfx.textHeight` | `size?, font?` | [3. Drawing — `gfx`](../Reference/SDK.md#3-drawing--gfx) |
| `gfx.wrap` | `s, x, y, w, size?, font?, align?, spacing?` | [3. Drawing — `gfx`](../Reference/SDK.md#3-drawing--gfx) |
| `gfx.measureWrap` | `s, w, size?, font?` | [3. Drawing — `gfx`](../Reference/SDK.md#3-drawing--gfx) |
| `gfx.icon` | `name, x, y, size?, color?` | [3. Drawing — `gfx`](../Reference/SDK.md#3-drawing--gfx) |
| `gfx.image` | `path` | [3. Drawing — `gfx`](../Reference/SDK.md#3-drawing--gfx) |
| `gfx.draw` | `img, x, y, w?, h?, r?, tint?` | [3. Drawing — `gfx`](../Reference/SDK.md#3-drawing--gfx) |
| `gfx.drawRegion` | `img, sx, sy, sw, sh, x, y, w, h, angle?` | [3. Drawing — `gfx`](../Reference/SDK.md#3-drawing--gfx) |
| `gfx.push` | `dx, dy` | [3. Drawing — `gfx`](../Reference/SDK.md#3-drawing--gfx) |
| `gfx.pop` | `` | [3. Drawing — `gfx`](../Reference/SDK.md#3-drawing--gfx) |
| `gfx.clip` | `x, y, w, h` | [3. Drawing — `gfx`](../Reference/SDK.md#3-drawing--gfx) |
| `gfx.unclip` | `` | [3. Drawing — `gfx`](../Reference/SDK.md#3-drawing--gfx) |
| `gfx.alpha` | `v` | [3. Drawing — `gfx`](../Reference/SDK.md#3-drawing--gfx) |
| `gfx.unalpha` | `` | [3. Drawing — `gfx`](../Reference/SDK.md#3-drawing--gfx) |
| `gfx.size` | `` | [3. Drawing — `gfx`](../Reference/SDK.md#3-drawing--gfx) |
| `gfx.imageUrl` | `url, size?` | [SDK versions](../Reference/SDK.md#sdk-versions) |
| `gfx.imageState` | `url, size?` | [Pictures from the web: `gfx.imageUrl(url[, maxSize])`](../Reference/SDK.md#pictures-from-the-web-gfximageurlurl-maxsize) |

## input

| Function | Arguments | Reference section |
|---|---|---|
| `input.down` | `button` | [5. Input — `app.event`, `input`](../Reference/SDK.md#5-input--appevent-input) |
| `input.pressed` | `button` | [5. Input — `app.event`, `input`](../Reference/SDK.md#5-input--appevent-input) |
| `input.released` | `button` | [5. Input — `app.event`, `input`](../Reference/SDK.md#5-input--appevent-input) |
| `input.stick` | `which?` | [5. Input — `app.event`, `input`](../Reference/SDK.md#5-input--appevent-input) |
| `input.key` | `name` | [5. Input — `app.event`, `input`](../Reference/SDK.md#5-input--appevent-input) |
| `input.touch` | `` | [5. Input — `app.event`, `input`](../Reference/SDK.md#5-input--appevent-input) |
| `input.touches` | `` | [SDK versions](../Reference/SDK.md#sdk-versions) |
| `input.motion` | `` | [8b. 3D — `g3d`](../Reference/SDK.md#8b-3d--g3d) |
| `input.action` | `name` | [SDK versions](../Reference/SDK.md#sdk-versions) |
| `input.relativeMouse` | `on` | [SDK versions](../Reference/SDK.md#sdk-versions) |
| `input.mouseDelta` | `` | [5. Input — `app.event`, `input`](../Reference/SDK.md#5-input--appevent-input) |
| `input.padCount` | `` | [5. Input — `app.event`, `input`](../Reference/SDK.md#5-input--appevent-input) |
| `input.padDown` | `pad, button` | [5. Input — `app.event`, `input`](../Reference/SDK.md#5-input--appevent-input) |

## json

| Function | Arguments | Reference section |
|---|---|---|
| `json.encode` | `value, pretty?` | [6. Files — `fs`](../Reference/SDK.md#6-files--fs) |
| `json.decode` | `text` | [6. Files — `fs`](../Reference/SDK.md#6-files--fs) |

## media

| Function | Arguments | Reference section |
|---|---|---|
| `media.open` | `source, options?` | [Video and audio players: `media`](../Reference/SDK.md#video-and-audio-players-media) |
| `media.play` | `id` | [Video and audio players: `media`](../Reference/SDK.md#video-and-audio-players-media) |
| `media.pause` | `id` | [Video and audio players: `media`](../Reference/SDK.md#video-and-audio-players-media) |
| `media.seek` | `id, seconds` | [Video and audio players: `media`](../Reference/SDK.md#video-and-audio-players-media) |
| `media.set` | `id, options` | [Video and audio players: `media`](../Reference/SDK.md#video-and-audio-players-media) |
| `media.info` | `id` | [Video and audio players: `media`](../Reference/SDK.md#video-and-audio-players-media) |
| `media.draw` | `id, x, y, w, h, fit?, alpha?` | [Video and audio players: `media`](../Reference/SDK.md#video-and-audio-players-media) |
| `media.close` | `id` | [Video and audio players: `media`](../Reference/SDK.md#video-and-audio-players-media) |

## nav

| Function | Arguments | Reference section |
|---|---|---|
| `nav.bake` | `world, options?` | [8f. 3D navigation — `nav` (SDK 1.15)](../Reference/SDK.md#8f-3d-navigation--nav-sdk-115) |
| `nav.free` | `nav` | [8f. 3D navigation — `nav` (SDK 1.15)](../Reference/SDK.md#8f-3d-navigation--nav-sdk-115) |
| `nav.state` | `nav` | [8f. 3D navigation — `nav` (SDK 1.15)](../Reference/SDK.md#8f-3d-navigation--nav-sdk-115) |
| `nav.cancel` | `nav` | [8f. 3D navigation — `nav` (SDK 1.15)](../Reference/SDK.md#8f-3d-navigation--nav-sdk-115) |
| `nav.path` | `nav, x, y, z, tx, ty, tz, options?` | [8f. 3D navigation — `nav` (SDK 1.15)](../Reference/SDK.md#8f-3d-navigation--nav-sdk-115) |
| `nav.snap` | `nav, x, y, z, maxDist?` | [8f. 3D navigation — `nav` (SDK 1.15)](../Reference/SDK.md#8f-3d-navigation--nav-sdk-115) |
| `nav.block` | `nav, x, y, z, radius, height?` | [8f. 3D navigation — `nav` (SDK 1.15)](../Reference/SDK.md#8f-3d-navigation--nav-sdk-115) |
| `nav.cost` | `nav, x, y, z, radius, mult, height?` | [8f. 3D navigation — `nav` (SDK 1.15)](../Reference/SDK.md#8f-3d-navigation--nav-sdk-115) |
| `nav.unblock` | `nav, id` | [8f. 3D navigation — `nav` (SDK 1.15)](../Reference/SDK.md#8f-3d-navigation--nav-sdk-115) |
| `nav.agent` | `nav, x, y, z, options?` | [8f. 3D navigation — `nav` (SDK 1.15)](../Reference/SDK.md#8f-3d-navigation--nav-sdk-115) |
| `nav.goTo` | `nav, agent, x, y, z` | [8f. 3D navigation — `nav` (SDK 1.15)](../Reference/SDK.md#8f-3d-navigation--nav-sdk-115) |
| `nav.stop` | `nav, agent` | [8f. 3D navigation — `nav` (SDK 1.15)](../Reference/SDK.md#8f-3d-navigation--nav-sdk-115) |
| `nav.update` | `nav, dt?` | [8f. 3D navigation — `nav` (SDK 1.15)](../Reference/SDK.md#8f-3d-navigation--nav-sdk-115) |
| `nav.agentState` | `nav, agent` | [8f. 3D navigation — `nav` (SDK 1.15)](../Reference/SDK.md#8f-3d-navigation--nav-sdk-115) |
| `nav.removeAgent` | `nav, agent` | [8f. 3D navigation — `nav` (SDK 1.15)](../Reference/SDK.md#8f-3d-navigation--nav-sdk-115) |

## net

| Function | Arguments | Reference section |
|---|---|---|
| `net.get` | `url, a?, b?` | [Idle apps — `update` returning false and `ui.requestFrame()` (SDK 1.16; Lua, JavaScript, Python `"python3"`)](../Reference/SDK.md#idle-apps--update-returning-false-and-uirequestframe-sdk-116-lua-javascript-python-python3) |
| `net.post` | `url, body, a?, b?, c?` | [7. Network — `net`](../Reference/SDK.md#7-network--net) |
| `net.request` | `options, callback?, progress?` | [SDK versions](../Reference/SDK.md#sdk-versions) |
| `net.json` | `url, a?, b?` | [7. Network — `net`](../Reference/SDK.md#7-network--net) |
| `net.download` | `url, path, callback?, progress?` | [7. Network — `net`](../Reference/SDK.md#7-network--net) |
| `net.encode` | `s` | [7. Network — `net`](../Reference/SDK.md#7-network--net) |
| `net.cancel` | `id` | [SDK versions](../Reference/SDK.md#sdk-versions) |
| `net.clearCookies` | `` | [SDK versions](../Reference/SDK.md#sdk-versions) |
| `net.clearCache` | `` | [SDK versions](../Reference/SDK.md#sdk-versions) |
| `net.ws` | `url, options?` | [SDK versions](../Reference/SDK.md#sdk-versions) |
| `net.wsSend` | `id, data, binary?` | [WebSocket: `net.ws(url[, options])` → id](../Reference/SDK.md#websocket-netwsurl-options--id) |
| `net.wsPoll` | `id` | [WebSocket: `net.ws(url[, options])` → id](../Reference/SDK.md#websocket-netwsurl-options--id) |
| `net.wsClose` | `id, code?, reason?` | [WebSocket: `net.ws(url[, options])` → id](../Reference/SDK.md#websocket-netwsurl-options--id) |
| `net.wsState` | `id` | [WebSocket: `net.ws(url[, options])` → id](../Reference/SDK.md#websocket-netwsurl-options--id) |
| `net.oauth` | `options, callback?` | [SDK versions](../Reference/SDK.md#sdk-versions) |

## nxui

| Function | Arguments | Reference section |
|---|---|---|
| `nxui.tokens` | `` | [8. Choosing a language](../Reference/SDK.md#8-choosing-a-language) |
| `nxui.begin` | `w?, h?` | [4a. NXUI — Retained & Semantic UI Engine (`nxui`, SDK 1.13 / 2.0)](../Reference/SDK.md#4a-nxui--retained--semantic-ui-engine-nxui-sdk-113--20) |
| `nxui.end` | `` | example below (registered; no reference table row) |
| `nxui.endFrame` | `` | [4a. NXUI — Retained & Semantic UI Engine (`nxui`, SDK 1.13 / 2.0)](../Reference/SDK.md#4a-nxui--retained--semantic-ui-engine-nxui-sdk-113--20) |
| `nxui.row` | `id?, gap?` | [8. Choosing a language](../Reference/SDK.md#8-choosing-a-language) |
| `nxui.rowEnd` | `` | [8. Choosing a language](../Reference/SDK.md#8-choosing-a-language) |
| `nxui.column` | `id?, gap?` | [8. Choosing a language](../Reference/SDK.md#8-choosing-a-language) |
| `nxui.columnEnd` | `` | [8. Choosing a language](../Reference/SDK.md#8-choosing-a-language) |
| `nxui.card` | `id?` | [8. Choosing a language](../Reference/SDK.md#8-choosing-a-language) |
| `nxui.cardEnd` | `` | [8. Choosing a language](../Reference/SDK.md#8-choosing-a-language) |
| `nxui.scrollBegin` | `id, w?, h?, scrollY?` | [8. Choosing a language](../Reference/SDK.md#8-choosing-a-language) |
| `nxui.scrollEnd` | `` | [8. Choosing a language](../Reference/SDK.md#8-choosing-a-language) |
| `nxui.canvasBegin` | `id, w?, h?` | [8. Choosing a language](../Reference/SDK.md#8-choosing-a-language) |
| `nxui.canvasEnd` | `` | [8. Choosing a language](../Reference/SDK.md#8-choosing-a-language) |
| `nxui.label` | `id, text?, role?` | [8. Choosing a language](../Reference/SDK.md#8-choosing-a-language) |
| `nxui.badge` | `id, text?, color?` | [8. Choosing a language](../Reference/SDK.md#8-choosing-a-language) |
| `nxui.button` | `id, label?, variant?` | [8. Choosing a language](../Reference/SDK.md#8-choosing-a-language) |
| `nxui.toggle` | `id, checked?` | [8. Choosing a language](../Reference/SDK.md#8-choosing-a-language) |
| `nxui.slider` | `id, value, min?, max?` | [8. Choosing a language](../Reference/SDK.md#8-choosing-a-language) |
| `nxui.textfield` | `id, text?, placeholder?` | [8. Choosing a language](../Reference/SDK.md#8-choosing-a-language) |
| `nxui.dropdown` | `id, options, selected?` | [8. Choosing a language](../Reference/SDK.md#8-choosing-a-language) |
| `nxui.tabs` | `id, labels, active?` | [8. Choosing a language](../Reference/SDK.md#8-choosing-a-language) |
| `nxui.table` | `id, columns, rows, selectedRow?` | [8. Choosing a language](../Reference/SDK.md#8-choosing-a-language) |
| `nxui.virtuallist` | `id, items, rowHeight?, viewHeight?, selectedRow?` | [8. Choosing a language](../Reference/SDK.md#8-choosing-a-language) |
| `nxui.dialog` | `id, title?, message?, confirm?, cancel?` | [8. Choosing a language](../Reference/SDK.md#8-choosing-a-language) |
| `nxui.spacer` | `size?` | [8. Choosing a language](../Reference/SDK.md#8-choosing-a-language) |
| `nxui.moveFocus` | `dir?` | [4a. NXUI — Retained & Semantic UI Engine (`nxui`, SDK 1.13 / 2.0)](../Reference/SDK.md#4a-nxui--retained--semantic-ui-engine-nxui-sdk-113--20) |
| `nxui.activateFocused` | `` | [4a. NXUI — Retained & Semantic UI Engine (`nxui`, SDK 1.13 / 2.0)](../Reference/SDK.md#4a-nxui--retained--semantic-ui-engine-nxui-sdk-113--20) |
| `nxui.feedPointer` | `x, y, down?, pressed?, released?` | [SDK versions](../Reference/SDK.md#sdk-versions) |

## phys

| Function | Arguments | Reference section |
|---|---|---|
| `phys.world` | `options?` | [8e. 3D collision — `phys` (SDK 1.15)](../Reference/SDK.md#8e-3d-collision--phys-sdk-115) |
| `phys.free` | `world` | [8e. 3D collision — `phys` (SDK 1.15)](../Reference/SDK.md#8e-3d-collision--phys-sdk-115) |
| `phys.addMesh` | `world, vertices, indices, options?` | [8e. 3D collision — `phys` (SDK 1.15)](../Reference/SDK.md#8e-3d-collision--phys-sdk-115) |
| `phys.addModel` | `world, obj, options?` | [8e. 3D collision — `phys` (SDK 1.15)](../Reference/SDK.md#8e-3d-collision--phys-sdk-115) |
| `phys.addBox` | `world, x, y, z, hx, hy, hz, layer?` | [8e. 3D collision — `phys` (SDK 1.15)](../Reference/SDK.md#8e-3d-collision--phys-sdk-115) |
| `phys.setPos` | `world, id, x, y, z` | [8e. 3D collision — `phys` (SDK 1.15)](../Reference/SDK.md#8e-3d-collision--phys-sdk-115) |
| `phys.pos` | `world, id` | [8e. 3D collision — `phys` (SDK 1.15)](../Reference/SDK.md#8e-3d-collision--phys-sdk-115) |
| `phys.setLayer` | `world, id, layer` | [8e. 3D collision — `phys` (SDK 1.15)](../Reference/SDK.md#8e-3d-collision--phys-sdk-115) |
| `phys.remove` | `world, id` | [8e. 3D collision — `phys` (SDK 1.15)](../Reference/SDK.md#8e-3d-collision--phys-sdk-115) |
| `phys.raycast` | `world, x, y, z, dx, dy, dz, maxDist?, mask?` | [8e. 3D collision — `phys` (SDK 1.15)](../Reference/SDK.md#8e-3d-collision--phys-sdk-115) |
| `phys.raycastAll` | `world, x, y, z, dx, dy, dz, maxDist?, mask?` | [8e. 3D collision — `phys` (SDK 1.15)](../Reference/SDK.md#8e-3d-collision--phys-sdk-115) |
| `phys.sweepSphere` | `world, x, y, z, radius, dx, dy, dz, maxDist?, mask?` | [8e. 3D collision — `phys` (SDK 1.15)](../Reference/SDK.md#8e-3d-collision--phys-sdk-115) |
| `phys.sweepCapsule` | `world, x, y, z, radius, height, dx, dy, dz, maxDist?, mask?` | [8e. 3D collision — `phys` (SDK 1.15)](../Reference/SDK.md#8e-3d-collision--phys-sdk-115) |
| `phys.overlap` | `world, x, y, z, radius, mask?` | [8e. 3D collision — `phys` (SDK 1.15)](../Reference/SDK.md#8e-3d-collision--phys-sdk-115) |
| `phys.controller` | `world, x, y, z, options?` | [8e. 3D collision — `phys` (SDK 1.15)](../Reference/SDK.md#8e-3d-collision--phys-sdk-115) |
| `phys.move` | `world, id, vx, vz, dt?` | [8e. 3D collision — `phys` (SDK 1.15)](../Reference/SDK.md#8e-3d-collision--phys-sdk-115) |
| `phys.jump` | `world, id` | [8e. 3D collision — `phys` (SDK 1.15)](../Reference/SDK.md#8e-3d-collision--phys-sdk-115) |
| `phys.trigger` | `world, shape, x, y, z, a, b?, c?, layer?` | [8e. 3D collision — `phys` (SDK 1.15)](../Reference/SDK.md#8e-3d-collision--phys-sdk-115) |
| `phys.events` | `world` | [8e. 3D collision — `phys` (SDK 1.15)](../Reference/SDK.md#8e-3d-collision--phys-sdk-115) |
| `phys.stats` | `world` | [8e. 3D collision — `phys` (SDK 1.15)](../Reference/SDK.md#8e-3d-collision--phys-sdk-115) |

## store

| Function | Arguments | Reference section |
|---|---|---|
| `store.get` | `key, default?` | [6. Files — `fs`](../Reference/SDK.md#6-files--fs) |
| `store.set` | `key, value` | [6. Files — `fs`](../Reference/SDK.md#6-files--fs) |
| `store.save` | `` | [6. Files — `fs`](../Reference/SDK.md#6-files--fs) |

## sys

| Function | Arguments | Reference section |
|---|---|---|
| `sys.time` | `` | [8. System — `sys`, `audio`, `timer`, `TR`](../Reference/SDK.md#8-system--sys-audio-timer-tr) |
| `sys.epoch` | `` | [8. System — `sys`, `audio`, `timer`, `TR`](../Reference/SDK.md#8-system--sys-audio-timer-tr) |
| `sys.date` | `epoch?` | [8. System — `sys`, `audio`, `timer`, `TR`](../Reference/SDK.md#8-system--sys-audio-timer-tr) |
| `sys.battery` | `` | [8. System — `sys`, `audio`, `timer`, `TR`](../Reference/SDK.md#8-system--sys-audio-timer-tr) |
| `sys.online` | `` | [7. Network — `net`](../Reference/SDK.md#7-network--net) |
| `sys.lang` | `` | [8. System — `sys`, `audio`, `timer`, `TR`](../Reference/SDK.md#8-system--sys-audio-timer-tr) |
| `sys.username` | `` | [8. System — `sys`, `audio`, `timer`, `TR`](../Reference/SDK.md#8-system--sys-audio-timer-tr) |
| `sys.model` | `` | [8. System — `sys`, `audio`, `timer`, `TR`](../Reference/SDK.md#8-system--sys-audio-timer-tr) |
| `sys.firmware` | `` | [8. System — `sys`, `audio`, `timer`, `TR`](../Reference/SDK.md#8-system--sys-audio-timer-tr) |
| `sys.notify` | `title, body?` | [app.json](../Reference/SDK.md#appjson) |
| `sys.open` | `path` | [app.json](../Reference/SDK.md#appjson) |
| `sys.launch` | `id, arg?` | [app.json](../Reference/SDK.md#appjson) |
| `sys.clipboard` | `text?` | [app.json](../Reference/SDK.md#appjson) |
| `sys.log` | `...` | [2. Program structure](../Reference/SDK.md#2-program-structure) |
| `sys.exit` | `` | [8. System — `sys`, `audio`, `timer`, `TR`](../Reference/SDK.md#8-system--sys-audio-timer-tr) |
| `sys.title` | `text` | [8. System — `sys`, `audio`, `timer`, `TR`](../Reference/SDK.md#8-system--sys-audio-timer-tr) |
| `sys.fps` | `` | [8. System — `sys`, `audio`, `timer`, `TR`](../Reference/SDK.md#8-system--sys-audio-timer-tr) |
| `sys.vibrate` | `strength?, ms?` | [8. System — `sys`, `audio`, `timer`, `TR`](../Reference/SDK.md#8-system--sys-audio-timer-tr) |
| `sys.speak` | `text, lang?` | [SDK versions](../Reference/SDK.md#sdk-versions) |
| `sys.stopSpeaking` | `` | [SDK versions](../Reference/SDK.md#sdk-versions) |
| `sys.appid` | `` | [8. System — `sys`, `audio`, `timer`, `TR`](../Reference/SDK.md#8-system--sys-audio-timer-tr) |
| `sys.sdkVersion` | `` | [SDK versions](../Reference/SDK.md#sdk-versions) |
| `sys.share` | `item` | [app.json](../Reference/SDK.md#appjson) |
| `sys.schedule` | `epoch, title, body?, arg?` | [app.json](../Reference/SDK.md#appjson) |
| `sys.unschedule` | `id` | [8a. Links, sharing, scheduled notifications, permissions (SDK 1.4)](../Reference/SDK.md#8a-links-sharing-scheduled-notifications-permissions-sdk-14) |
| `sys.scheduled` | `` | [8a. Links, sharing, scheduled notifications, permissions (SDK 1.4)](../Reference/SDK.md#8a-links-sharing-scheduled-notifications-permissions-sdk-14) |
| `sys.hasPermission` | `name` | [app.json](../Reference/SDK.md#appjson) |
| `sys.requestPermission` | `name, callback?` | [app.json](../Reference/SDK.md#appjson) |
| `sys.memory` | `` | [SDK versions](../Reference/SDK.md#sdk-versions) |
| `sys.appUrl` | `id, arg?` | [SDK versions](../Reference/SDK.md#sdk-versions) |
| `sys.games` | `callback?` | [app.json](../Reference/SDK.md#appjson) |
| `sys.relativeTime` | `epoch, now?` | [SDK versions](../Reference/SDK.md#sdk-versions) |

## timer

| Function | Arguments | Reference section |
|---|---|---|
| `timer.after` | `sec, fn` | [Idle apps — `update` returning false and `ui.requestFrame()` (SDK 1.16; Lua, JavaScript, Python `"python3"`)](../Reference/SDK.md#idle-apps--update-returning-false-and-uirequestframe-sdk-116-lua-javascript-python-python3) |
| `timer.every` | `sec, fn` | [Idle apps — `update` returning false and `ui.requestFrame()` (SDK 1.16; Lua, JavaScript, Python `"python3"`)](../Reference/SDK.md#idle-apps--update-returning-false-and-uirequestframe-sdk-116-lua-javascript-python-python3) |
| `timer.cancel` | `id` | [8. System — `sys`, `audio`, `timer`, `TR`](../Reference/SDK.md#8-system--sys-audio-timer-tr) |

## ui

| Function | Arguments | Reference section |
|---|---|---|
| `ui.button` | `label, x, y, w, h, style?, icon?, enabled?` | [4. Widgets — `ui`](../Reference/SDK.md#4-widgets--ui) |
| `ui.iconButton` | `icon, x, y, w, h, tint?, active?, id?` | [4. Widgets — `ui`](../Reference/SDK.md#4-widgets--ui) |
| `ui.toggle` | `id, value, x, y, w?, h?` | [4. Widgets — `ui`](../Reference/SDK.md#4-widgets--ui) |
| `ui.checkbox` | `label, value, x, y` | [4. Widgets — `ui`](../Reference/SDK.md#4-widgets--ui) |
| `ui.radio` | `label, selected, x, y` | [4. Widgets — `ui`](../Reference/SDK.md#4-widgets--ui) |
| `ui.slider` | `id, value, lo, hi, x, y, w, step?` | [4. Widgets — `ui`](../Reference/SDK.md#4-widgets--ui) |
| `ui.textfield` | `id, text, x, y, w, h?, placeholder?, flags?` | [4. Widgets — `ui`](../Reference/SDK.md#4-widgets--ui) |
| `ui.submitted` | `id` | [Differences from Lua](../Reference/SDK.md#differences-from-lua) |
| `ui.segmented` | `id, items, selected, x, y, w, h?` | [4. Widgets — `ui`](../Reference/SDK.md#4-widgets--ui) |
| `ui.dropdown` | `id, items, selected, x, y, w, h?` | [4. Widgets — `ui`](../Reference/SDK.md#4-widgets--ui) |
| `ui.label` | `s, x, y, size?, color?, font?` | [4. Widgets — `ui`](../Reference/SDK.md#4-widgets--ui) |
| `ui.progress` | `value, x, y, w, h?` | [4. Widgets — `ui`](../Reference/SDK.md#4-widgets--ui) |
| `ui.spinner` | `x, y, r?` | [4. Widgets — `ui`](../Reference/SDK.md#4-widgets--ui) |
| `ui.row` | `id, x, y, w, h, selected?` | [4. Widgets — `ui`](../Reference/SDK.md#4-widgets--ui) |
| `ui.group` | `x, y, w, h` | [4. Widgets — `ui`](../Reference/SDK.md#4-widgets--ui) |
| `ui.separator` | `x1, y, x2` | [4. Widgets — `ui`](../Reference/SDK.md#4-widgets--ui) |
| `ui.beginScroll` | `id, x, y, w, h, contentH, contentW?` | [4. Widgets — `ui`](../Reference/SDK.md#4-widgets--ui) |
| `ui.endScroll` | `` | [4. Widgets — `ui`](../Reference/SDK.md#4-widgets--ui) |
| `ui.hit` | `id, x, y, w, h` | [4. Widgets — `ui`](../Reference/SDK.md#4-widgets--ui) |
| `ui.mouse` | `` | [4. Widgets — `ui`](../Reference/SDK.md#4-widgets--ui) |
| `ui.focus` | `id` | [4. Widgets — `ui`](../Reference/SDK.md#4-widgets--ui) |
| `ui.contextMenu` | `items, callback?` | [4. Widgets — `ui`](../Reference/SDK.md#4-widgets--ui) |
| `ui.alert` | `title, message?, buttons?, callback?` | [4. Widgets — `ui`](../Reference/SDK.md#4-widgets--ui) |
| `ui.prompt` | `title, message?, text?, callback?` | [4. Widgets — `ui`](../Reference/SDK.md#4-widgets--ui) |
| `ui.openFile` | `callback?, exts?, title?` | [app.json](../Reference/SDK.md#appjson) |
| `ui.saveFile` | `callback?, name?, title?` | [app.json](../Reference/SDK.md#appjson) |
| `ui.keyboard` | `text?, callback?, guide?` | [4. Widgets — `ui`](../Reference/SDK.md#4-widgets--ui) |
| `ui.requestFrame` | `` | [SDK versions](../Reference/SDK.md#sdk-versions) |
| `ui.beginFeed` | `id, x, y, w, h, count, options?` | [SDK versions](../Reference/SDK.md#sdk-versions) |
| `ui.feedItem` | `index` | [Feeds: `ui.beginFeed` / `ui.feedItem` / `ui.endFeed`](../Reference/SDK.md#feeds-uibeginfeed--uifeeditem--uiendfeed) |
| `ui.endFeed` | `` | [Feeds: `ui.beginFeed` / `ui.feedItem` / `ui.endFeed`](../Reference/SDK.md#feeds-uibeginfeed--uifeeditem--uiendfeed) |
| `ui.pager` | `id, x, y, w, h, count, options?` | [SDK versions](../Reference/SDK.md#sdk-versions) |
| `ui.richText` | `id, text, x, y, w, size?, options?` | [SDK versions](../Reference/SDK.md#sdk-versions) |
| `ui.measureRichText` | `text, w, size?, options?` | [Feeds: `ui.beginFeed` / `ui.feedItem` / `ui.endFeed`](../Reference/SDK.md#feeds-uibeginfeed--uifeeditem--uiendfeed) |
| `ui.chooseFolder` | `options, callback?` | [SDK versions](../Reference/SDK.md#sdk-versions) |
| `ui.tokens` | `` | [SDK versions](../Reference/SDK.md#sdk-versions) |

Note: `nxui.end` is a registered alias of `nxui.endFrame`.

## Examples for functions that SDK.md only lists in a table

The snippets below are Lua (JavaScript, Python `"python3"` and C use the same names; argument and return shapes per language are in [SDK.md](../Reference/SDK.md)). Each is a fragment: put it inside the callback named in its comment. They show call shape and return handling, not a complete app. For complete apps see the [recipes](../AI/recipes/README.md).

### gfx: shapes, text measuring, clipping, sprites

```lua
-- inside app.draw(w, h)
gfx.color("#4C8DFF")
gfx.rectLine(20, 20, 200, 80, 8, 2)            -- outline: x, y, w, h, radius, thickness
gfx.circleLine(300, 60, 30, 3)                 -- outline circle: x, y, r, thickness
gfx.line(20, 120, 220, 140, 2)                 -- x1, y1, x2, y2, thickness
gfx.lines({20, 160, 80, 200, 140, 160, 200, 200}, 2, false)   -- polyline: flat x,y list, thickness, closed
gfx.poly({300, 120, 360, 160, 300, 200})       -- filled CONVEX polygon
gfx.arc(420, 60, 30, 0, 3.14, 4)               -- arc: x, y, r, a0, a1, thickness
gfx.pie(420, 160, 30, 0, 2.5)                  -- filled sector
gfx.shadow(20, 220, 160, 60, 10, 12, 4)        -- draw BEFORE the shape: x, y, w, h, radius, blur, dy
gfx.color("#FFFFFF"); gfx.rect(20, 220, 160, 60, 10)

local label = "Hello"
local tw = gfx.textWidth(label, 18)            -- width in pixels at size 18
local th = gfx.textHeight(18)                  -- line height at size 18
gfx.text(label, 20, 300, 18)
local paragraph = "A long paragraph that wraps inside a fixed width."
local needed = gfx.measureWrap(paragraph, 200, 16)   -- height the wrapped text needs
local used = gfx.wrap(paragraph, 20, 330, 200, 16)   -- draws it, returns the height

gfx.icon("settings", 300, 320, 24)             -- Material icon centered at x, y

gfx.clip(20, 380, 100, 40)                     -- nestable; always pair with unclip
gfx.text("clipped text that is cut at the box edge", 20, 385, 16)
gfx.unclip()

gfx.alpha(0.5)                                  -- nestable opacity multiplier
gfx.rect(200, 380, 60, 40)
gfx.unalpha()

local sheet = gfx.image("sprites.png")             -- cached by path; nil when missing
if sheet then gfx.drawRegion(sheet, 0, 0, 32, 32, 300, 380, 64, 64, 15) end  -- part of a sprite sheet, angle in degrees
```

### ui: immediate-mode widgets and system dialogs

```lua
-- inside app.draw(w, h); ids must be stable strings
if ui.iconButton("add", 20, 20, 40, 40, nil, false, "toolbar") then addItem() end  -- icon, x, y, w, h, tint, active, idSuffix
checked = ui.checkbox("Enable", checked, 20, 80)            -- returns the new boolean
if ui.radio("Small", size == 1, 20, 110) then size = 1 end  -- returns clicked
ui.progress(0.4, 20, 140, 200)                             -- 0..1, -1 = indeterminate
ui.spinner(260, 150, 12)                                    -- busy indicator at x, y, radius
local h = ui.hit("card", 20, 180, 200, 60)                 -- custom clickable area
if h.clicked then print("card clicked") end                 -- h.hovered, h.held, h.pressed, h.rightClicked, h.doubleClicked, h.dx, h.dy
ui.focus("name")                                            -- give the text field "name" keyboard focus

function onRename()
  ui.prompt("Rename", "New name:", "Untitled", function(text) if text then name = text end end)
  ui.openFile(function(path) if path then load(path) end end, {".txt", ".md"}, "Open a note")
  ui.saveFile(function(path) if path then save(path) end end, "note.txt", "Save note")
  ui.keyboard(name, function(text) if text then name = text end end)   -- system on-screen keyboard
end
```

### g3d: meshes, models, lights, capabilities

```lua
-- app.load
local cube = g3d.mesh("cube")
g3d.setColor(cube, "#FFB347")                 -- base color of a mesh
g3d.flat(cube, true)                           -- flat shading; false = smooth
local tex_ok = g3d.setTexture(cube, "wood.png")   -- true when the file exists (GPU path only)
local path = g3d.texture(cube)                 -- current texture path, nil when none
local tris = g3d.triangles(cube)               -- triangle count
local statue = g3d.load("statue.obj", 2)       -- .obj/.stl, centered and scaled to size 2; nil, err on failure
local gpu = g3d.gpu()                          -- true when 3D renders on the GPU
local caps = g3d.caps()                        -- {gpu, pbr, hdr, shadows, instancing, msaa, maxLights, ...}
local info = g3d.rendererInfo()                -- {name, version, backend, renderer}

local id1 = g3d.addLight({type = "point", x = 0, y = 3, z = 0})   -- fields: see the g3d.addLight table in SDK.md
local id2 = g3d.addLight({type = "point", x = 4, y = 3, z = 0})
local all = g3d.lights()                       -- list of lights with their current values
g3d.removeLight(id1)                           -- false for an unknown id
g3d.clearLights()                              -- removes every light of the app

-- models with animation
local hero = g3d.model("hero.glb")
local minfo = g3d.modelInfo(hero)              -- record describing the model (clips, nodes)
g3d.modelPlay(hero, "walk", true, 1.0, 0.2)    -- clip, loop, speed, fade seconds
g3d.modelUpdate(hero, 1 / 60)                  -- advance the animation (call every frame)
local t = g3d.modelTime(hero)                  -- playback time; pass a number to seek
local clip = g3d.modelClip(hero)               -- current clip name
local playing = g3d.modelPlaying(hero)
local x, y, z = g3d.modelNode(hero, "hand")    -- node position in model space
local m = g3d.modelNodeMatrix(hero, "hand")    -- node matrix, for g3d.drawMatrix
g3d.modelStop(hero, 0.2)                       -- fade out
g3d.free(hero); g3d.free(cube)                 -- release meshes and models
```

### fs, store: files, folders, saves

```lua
fs.write("note.txt", "hello")                  -- app data folder; false on failure
fs.append("note.txt", "\nworld")
local text = fs.read("note.txt")               -- nil when missing
if fs.exists("note.txt") and not fs.isdir("note.txt") then
  fs.mkdir("backup")
  fs.copy("note.txt", "backup/note.txt")
  fs.rename("backup/note.txt", "backup/note-1.txt")
  for _, e in ipairs(fs.list("backup")) do print(e.name, e.dir, e.size) end
  fs.remove("backup/note-1.txt", false)         -- false (default) = to the Trash
end
local abs = fs.path("note.txt")                -- absolute path of an app-relative path
local data_dir = fs.dir("data")                -- "data", "bundle", "cache", "home", "documents", "desktop", ...
store.set("best", 42); store.save()            -- store.save forces a write (also automatic)

-- kept folders (after ui.chooseFolder with remember)
for _, f in ipairs(fs.folderGrants()) do print(f) end
if fs.folderGranted("/some/kept/folder") then fs.revokeFolder("/some/kept/folder") end

-- save folder and backup slots
local save_dir = fs.savePath()                 -- created on demand
fs.saveBackup("before-boss", function(ok, err) end)
local slots = fs.saveBackups()                 -- list of slot names
fs.saveRestore("before-boss", function(ok, err) end)
fs.saveDeleteBackup("before-boss", function(ok, err) end)
```

### sys, audio, input, timer

```lua
local d = sys.date(sys.epoch())                -- {year, month, day, hour, min, sec, wday, yday, epoch}
local lang, user, model, fw = sys.lang(), sys.username(), sys.model(), sys.firmware()
sys.title("My window " .. lang)                -- window title
local used, limit = sys.memory()               -- script heap bytes and its limit
print(sys.sdkVersion(), sys.fps())
sys.clipboard("copied text")                   -- write; sys.clipboard() reads
sys.speak("Hello", "en")                       -- text to speech; sys.stopSpeaking() cancels
sys.stopSpeaking()
if not sys.hasPermission("notifications") then
  sys.requestPermission("notifications", function(granted) end)
end
local id = sys.schedule(sys.epoch() + 3600, "Reminder", "Stretch")   -- needs "notifications"
for _, item in ipairs(sys.scheduled()) do print(item.id) end
sys.unschedule(id)                             -- true when it was pending
-- sys.exit() closes the window

local ch = audio.tone(440, 0.2, 0.3, "sine")   -- freq, seconds, volume, wave
audio.stop(ch)
audio.music("theme.ogg"); audio.musicPause(true); audio.musicPause(false); audio.musicStop()

-- inside app.update(dt)
if input.released("a") then print("A released this frame") end
if input.touch() then showTouchHints() end     -- true while the user is on the touch screen
if input.action("select") then confirm() end   -- mapped OS actions: select, back, context, search, nav_up, ...
input.relativeMouse(true)                      -- capture the mouse for a camera; false ends it
local dx, dy = input.mouseDelta()
for p = 0, input.padCount() - 1 do
  if input.padDown(p, "a") then print("pad", p, "pressed A") end
end

local once = timer.after(2.0, function() print("two seconds") end)
local tick = timer.every(1.0, function() print("tick") end)
timer.cancel(tick)
```

### net, gfx.imageState

```lua
local sock = net.ws("wss://example.com/socket")      -- needs the "network" permission
net.wsSend(sock, "hello")
-- inside app.update
for _, ev in ipairs(net.wsPoll(sock)) do print(ev.type) end
if net.wsState(sock) == "open" then net.wsClose(sock, 1000, "bye") end
net.clearCookies()                                   -- forget cookies of this app
net.clearCache()                                     -- drop the HTTP cache of this app

-- inside app.draw
local img = gfx.imageUrl("https://example.com/a.png", 256)
if not img then
  local state = gfx.imageState("https://example.com/a.png", 256)   -- "loading", or the failure reason
end
```

### phys, nav: collision world and path finding

```lua
local W = phys.world()
local floor = phys.addBox(W, 0, -0.5, 0, 20, 0.5, 20)
local tri = phys.addMesh(W, {0,0,0, 4,0,0, 0,0,4}, {1, 2, 3})      -- static triangle mesh (Lua indexes from 1)
phys.setPos(W, tri, 1, 0, 0)                      -- move it
local p = phys.pos(W, tri)                        -- {x, y, z}
phys.setLayer(W, tri, 2)
local hits = phys.raycastAll(W, 0, 5, 0, 0, -1, 0, 20)             -- every hit, nearest first
local s1 = phys.sweepSphere(W, 0, 2, 0, 0.3, 1, 0, 0, 10)          -- moving sphere, first contact
local s2 = phys.sweepCapsule(W, 0, 0, 0, 0.35, 1.8, 1, 0, 0, 10)   -- standing capsule
local ids = phys.overlap(W, 0, 1, 0, 1.0)             -- ids touched by a sphere
local st = phys.stats(W)                              -- {bodies, controllers, triggers, triangles, memory, budget}
phys.remove(W, tri)

local N = nav.bake(W, {cell = 0.5})
-- inside app.update(dt), after nav.state(N).state is no longer "baking"
local path = nav.path(N, -5, 0, 0, 5, 0, 0)           -- {found, partial, length, cost, points}
local spot = nav.snap(N, 0.2, 3, 0.2, 1.5)            -- nearest walkable point or nil
local door = nav.block(N, 2, 0, 0, 1)                 -- close a spot; returns an id
local mud = nav.cost(N, -2, 0, 0, 1.5, 4)             -- walking cost x4 inside the cylinder
nav.unblock(N, door); nav.unblock(N, mud)
local agent = nav.agent(N, -5, 0, 0)
nav.stop(N, agent); nav.removeAgent(N, agent)
nav.cancel(N)                                         -- stop a running bake
nav.free(N); phys.free(W)                             -- free the grid, then the world
```

### nxui: scrolling, canvas, badges, dropdowns, virtual lists, dialogs

```lua
-- inside app.draw(w, h)
nxui.begin(w, h)
nxui.column("root", 8)
  nxui.badge("b1", "New", nil)                       -- optional RGBA color
  mode = nxui.dropdown("mode", {"Easy", "Hard"}, mode)           -- 0-based selected
  row = nxui.virtuallist("files", items, 32, 240, row)           -- items, rowHeight, viewHeight, selected (0-based, -1 none)
  scroll_y = nxui.scrollBegin("log", 300, 120, scroll_y)
    nxui.label("l1", "A scrolling line")
  nxui.scrollEnd()
  nxui.canvasBegin("view", 300, 160)
    gfx.color("#4C8DFF"); gfx.circle(150, 80, 40)    -- custom drawing inside the reserved box
  nxui.canvasEnd()
  if show_quit and nxui.dialog("quit", "Quit?", "Unsaved work is lost.", "Quit", "Cancel") then
    show_quit = false                                 -- true after a dialog button click; keep your own confirm state
  end
nxui.columnEnd()
nxui.endFrame()                                       -- nxui["end"] is an alias of endFrame
-- host-driven pointer (embedding NXUI in a custom surface): nxui.feedPointer(x, y, down, pressed, released)
```


## Coverage

280 registered functions listed.
