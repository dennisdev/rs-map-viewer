# RuneScape Map Viewer

[Website](https://osrs.world) | [Discord](https://discord.gg/WfEWPE5wUd)

A webapp for exploring current and historical versions of RuneScape.

<img src="screenshots/lumbridge.png" alt="Lumbridge">

## Running locally

```
$ git clone https://github.com/dennisdev/rs-map-viewer.git
$ cd rs-map-viewer
$ npm install
$ npm run download-caches
$ npm start
```

The music, location and transport data in `public/data/` is generated from upstream sources by
`npm run generate-world-data` (see `scripts/world-data/generate.ts`).

## Credits

- Jagex
- [RuneLite](https://github.com/runelite/runelite)
- [OpenRS2 Archive](https://archive.openrs2.org/) - Caches
- [RuneScape Archive](https://rs-archive.github.io/) - Caches
- [OSRS Wiki](https://oldschool.runescape.wiki/) - Item spawns, music tracks and areas, locations
  (partly via [parsed-osrs](https://github.com/Flipping-Utilities/parsed-osrs))
- [Shortest Path](https://github.com/Skretzo/shortest-path) - Transports and teleports
- [2004scape](https://github.com/2004scape/Server) - Npc spawns
- [2009scape](https://gitlab.com/2009scape/2009scape) - Npc spawns
- [RuneStar](https://github.com/RuneStar/fonts) - Fonts
- [Blurite](https://github.com/blurite/pathfinder) - Some pathfinding stuff
- [RuneApps Model Viewer](https://github.com/skillbert/rsmv) - Some procedural texture stuff
