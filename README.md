# Aetherfall · Rise of the Hollow Tide

An original open-world fantasy MMORPG-style game in a single file: open `index.html` in any modern browser for single-player (works offline; Three.js is embedded), and it's automatically online in one shared world, with no server to host (see Multiplayer below).

- **World:** one seamless continent with three zones (The Thornwood, Saltmere Coast, The Ember Wastes), three cities, roads, waystones for fast travel, a day/night cycle and a Skyhorn mount.
- **Characters:** character creator with 5 ancestries, 2 body types, height, skin, 6 hairstyles, hair and eye colors.
- **Jobs:** 7 switchable jobs, each levelled separately to 30: Warden and Berserker (tanks), Mender and Starseer (healers), Duelist, Ranger and Spellweaver (DPS). Combat uses a 2.5s global cooldown, combos, cast times, oGCD abilities, enmity and ground telegraphs.
- **Content:** a 15-quest main story, 9 side quests, rifts (dynamic world events with gold/silver/bronze rewards), 3 four-player dungeons and an eight-player trial, all filled with AI party members through the Expedition Board. Bosses use cones, donuts, line attacks, stack and spread markers, tankbusters, adds and enrage timers.
- **Living world:** simulated adventurers that wander, fight, emote and chat.
- **Economy:** gear tiers with item levels, shops, gathering nodes, and a crafting minigame with high-quality (HQ) results.
- **Controls:** WASD to move, drag the mouse to look, click or Tab to target, 1–0, - and = for actions (add Shift for the second bar), F to interact, R to mount, and C/I/K/J/M/B for menus. Press H in-game for the full list.
- **Saving:** autosaves to browser storage every 30 seconds (a "✔ Autosaved" note appears), and also when the tab is hidden or closed. You can export or import a save from the system menu (Esc).
- **Fullscreen:** on by default. The game goes fullscreen on your first click or key press (browsers require that), and you can turn it off in the system menu.
- **Guidance:** a gold waypoint always marks where to go next: a beacon in the world, a trail of glowing motes, an on-screen pointer with distance, and a **Next** line in the quest tracker. It covers story and side quests, gathering, training spots when you need levels, the Expedition Board, and progress inside dungeons. Tap or click a quest in the tracker, or use **Track** in the journal, to choose which quest it follows. Quest givers' **!** markers are visible from far away.
- **Gamepad:** use the left stick to move and the right stick to look. A interacts, B cancels, X jumps and Y mounts. Hold LT or RT with the face buttons or D-pad to fire hotbar actions, as on a cross hotbar. RB targets, Start opens the system menu (which links to every window) and Back opens the map. Every screen works with a controller: the title, creator, dialogue, shops, crafting, inventory and equipment, jobs (including assigning actions to the hotbar), the map (with a list of waystones to travel to), expeditions, and emotes and quick chat (Start menu). Menus are navigated with the D-pad or stick, A and B. Press H in-game for the full layout.
- **Mobile:** plays on phones and tablets. Drag the left side of the screen to move, drag the right side to look, pinch to zoom and tap to target or talk. On-screen buttons cover jump, target, mount, auto-run and switching hotbars, and the Menu button opens every window. The layout fits landscape and portrait, and graphics default to Low on touch devices. Landscape is recommended. Connecting a controller hides the touch buttons.
- **Art:** artist-made, animated 3D characters, enemies, buildings, trees, props and a modular dungeon kit, embedded in the file (about 7.8 MB). Rendering adds bloom, color grading, FXAA, optional ambient occlusion, a shaded ocean with shoreline foam, wind-swept grass and textured terrain. Graphics quality (Low/Medium/High) is in the system menu.
- **Credits:** KayKit Character Pack: Adventurers and Skeletons, Medieval Hexagon Pack and Dungeon Remastered by Kay Lousberg (CC0). Fox model by PixelMannen (CC0), rigged and animated by tomkranis (CC-BY 4.0), from the Khronos glTF sample assets. Three.js and meshoptimizer (MIT).

To play in the browser without downloading, enable GitHub Pages for this repository (Settings → Pages → deploy from the `main` branch, root folder).

## Long-term content (endgame)

Open the **Adventure Log** with **Y**, the **Log** button, Menu → Log on touch, or Start → Adventure Log on a controller.

