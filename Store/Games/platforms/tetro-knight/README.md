# Tetro Knight

Tetro Knight mixes a falling-block tower with a side-scrolling climb. Build a tower with seven tetrominoes, then
climb the structure you made: collect coins, open the golden door, stomp goombas and stay ahead of the rising lava.
Clear a floor to choose one of three upgrades and descend deeper.

Tetro Knight, düşen blok kulesini yandan kaydırmalı bir tırmanışla birleştirir. Yedi tetrominodan kule kur, sonra
kurduğun yapıya tırman: para topla, altın kapıyı aç, goombaları ez ve yükselen lavın önünde kal. Katı bitir, üç
yükseltmeden birini seç ve daha derine in.

| | |
|---|---|
| Id | `com.sonerx7.tetroknight` |
| Language | Lua 5.4 |
| Min SDK | 1.13 |
| Category | games / platforms |
| Permissions | none |
| Input | controller, keyboard, touch, mouse |

## How a run works

1. **Build:** seven-bag tetrominoes fall into a 10×20 well. Rotate, hold one piece, read the next five and clear
   lines. After at least three blocks you can press Enter and start climbing; nine to fourteen blocks start it
   automatically.
2. **Climb:** the tower you built is the level. Coins are placed on reachable ledges; collect enough to open the
   golden door at the top, stomp goombas, and keep moving as the lava rises.
3. **Upgrade:** every cleared floor offers one of three upgrades (heart, boots, spring, double jump, magnet, shield,
   greed, slow time, line master, star power), then the next floor starts.

## Controls

- **Controller:** D-pad or left stick moves; A rotates in the build and jumps in the climb; B rotates
  counter-clockwise; Y hard drops; X holds; + pauses.
- **Keyboard:** arrows or WASD move; Up/X rotates or jumps; Space hard drops or jumps; Z rotates counter-clockwise;
  C holds; Enter starts the climb; P or Esc pauses.
- **Touch:** on-screen buttons for move, rotate, drop, hold, climb and jump; tap the upgrade cards.

## What's new in 1.0

- Tetris build phase with SRS rotation, wall kicks, hold, ghost, next queue and line clears
- Mario-style platforming on the tower you built, with coins, goombas, a golden door and rising lava
- Roguelike floors, ten upgrades, saved best floor and best score
- Controller, keyboard, touch and mouse; eight-language interface

## Versions

| Version | Changes |
|---|---|
| 1.0.0 | First release |

## Licenses

The game code is original work by Soner Çakır (sonerx7) and is released under the MIT license. All graphics are drawn
at runtime with the Nexvyn OS `gfx` API; all music and sound effects are synthesized at runtime with `audio.tone`. No
third-party assets are used.
