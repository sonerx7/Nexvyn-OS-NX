# Nex IP TV

A Nexvyn OS IPTV player for M3U/M3U8 URL and file playlists, direct HTTP(S) streams, and Xtream Codes accounts. Browse live TV, films, series and episodes, filter groups, search, mark favourites, and play in a full-window view. The home screen offers a free Mux HLS demonstration and public Türkiye/news lists from iptv-org.

| Field | Value |
|---|---|
| ID | `com.sonerx7.nex-ip-tv` |
| Runtime / SDK | JavaScript / 1.9 minimum, 1.16 target |
| Permission | `network`: fetch user-selected playlists, provider catalogues and streams |
| Languages | English, Turkish, German, Spanish, French, Japanese, Korean, Chinese |
| License | GPL-3.0-or-later |

## Use

First launch opens a setup screen with 24 country playlists from iptv-org, a demo, and a path to add a personal IPTV source. Country playlists can also be opened from the home screen. Channel logos and artwork use HTTPS image URLs supplied in M3U and Xtream metadata when available.

Select **Add source**, then M3U/M3U8, Xtream Codes or Stream URL. Xtream accepts a server (including port/subdirectory) and credentials, or a `player_api.php`/`get.php` URL containing credentials. Select **Connect**. For a local M3U file use **Import M3U file**; picker access needs no broad filesystem permission. Remote HLS manifests remain single streams, never lists of media segments. Local HLS manifests with relative segments require their original web URL.

**Remember source** is off by default. Turn it on to retain the source across restarts. Saved URLs, credentials and imported playlist contents are stored unencrypted in this app's device storage; Remove deletes the saved source. HTTP also transmits credentials without encryption. Favourites store source/item identifiers, not stream URLs or passwords. No analytics, proxy service, credential logging or automatic login on startup. Public sample requests start only after selecting them.

Use shared system controls with touch, mouse, keyboard or the controller cursor. Search and group filtering apply to the current catalogue. Star buttons toggle favourites. Previous/Next below the list change pages; player controls change streams. Film/episode seeking is available when the system player reports a finite duration. Losing focus pauses playback; suspend cancels requests and pauses playback. Resume never starts sound automatically.

Use the source selector above the search field to switch playlists from the browser. The home screen lists the last 12 channels or films that started playing. Select an entry to open it from the current provider catalogue. Recent entries for temporary sources stay in the session. Saved history contains display names and identifiers for public and explicitly remembered sources.

## Scope and limits

- Xtream live, VOD, series catalogues and episode playback. M3U metadata/group titles and relative HTTP(S) links.
- Playback uses Nexvyn's `media` engine: HTTP(S), HLS and supported progressive media. This is not a guarantee that every provider codec/container works. DASH, RTSP, UDP, provider-specific headers, catch-up, XMLTV/EPG, downloads and DRM are not implemented.
- Maximum 32 sources, 20,000 entries per catalogue, 6 MB per response/playlist and 2,000 favourite identifiers. Requests time out after 25 seconds; redirects are disabled to avoid sending account query credentials to an unexpected server. Use the provider's final endpoint URL.
- Public channel availability and regional restrictions can change. No subscription channels or accounts are supplied. Only add sources you have permission to access.
- The store screenshots show Nex IP TV running in Nexvyn OS 1.4.1 in an emulator. Physical Switch playback, CJK layout and controller interaction require separate testing.

## Development and verification

From the repository root:

```text
node --test Tools/tests/nex_ip_tv.test.mjs Tools/tests/nex_ip_tv_ui.test.mjs
python SDK/Tools/nxv/nxv_i18n.py --check Store/Apps/media/nex-ip-tv/source
python SDK/Tools/nxv/nxv.py check Store/Apps/media/nex-ip-tv/source
python Tools/build_store.py
python Tools/build_store.py --check
```

## Sources and licenses

Original SDK implementation, GPL-3.0-or-later (repository LICENSE). The selected icon was created with the built-in image generation tool for Nex IP TV; its master and prompt are in `artwork/`. `Tools/tests/build_nex_ip_tv_assets.py` rebuilds translation metadata without replacing the selected icon.

The studio photograph was generated for Nex IP TV setup. See `artwork/STUDIO.md` for its prompt.

[Extreme InfiniTV](https://github.com/infinitel8p/Extreme-InfiniTV), GPL-3.0-or-later, was reviewed as a feature reference. No upstream code, branding or assets are bundled; its Svelte/Tauri application is not compatible with the Nexvyn QuickJS SDK.

[Mux test streams](https://test-streams.mux.dev/) supplies the linked Big Buck Bunny 480p HLS demo; no video is redistributed. [iptv-org](https://github.com/iptv-org/iptv), Unlicense, supplies the linked public playlist indexes. Streams belong to their respective owners.

| Version | Changes |
|---|---|
| 1.0.0 | Initial Nex IP TV release: M3U, Xtream live/VOD/series, public samples, favourites, player and eight languages. |
| 1.0.1 | Redesign the home, source setup and channel browser; correct the SDK requirement; add four runtime screenshots. |
| 1.0.2 | Add recently watched, in-player source switching, and channel rows with group details. Refresh the store screenshots in light and dark mode. |
| 1.1.0 | Add first-run setup, 24 country playlists, real channel logos, and a wider player with compact controls. |
