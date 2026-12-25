# Rain Rescue

**A tower defense where the enemy never dies. It just flows somewhere else.**

[![Thirty seconds of play: an umbrella saves the bakery and floods the school](docs/trailer.webp)](https://github.com/saraflehi/rain-rescue/raw/main/docs/trailer.mp4)

[Watch the trailer with sound](https://github.com/saraflehi/rain-rescue/raw/main/docs/trailer.mp4)

In most tower defense games you destroy what comes at you. You can't destroy rain. An umbrella over the bakery keeps the bakery dry, and drops all of that water in the street, where it runs downhill into the school. Every defence solves one problem and creates the next one.

## Play

**[Play it in your browser](https://saraflehi.github.io/rain-rescue/)**, or run it yourself:

```
npm install
npm run dev
```

Open the address it prints. Needs Node 22.18 or newer.

| Input | Action |
| --- | --- |
| `1` to `6` | Pick a tool |
| Click, or drag for gutters | Place it |
| `R` | Turn an awning, gutter or fan |
| Click a barrel | Bank its water |
| Click any other tool | Turn, repair or remove it |
| `Space` / `Enter` | Pause / start the storm |
| `Esc` or right click | Put the tool away |

It also plays by touch.

## What's in it

- **Water that behaves.** It flows, pools, spills over ledges and floods, on terrain with real height.
- **A forecast you bet on.** You see odds, not answers. Prepare for the likely storm, hedge, pay for radar, or stake water on your own call.
- **Water is the threat and the money.** Barrels turn floods into currency. A fuller barrel pays better, until it bursts.
- **Six tools, each with a catch.** Umbrella, gutter, barrel, garden, awning and fan.
- **Five clouds that break different plans.** Hail smashes covers, lightning runs through connected puddles, and the Mother Cloud drinks what you failed to drain.
- **Your city's weather.** The next five days of real forecast become your five waves.
- **A daily storm.** The same for everyone on the same date.
- **Rain that plays music.** Every surface has its own instrument, so your defences write the soundtrack.
- **A town that earns its colour.** It starts grey and blooms as you save it.

![Planning a day: odds on the left, and a preview of where the awning will throw the water](docs/planning.png)

## How it works

The simulation in `src/sim` knows nothing about graphics, sound or the browser. It runs at a fixed 20 steps a second from a seed, so the same seed and the same moves always give the same game. That makes the daily storm fair, lets a restart be a true rematch, and lets bots play a full game in a fraction of a second.

```
src/sim     rules, water, clouds, forecast, levels
src/view    isometric renderer (Phaser)
src/ui      icons, styles, saved progress
src/audio   synthesised sound, no audio files
src/net     live weather, saved storms, the daily storm
src/app.ts  ties them together
```

### Water

Each tile holds a depth of water on a bed of some height. Every step, a tile gives each lower neighbour 12% of the difference between their surfaces, capped by the water it has. Four neighbours can take 48% at most, so depth can never go negative and the surface settles without sloshing.

Nothing is allowed to vanish. The game keeps a ledger of water rained, drained, soaked up, banked and drunk, and the tests play each level and check that the books balance to six decimal places.

### Honest odds

The storm is drawn from exactly the percentages on screen. Radar is subtler: it removes one outcome that isn't coming, and the remaining odds have to stay true. The outcome to remove is picked evenly from the wrong ones, which makes simple rescaling the correct Bayesian update. A test simulates 40,000 scans and checks that the displayed odds match how often each storm really arrives.

### Balance

`npm run balance` has three bots play every level 24 times.

| Wins | Baker's Hill | Market Steps | Old Harbour |
| --- | --- | --- | --- |
| Does nothing | 0% | 4% | 0% |
| Umbrellas only | 13% | 42% | 0% |
| Umbrellas and barrels | 100% | 100% | 100% |

The middle row is the one that matters. Umbrellas alone lose most games, because the water still has to go somewhere. If that bot ever started winning easily, the game would have lost its point.

![A thunderstorm floods the lower terraces of Market Steps](docs/storm.png)

## Accessibility

- High contrast mode marks dangerous depth with a pattern as well as a colour
- Less motion mode, on by default if your system asks for it
- Pause and three speeds, with building and planning allowed while paused
- The first level teaches by pointing, without text

![The storm has passed and the town is in full colour](docs/sunshine.png)

## Credits

Weather data by [Open-Meteo](https://open-meteo.com/) (CC BY 4.0). Built with [Phaser](https://phaser.io/) and set in [Bricolage Grotesque](https://github.com/ateliertriay/bricolage).