- **Daily and weekly challenges:** three new goals each day and each week, generated for your level. They reward Starmarks, experience, gold and Aether Shards, plus a bonus for finishing all three dailies.
- **Hunt marks:** 9 named elites (ranks B, A and S, three per zone) that return on real-time timers from 6 minutes to an hour, even while you're offline. They're shown on the minimap and can be tracked with the waypoint. Each can drop a rare companion.
- **Hard and Mythic+ expeditions** (level 30): every dungeon and the trial at level 30. Hard drops gear already upgraded to +3, plus Aether Shards. **Mythic +N** has no top level: each step makes enemies tougher and gives better pre-upgraded gear and more Starmarks. Your best level per dungeon is recorded.
- **The Endless Spire** (level 30): randomly generated floors that never end, getting tougher each floor, with a boss every 5. You can start at your recent checkpoint floors. Rewards are Starmarks, shards and upgraded gear.
- **Gear upgrades:** spend Starmarks and Aether Shards to raise any equipped piece up to +20 (+6% stats per level).
- **Mastery:** after level 30, all experience goes into Mastery levels, which have no cap (+0.5% power and vitality each, with Starmarks every 5 levels).
- **91 achievements** covering combat, quests, every job, Hard/Mythic, the Spire, hunts, rifts, crafting, gathering, gold, challenges, collections, friends and parties. Many award **titles**, which show on your nameplate to other players.
- **Collection:** 14 companion pets that follow you, 8 mount colors, and titles. Each piece comes from a hunt, an achievement, a Spire milestone or the shop.
- **Starmark Shop:** gear upgrades, Aether Shards, potions, item-level-40 equipment caches, companions, mount colors and a title.

Rough time to complete everything: roughly 40–50 hours for the story, all jobs, crafting and gear, plus open-ended Mythic+, Spire, Mastery and collection goals that don't run out.

## Multiplayer: one shared world, nothing to host

Open `index.html` from anywhere (a downloaded file, GitHub Pages, any web host) and you're online. There's no server to run and nothing to install. Every copy of the game connects to free public MQTT relays over secure WebSockets (EMQX, HiveMQ and Mosquitto, with automatic failover), the same approach Breeze chat in Cirrus uses.

Choose a world in **Social (O) → Connection**:

| World | Who you play with |
|---|---|
| **Shared online world** (default) | Everyone playing Aetherfall, anywhere. |
| **My local network** | Only people on the same network: home, school or a LAN party. Detected through your public IP, like Breeze's "This network". |
| **Private world** | Only people who enter the same world name and password. |
| **Dedicated server** | Someone's `server.js` (optional, see below). |
| **Offline** | Single-player. |

What's shared:

- **The world:** players see each other move, fight, emote and ride. The day/night clock is the same for everyone. World monsters share their health, deaths and respawns; kill credit goes to everyone who hit the monster, plus party members within range.
- **Friends:** send requests by name or from a player's menu, then accept or decline. The list shows who's online and where. Private chat with `/w Name message`, and `/r` to reply. Friends are saved with your character.
- **Parties (up to 8):** invite players, or create a **public party** with a title that anyone can join from Social → Party. Party chat with `/p`. Members show in party frames and as green map dots. "Gather party to me" lets members travel to you, and leaders can hand over leadership or remove members. If the leader drops out, the next member takes over.
- **Gifts:** send items and gold with **Send…** in the inventory or from Social. Gifts to offline friends wait on the relay until they next play in that world.
- **Also:** inspect other players' gear, `/say` (nearby), `/shout`, `/who`, `/invite Name`, `/friend Name`, `/leave`.

**Privacy:** all traffic is encrypted (AES-GCM) with a key derived from the world. Whispers, invitations and gifts are end-to-end encrypted between players (ECDH). Advanced users can point the game at their own MQTT relay from the Connection tab.

### Optional: a dedicated server (`server.js`)

If you'd rather not use the public relays, run `node server.js` (Node 18+, no dependencies). It hosts the game page and one persistent world. Everyone opens the address it prints, for example `http://192.168.1.20:8080` on a LAN; the game detects the server and connects to it automatically. It can also be deployed online; `render.yaml` sets up Render with New → Blueprint. Friends and pending gifts are stored in `world-data.json`.

### Limits

- **Dungeons and the trial** are still played with AI party members. Real party members don't share an instance yet.
- **Rifts** are per-player.
- **Monster movement** runs on each player's device. Health, deaths and respawns are shared, but a monster may stand in slightly different places on different screens.
- **Without internet** there's no multiplayer through the relays. A LAN with no internet access needs `server.js` running on one computer.
- **Cheating:** the game trusts each player's copy, so there's no anti-cheat. Play in a private world with people you trust if that matters.
