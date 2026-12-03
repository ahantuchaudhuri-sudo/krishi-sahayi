'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = __dirname;
const dataFile = process.env.DATA_FILE || path.join(root, 'data.json');
const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || '127.0.0.1';
const types = { '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.json':'application/json; charset=utf-8', '.svg':'image/svg+xml' };
function readState(){ try { return JSON.parse(fs.readFileSync(dataFile,'utf8')); } catch { return null; } }
function send(res,status,body,type='application/json; charset=utf-8') { res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','Access-Control-Allow-Origin':'null'}); res.end(typeof body==='string'?body:JSON.stringify(body)); }
const server = http.createServer((req,res)=>{
  const url = new URL(req.url,`http://${host}:${port}`);
  if(req.method==='OPTIONS'){ res.writeHead(204,{'Access-Control-Allow-Origin':'null','Access-Control-Allow-Methods':'GET,PUT,OPTIONS','Access-Control-Allow-Headers':'Content-Type'}); return res.end(); }
  if(url.pathname==='/api/health' && req.method==='GET') return send(res,200,{ok:true,service:'Krishi Sahayi API'});
  if(url.pathname==='/api/state' && req.method==='GET') return send(res,200,{state:readState()});
  if(url.pathname==='/api/state' && req.method==='PUT'){
    let raw=''; req.on('data',chunk=>{raw+=chunk; if(raw.length>2_000_000){ req.destroy(); }});
    req.on('end',()=>{try{const state=JSON.parse(raw); if(!state||!Array.isArray(state.users)||!Array.isArray(state.products)||!Array.isArray(state.orders)||!Array.isArray(state.msgs)) return send(res,400,{error:'Invalid marketplace data'}); const temp=dataFile+'.tmp'; fs.writeFileSync(temp,JSON.stringify(state,null,2),{mode:0o600}); fs.renameSync(temp,dataFile); send(res,200,{ok:true,savedAt:new Date().toISOString()});}catch{send(res,400,{error:'Could not save marketplace data'});}});
    return;
  }
  if(req.method!=='GET') return send(res,405,{error:'Method not allowed'});
  let pathname; try{pathname=decodeURIComponent(url.pathname);}catch{return send(res,400,{error:'Bad path'});}
  if(pathname==='/') pathname='/index.html';
  const filename=path.resolve(root,'.'+pathname);
  if(!filename.startsWith(root+path.sep)) return send(res,403,{error:'Forbidden'});
  fs.readFile(filename,(err,data)=>{if(err)return send(res,404,'Not found','text/plain; charset=utf-8');res.writeHead(200,{'Content-Type':types[path.extname(filename)]||'application/octet-stream','X-Content-Type-Options':'nosniff'});res.end(data);});
});
server.listen(port,host,()=>console.log(`Krishi Sahayi is ready at http://${host}:${port}`));
