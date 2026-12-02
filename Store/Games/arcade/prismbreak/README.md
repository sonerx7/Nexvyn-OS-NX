# Prismbreak

An original neon 3D hover-runner. A wedge-shaped skiff races down a five-lane crystal causeway while a prism storm
breaks around it: dodge magenta spires and amber blocks, chain floating shards, bank boost energy and smash through
the next barrier.

Prizma Akını, sıfırdan yazılmış neon bir 3B hover-runner. Kama biçimli skiff, beş şeritli kristal pistte ilerlerken
çevresinde prizma fırtınası kopar: macenta dikitlerden ve amber bloklardan kaç, yüzen parçaları zincirle, boost
enerjisi biriktir ve sıradaki bariyeri parçala.

| | |
|---|---|
| Id | `com.sonerx7.prismbreak` |
| Language | Lua 5.4 |
| Min SDK | 1.9 |
| Category | games / arcade |
| Permissions | none |
| Input | controller, keyboard, touch |
| Version | 1.0.0 |

## Controls

- **Controller:** left stick or D-pad steers, A boosts, + pauses.
- **Keyboard:** A/D or left/right steers, Space or Enter boosts, Esc or P pauses.
- **Touch / mouse:** drag horizontally to steer, tap to boost, tap the top-right corner to pause; right-click pauses
  on desktop.

## Features

- g3d PBR rendering with directional sun, shadow maps, bloom, fog and a parallax starfield
- Five-lane crystal causeway, gate arches, recycled pylons and a warm/cool complementary palette
- Shard chains, boost energy, three shields, rising speed and a saved best score
- Procedural glass arpeggio soundtrack and layered impact/boost effects
- Music, effects, rumble and screen-shake settings; eight-language interface
- Controller, keyboard and touch input; runs fully offline

## Validation

Validated in the test emulator with Nexvyn OS 1.4.4 at 55-60 FPS. Automated scenarios passed the title, play, boost,
settings, pause, game-over and retry screens with no Lua errors, crashes or blank frames. Real-hardware validation is
still pending.

## Licenses

The game code, geometry, icon and every runtime effect are original work by Soner Çakır (sonerx7), released under the
GPL-3.0-or-later license. All audio is synthesized at runtime with `audio.tone`; no third-party art, audio or model
assets are used.
