# IRON ORBIT

Snelle arena-shooter in de browser, in de geest van Quake III en Unreal Tournament. Eerste speelbare versie: vier maps (Drydock 9, Skyhook, Furnace Row en Hollow Core), negen wapens, iedereen tegen iedereen of team deathmatch, twintig skins, bots en online spelen met een code.

**Spelen:** https://mojo185.github.io/iron-orbit/

Het spel toont bloed en losse lichaamsdelen. Dat is terug te zetten of uit te schakelen op het startscherm.

## Besturing

|                     | Muis en toetsenbord    | Controller (Xbox)                     | Aanraken                   |
| ------------------- | ---------------------- | ------------------------------------- | -------------------------- |
| Lopen, kijken       | WASD, muis             | linker- en rechterstick               | links slepen, rechts vegen |
| Vuur, tweede vuur   | linker- en rechtermuis | RT, LT                                | knoppen rechts             |
| Springen, ontwijken | spatie, shift          | A, B                                  | knoppen rechts             |
| Wapens              | 1 t/m 9, scrollen, Q   | LB, RB, Y, X vasthouden voor het wiel | tik op een wapen           |
| Scorebord, menu     | Tab, Esc               | View, Menu                            | pauzeknop                  |

## Wapens

| Wapen       | Vuur                       | Tweede vuur                                                  |
| ----------- | -------------------------- | ------------------------------------------------------------ |
| Static      | snelle pulsen              | opgeladen bol                                                |
| Shardcaster | tien scherven, dichtbij    | zaagschijf die drie keer stuitert                            |
| Comet       | raket                      | raket die blijft zweven tot je hem laat ontploffen           |
| Longwave    | rechte straal, ver weg     | straal door een dunne muur                                   |
| Cascade     | plasmabollen               | plasmaveld op de vloer                                       |
| Payload     | granaat die stuitert       | splintergranaat                                              |
| Tether      | straal tot 20 m            | ingedrukt houden: haak die je naar een muur of plafond trekt |
| Geode       | kristal dat blijft plakken | al je kristallen laten ontploffen                            |
| Singularity | zwart gat                  | drukgolf die iedereen wegduwt                                |

Alle getallen staan in `src/sim/rules.json`.

Alle knoppen van de controller zijn te wijzigen. Zodra je een controller gebruikt, verdwijnen de aanraakknoppen.

## Spelvormen en skins

- **Iedereen tegen iedereen**: wie het eerst het doel haalt, wint.
- **Team deathmatch**: rood tegen blauw, punten per team, geen schade aan teamgenoten. Bots vullen de teams aan. Lak en lampen van elke skin krijgen de teamkleur.

Skins verschillen alleen van uiterlijk. Ze staan in `src/skins.ts`, de modellen in `public/a/skins/` en de beelden voor het menu in `public/ui/skin/`. Een skin wordt pas opgehaald als iemand hem draagt.

## Zelf draaien

```
npm install
npm run dev      # ontwikkelserver
npm test         # tests van regels, beweging en bots
npm run build    # controle van types en productieversie in dist/
```

Elke push naar `main` wordt getest en op GitHub Pages gezet.

## Opbouw

- `src/sim/`: het spel zelf, zonder beeld, geluid of netwerk. Vaste stap van 60 per seconde. Alle getallen staan in `rules.json`, elke map in `level/<naam>.json` (gemaakt door `tools/level.ts`). Dit deel en die bestanden zijn bedoeld om later mee te nemen naar een andere engine, zoals Unreal.
- `src/net/`: online spelen. Eén speler is de host en rekent alles uit; gasten voorspellen hun eigen beweging en krijgen 30 keer per seconde een compacte stand. Spelers vinden elkaar via openbare Nostr-relays, daarna loopt het verkeer rechtstreeks over WebRTC.
- `src/render/`: Three.js met eigen shaders.
- `src/input/`, `src/audio/`, `src/ui/`: besturing, geluid en schermen. Wapengeluiden staan in `public/a/sfx.bin` en worden gemaakt met `python3 tools/audio/make.py` (numpy, scipy en ffmpeg nodig). Geluid gaat in 5.1 naar buiten als het toestel dat kan, anders in stereo; er is ook een stand voor koptelefoons.
- `tools/`: maakt de arena en de spelbestanden. `tools/art/` draait in Blender en heeft de bronmodellen nodig die niet in deze repository staan. `tools/skins/` maakt een skin uit een tekening met voor-, zij- en achteraanzicht, in deze volgorde: `up`, `mask`, `recon`, `tex`, `rig`, `fin`, `pack.sh`, `tools/pack-models.ts`. In de alfa van de kleurtextuur betekent ongeveer 0,5 lak die de teamkleur krijgt en vanaf 0,8 licht.
  - Een map maken: vorm in `tools/level.ts`, aankleding in `tools/art/maps/<naam>.py`, daarna `arena.py`, `bake_arena.py` (probe, env, lm, dir), `pack.py`, `export_arena.py` en `tools/pack-models.ts`, en tot slot een regel in `src/maps.ts`.

## Techniek

- Licht vooraf berekend met Cycles: lichtkaart met richting, 2160 peilpunten voor bewegende dingen en een omgevingsbeeld voor weerspiegeling.
- Texturen in KTX2 (blijven samengeperst op de videokaart), modellen met meshopt.
- Eén materiaal voor de hele arena, met alle tegels in één texturenreeks.
- Rekenresolutie die zich aanpast aan de snelheid van het toestel, met verscherping.
- Houding van de personages wordt berekend, er zijn geen animatiebestanden.
- Werkt zonder internet na de eerste keer laden en is te installeren als app.

## Herkomst

- Lichaamsvorm van de personages: basismodel van [MakeHuman](http://www.makehumancommunity.org/) (CC0)
- Materialen: [Poly Haven](https://polyhaven.com/) (CC0)
- Stemmen: bewerkte opnames uit [Freedoom](https://freedoom.github.io/) (BSD-licentie, zie `public/licenties.txt`)
- Lettertype: Saira Condensed (SIL Open Font License)
- [Three.js](https://threejs.org/) (MIT) en [Trystero](https://github.com/dmotz/trystero) (MIT)
