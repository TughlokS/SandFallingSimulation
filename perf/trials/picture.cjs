const { chromium } = require('playwright'), fs=require('fs');
(async()=>{ const b=await chromium.launch(); const p=await b.newPage({viewport:{width:1280,height:720}}); await p.goto('http://localhost:8000'); await p.evaluate(()=>{game.paused=true});
console.log(await p.evaluate(`(${fs.readFileSync(__dirname+'/picture.js','utf8')})(1720,650,['molten-metal:.8'],1500,'/src')`)); await p.screenshot({path:require('os').tmpdir()+'/picture.png'}); await b.close(); })();
