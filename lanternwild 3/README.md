# Lanternwild

A block world game about light. Dig, build, farm, sail, explore, and keep the dark away. It runs in a web browser with nothing to install.

## Put it online with GitHub Pages

1. Make a new public repository on GitHub.
2. Choose **Add file > Upload files**, then drag in everything from this folder.
3. Open **Settings > Pages**. Under **Branch**, pick `main` and `/ (root)`, then press **Save**.
4. After a minute or two, GitHub shows your game's web address at the top of that page.

`index.html` is the whole game. It also works by itself if you double-click it.

## Add a world to the gallery

1. In the game, open **Share this world** and press **Save a world file**.
2. Upload that file into the `worlds` folder.

It appears under **Share worlds** for everyone who visits. If your game is hosted somewhere other than GitHub Pages, list the file names in `worlds/index.json`, like this: `["Rose-Harbour.world.json"]`.

## Play together

One player opens their world and gets a six-letter code. Friends choose **Play together** and type it in.

- Players connect straight to each other. A free public service (PeerJS) introduces them, and Google and Cloudflare servers help them find a route. The game contacts these only when you use **Play together**.
- Players who connect can see each other's internet address, so only share codes with people you know.
- Some school, work and phone networks block this kind of connection.

## The mod: Turning gravity

Turn it on when you make a world, or later from the pause menu. About every 5 minutes, gravity pulls a new way: north, south, east, west, up or down. There is a warning 30 seconds before, and a bigger one at 5 seconds. Steer with the movement keys while you fall, hold jump to fall slowly, and hold C to hang on to anything you touch. Look up while holding C to climb.

## Change the code

The code is in `source/src`. In the `source` folder, run `node build.mjs` to make `game.html`. To get the single file with the sounds inside, open that page and press **Download as HTML**.

## Credits

Sounds are public domain (CC0), from Kenney, OpenGameArt and Freesound. The lettering is Pixelify Sans, under the SIL Open Font License. Full details are in `CREDITS.txt`.
