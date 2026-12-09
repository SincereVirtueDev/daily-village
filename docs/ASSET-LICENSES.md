# Asset provenance and licensing

The repository already declared BSD-3-Clause in package metadata; the root LICENSE now supplies the corresponding text and collective contributor notice. Original project source and SVG/audio assets are distributed under that project license. On November 30, 2026 the owner confirmed rights to the code/assets. This is an owner attestation, not an independent ownership certification; dependency notice review remains open.

| Asset | Source and use |
| --- | --- |
| House, rice, bamboo, well, path, pond, rock and eraser | Original inline SVG symbols in src/client/game.html, created/refined in this repository. No commercial game character or downloaded game asset is included. |
| Inline launch landscape | Original vector rice terraces, tiled house, bamboo and lotus pond in src/client/index.html; no downloaded or generated bitmap. |
| Hero landscape and connected road geometry | Original scene reusing the same village symbols; path geometry generated in public/client.mjs. No external rendering service is used. |
| Home welcome landscape / achievement cards | December 2 composition in game.html and shared public/awards-ui.mjs reuses the original house/rice/bamboo/pond SVG symbols; no downloaded or generated bitmap. |
| Typography | Local Inter if available, then system sans-serif. No font file is downloaded or redistributed. |
| Placement, invalid, goal, completion and achievement effects | Runtime sine-wave synthesis through Web Audio; no third-party recording. Effects start off. No music track is shipped. |
| Icons | Text symbols and original inline SVG controls; no downloaded icon pack. |
| Screenshots | Captured from actual local UI interaction, using solver witnesses. These are local-preview evidence, not Reddit deployment or real-player statistics. |

No reference mockup image accompanied the attachment, so exact correspondence cannot be claimed. Dependencies retain their own license files in node_modules; the project license does not replace those licenses. Direct tool/runtime packages and transitive notices should be reviewed by the owner before redistribution. No third-party bitmap, song, voice, commercial game artwork or tracked user media is included.


## Current build notices

The official Devvit Vite plugin now emits `dist/client/third-party-notices.md` and `dist/server/third-party-notices.md` through Vite's license output. The production check compares bundled package names against source maps and verifies each generated notice's version and license text against the installed package. The client includes nine notice entries and the server includes 23. Include the corresponding files when distributing a build and confirm the notices in the chosen delivery channel. [Vite build options](https://vite.dev/config/build-options.html#build-license).

The current lockfile has 60 non-development entries. `dot-object@2.1.5` includes `MIT-LICENSE`. `twirp-ts@2.5.0` declares MIT in its manifest and upstream README; the npm package has no standalone top-level license file. Neither package appears in the client or server source maps or notice outputs. A wider redistribution of the source dependency tree or tooling needs separate notice review. [Twirp upstream license declaration](https://github.com/hopin-team/twirp-ts#licence).

## December 7 runtime dependency inventory before the glob update

Compared the 63 non-development entries of `package-lock.json` with installed package metadata. All versions matched. Declared licenses were 27 BSD-3-Clause, 20 MIT, eight ISC, five Apache-2.0, two Apache-2.0 AND BSD-3-Clause and one 0BSD. The dual declarations are `@protobuf-ts/plugin-framework@2.11.0` and `@protobuf-ts/runtime@2.11.1`.

The initial filename scan missed the top-level file named `MIT-LICENSE` in `dot-object@2.1.5`. The current artifact check above verifies the actual bundled notices.
