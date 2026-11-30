import fs from 'node:fs';
import path from 'node:path';
import {build} from 'esbuild';
const root=process.cwd();const dist=path.join(root,'dist');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.txt':'text/plain; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2'};
const assets={};
function collect(dir){for(const entry of fs.readdirSync(dir,{withFileTypes:true})){if(entry.name==='server'||entry.name==='.openai')continue;const file=path.join(dir,entry.name);if(entry.isDirectory())collect(file);else assets['/'+path.relative(dist,file).split(path.sep).join('/')]={type:types[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file).toString('base64')};}}
collect(dist);if(!assets['/index.html'])throw Error('Client build is missing index.html');
fs.writeFileSync(path.join(root,'server/assets.generated.mjs'),'export default '+JSON.stringify(assets)+';\n');
await build({entryPoints:['server/worker.mjs'],bundle:true,format:'esm',platform:'browser',target:'es2022',outfile:'dist/server/index.js',minify:true});
if(fs.existsSync('.openai/hosting.json')){fs.mkdirSync('dist/.openai',{recursive:true});fs.copyFileSync('.openai/hosting.json','dist/.openai/hosting.json');}
console.log('Built authenticated API Worker with '+Object.keys(assets).length+' embedded client assets.');
