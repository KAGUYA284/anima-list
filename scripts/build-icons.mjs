import { readFileSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const icon = readFileSync('www/logo.svg', 'utf8');
const res = 'android/app/src/main/res';
const foreground = icon.replace(/<rect id="tile"[^>]*\/>/, '').replace('410 410 1228 1228','49 49 1950 1950');
const round = icon.replace('rx="276"', 'rx="614"');
function render(svg, width, path) {
    const png = new Resvg(svg, {font:{loadSystemFonts:false},fitTo:{mode:'width',value:width}}).render().asPng();
    writeFileSync(path, png);
}

render(icon,512,'www/favicon.png');
render(foreground,432,res + '/drawable/ic_launcher_foreground.png');
for (const [density, factor] of Object.entries({mdpi:1,hdpi:1.5,xhdpi:2,xxhdpi:3,xxxhdpi:4})) {
    const path = `${res}/mipmap-${density}/ic_launcher`;
    render(icon,48*factor,path+'.png');
    render(round,48*factor,path+'_round.png');
    render(foreground,108*factor,path+'_foreground.png');
}
