# BlockCraft

An endless voxel sandbox for Nexvyn OS: biomes, Minecraft-style caves and ravines, villages, day and night, weather
and animals. Mine, craft and build in Survival, survive nights with zombies, skeletons and the glowing Puffcap, or fly
freely in Creative. The world engine (chunks, generation, light, meshes, saving) runs natively through `g3d.voxels`;
the game is JavaScript.

| | |
|---|---|
| ID | `com.sonerx7.blockcraft` |
| Language | JavaScript |
| SDK | min 1.16, target 1.16 (multitouch, pbr renderer, relative mouse) |
| Permissions | none |

## 1.2.0 update

- **HDR graphics** on the pbr renderer (NexGFX): the whole world is drawn in HDR with cinematic (ACES) or filmic tone
  mapping and bloom. Torches, lava and fire glow, and eye adaptation opens the picture up in caves and dazzles you for
  a moment when you step back into daylight.
- **God rays:** real 3D light shafts fall through gaps in forest canopies, cave mouths and ravines, hidden by the
  terrain in front of them. They are warm at dusk and pale at noon.
- **Lava glow** over open lava, **sun glare and lens flare** that follow how much of the sun is really visible through
  leaves and terrain, and a vignette.
- **Five graphics profiles** (Fast, Balanced, Fancy, Ultra, Cinematic) and a settings screen with four tabs: picture,
  effects (HDR, tone mapping, bloom, eye adaptation, god rays, lava glow, sun glare, vignette, particles,
  anti-aliasing, brightness), sound and game, and touch. Render distance goes up to 10 chunks.
- **True multitouch:** move, look, jump and break at the same time. A floating joystick (push to the top edge to
  sprint), look anywhere, tap to use or place, hold to break with a progress ring, flying buttons, a long press on a
  hotbar slot to drop, and Bedrock-style split controls (crosshair aiming with break and place buttons) as an option.
- **Bedrock-style crafting:** a recipe book with Construction, Equipment, Items and Nature tabs, search, a craftable
  filter, one tap to craft one or as many as possible, plus the classic grid. Furnace, chest and crafting table
  screens and the Creative inventory are redesigned.
- **Caves:** the native spaghetti and cheese caves are no longer overlaid with a second tunnel system in new worlds;
  they get surface cave mouths and deep ravines instead. Every chunk is cleaned after carving: no floating stone
  specks, sand or gravel over a void, plants over holes, or water and lava walls standing in the air.
- **Physics fixes:** water and lava no longer stay frozen in the air after several TNT blasts (block updates were being
  dropped). Explosions follow Minecraft's ray model with blast resistance: dirt opens wide craters, stone resists,
  obsidian and water stop the blast, and TNT that goes off in water leaves the blocks alone. Sand and gravel fall as
  blocks again.
- **Minecraft-style menus and HUD:** new title screen with splash text, Game Menu with Photo mode, and a survival HUD
  with armor, hearts, hunger, air, the green experience bar and level, the off-hand slot and the hotbar. Experience
  comes from mining ores and defeating mobs; toasts announce new recipes and advancements.
- **Armor and shield:** leather, gold, iron and diamond armor with Minecraft's damage reduction and durability, and a
  shield for the off-hand.
- **18 texture packs:** default, vibrant, smooth HD, modern, elite, retro 8-bit, wild, medieval, toon, neon, pastel,
  autumn, winter, noir, desert, sketch, nether and ocean, chosen from the title screen.
- **Villagers and animals:** villagers follow a day: work at their job sites, farmers harvest and replant, they meet at
  the well, go home at night and close the doors, and flee from zombies. Animals wander safely, never get stuck, panic
  when hurt and follow a player holding their food. A shared path finder keeps every mob out of walls, pits and lava.
- **Painted sky:** soft clouds that drift and glow at sunrise and sunset, a soft sun glare and screen-space sun rays
  that streak past trees, towers and hills.
- **Better worlds:** flower fields, denser forests with bushes, boulders and small ponds in new worlds.
- Text fields use the Nexvyn OS keyboard. Esc or B closes the inventory without opening the pause menu. A USB mouse
  looks around with relative mouse motion. Paused games stop redrawing (SDK 1.16 frame pacing).

Worlds and settings from earlier versions are kept; caves in existing worlds stay as they were.

## Controls

| | Controller | Keyboard and mouse | Touch |
|---|---|---|---|
| Move | left stick (click: sprint) | WASD, Ctrl: sprint | floating joystick, push to the edge to sprint |
| Look | right stick | mouse / arrow keys | drag anywhere |
| Break / attack | ZR | left click / F | hold |
| Use / place | ZL, A | right click / G | tap |
| Jump / fly | B (double tap in Creative: fly) | Space | jump button |
| Sneak | right stick click | Shift | sneak button |
| Fly up / down (Creative) | hold B / hold right stick click | Space / Shift | fly buttons |
| Inventory | X | E | backpack button |
| Hotbar | L / R | 1-9, wheel | tap a slot, hold to drop |
| Pause | + | Esc | pause button |

## Versions

| Version | Changes |
|---|---|
| 1.3.0 | World types and create options, dungeons/mineshafts/stations/pyramids/igloos, Fire Realm, circuits, Minecraft Java import, achievements, 360 sky |
| 1.2.3 | Mega TNT, Plasma TNT, flamethrower, Switch-optimized default profile, regrouped graphics settings, smoother exploring |
| 1.2.2 | Smooth flat sun shadows, stone sounds no longer metallic, faster chunks, flint and steel and TNT in Creative |
| 1.2.1 | Smoother on the console, steady tiled sun shadows, recorded block sounds (Kenney CC0), better torch light, missing texts fixed |
| 1.2.0 | HDR graphics, sun rays, multitouch, Bedrock-style crafting, Minecraft-style HUD with XP and armor, 18 texture packs, villager and animal AI, cave and physics fixes |
| 1.1.2 | Play works again on the current system; 3D resources freed the safe way |

## Licenses

See the repository's [LICENSE](../../../../LICENSE) and [THIRD_PARTY_NOTICES.md](../../../../THIRD_PARTY_NOTICES.md).

Block, door and click sounds: Kenney (kenney.nl), CC0 1.0 (packs Impact Sounds, RPG Audio, Interface Sounds), built with `tools/make_cc0_sounds.py`. See THIRD_PARTY_NOTICES.md.
