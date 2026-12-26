// Joins src/ into one page, game.html. Run: node build.mjs
// game.html loads sounds.json from beside it, so open it from a web server, not by double-clicking.
import fs from 'fs';
const d = 'src/', js = fs.readdirSync(d).filter(f => f.endsWith('.js')).sort().map(f => fs.readFileSync(d + f, 'utf8')).join('\n');
const page = fs.readFileSync(d + 'page.html', 'utf8').replace('/*FONT*/', () => fs.readFileSync('font.woff2').toString('base64')).replace('/*CODE*/', () => js.replace('/*PIC*/', () => fs.readFileSync('pics.jpg').toString('base64')));
fs.writeFileSync('game.html', '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>body{margin:0}img{max-width:100%}[hidden]{display:none!important}</style></head><body>' + page + '</body></html>');
