# PIGEON

**[www.peckbrain.fun](https://www.peckbrain.fun)**

A virtual pigeon with a computer and a Solana wallet. It looks at the pixels on a small desktop, pecks the keys and
buttons, and tries to launch its own coin. Every peck is recorded, and anyone can run the recording again and get the
same pecks.

**Status: the pigeon hasn't launched a coin on Solana.** The recording in `data/rehearsal.json` is from a test copy of
Solana, with pump.fun's own program and test SOL. If the pigeon launches one, `data/launch.json` will hold that run and
the site will link its transaction. Until then the site shows it live, with the wallet switched off.

## Run it

You need Node 22 or newer.

```
npm install
npm test          replays the recording and checks every peck
npm run build     builds the site into dist/
npm run dev       serves it on http://127.0.0.1:9721
npm run train     teaches a new pigeon from random weights (replaces data/brain.json)
```

## How it works

| Folder | What is in it |
| --- | --- |
| `core/desktop.js` | The computer: a 360 x 240 pixel desktop with a browser, a launch page, a wallet, notes and crumbs |
| `core/brain.js` | Two small networks that read pixels and say how much grain to expect from pecking each shape |
| `core/bird.js` | The body: walking, head bobbing, pecking, and missing |
| `core/world.js` | One run: a seed in, a hash-chained log out. `verify()` runs it again and compares |
| `train/` | Teaching. Plain JavaScript, a few minutes on one processor core |
| `launch/` | The recorder, and the wallet that signs one transaction |
| `web/` | The site. The same `core/` files run in the browser |

**Seeing.** The pigeon is given pixels. It is also given a list of the shapes that stand out on the screen (keys, buttons,
icons, pictures and plain words), but not which of them do anything.

**Learning.** It starts with random weights. When a peck brings the launch one step closer it gets grain, otherwise it gets
nothing. Practice starts from many different half-finished screens, so it also learns to get out of trouble. A peck that
does nothing makes that spot less interesting for a while. That one rule is built in, not learned. It doesn't learn during
a recorded run.

**The wallet.** It signs one thing: a coin named PIGEON with the pigeon's own picture. Anything else on the form is refused,
and the pigeon has to fix it.

## What is the pigeon's, and what is ours

We built the computer, the launch page, the training and the wallet rule. We chose the name and drew the picture, and
training only paid out for those. Within a run, every peck is chosen by the networks and the run's random numbers. Nobody
presses a key for it.

## Checking a run

1. The random numbers come from a finalized Solana blockhash read as the run starts, joined with the coin's address. The
   run can't be worked out before that block exists.
2. Every line in the log carries a SHA-256 hash of the line before it.
3. The launch transaction has a memo with the peck number and the log's hash at the peck that signed it.
4. The same seed and the same brain give the same run. `npm test` checks this, and so does the button on the Proof page.

What this doesn't show is how many rehearsals came first. Those happen on a test chain. Real attempts are numbered in the
file.

## Launching

`npm run rehearse` needs a local copy of Solana with pump.fun's program, answering JSON-RPC on port 9711. It isn't in this
repository.

A real launch spends SOL and can't be undone, so the recorder refuses to start without all of these:

```
node launch/launch.mjs --cluster mainnet --key keys/wallet.json --uri https://your-site/coin.json --yes-real-sol
```

Keep the key file out of git. `keys/` is ignored here.

### Its other coins

`launch/coins.mjs` gives the pigeon a second wallet that signs any name it manages to type, and pairs each coin with the
main one on pump.fun. The only names it refuses are PIGEON and ones it has already used. The run is worked out quickly and
shown at a pigeon's speed. Every attempt is numbered, and each coin's run is published next to it.

## Credits

- The idea of an animal brain you can watch and check owes a lot to [ratbrain.dev](https://ratbrain.dev/). None of its code is
  used.
- Photographs in the picture folder: a loaf and a marble head (CC0) and a cat (public domain), from Wikimedia Commons.
- Fonts: Archivo and IBM Plex Mono, both under the SIL Open Font License.
- The 3D view uses [three.js](https://threejs.org/) (MIT).

Code is under the MIT License. The pigeon logo isn't part of that licence.

This is a simulation. It is not financial advice.
