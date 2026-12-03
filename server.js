'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const scrypt = promisify(crypto.scrypt);
const root = __dirname;
const dataFile = process.env.DATA_FILE || path.join(root, 'data.json');
const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || '127.0.0.1';
const sessions = new Map();
const types = { '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.json':'application/json; charset=utf-8', '.svg':'image/svg+xml' };
let db = readDB();
function readDB(){try{const x=JSON.parse(fs.readFileSync(dataFile,'utf8'));if(Array.isArray(x.users)&&Array.isArray(x.products)&&Array.isArray(x.orders))return x}catch{}return{users:[],products:[],orders:[],msgs:[]}}
function saveDB(){fs.mkdirSync(path.dirname(dataFile),{recursive:true});const tmp=dataFile+'.tmp';fs.writeFileSync(tmp,JSON.stringify(db,null,2),{mode:0o600});fs.renameSync(tmp,dataFile)}
function send(res,status,body,type='application/json; charset=utf-8',headers={}){res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers});res.end(typeof body==='string'?body:JSON.stringify(body))}
function readBody(req){return new Promise((resolve,reject)=>{let raw='';req.on('data',c=>{raw+=c;if(raw.length>256_000){reject(Error('Request too large'));req.destroy()}});req.on('end',()=>{try{resolve(JSON.parse(raw||'{}'))}catch{reject(Error('Invalid JSON'))}});req.on('error',reject)})}
function who(req){const token=(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('ks_session='))?.slice(11);const id=token&&sessions.get(token);return db.users.find(u=>u.id===id)||null}
function publicState(me){const orders=db.orders.filter(o=>me.role==='farmer'?o.farmerId===me.id:o.consumerId===me.id);const relevant=new Set([me.id,...orders.map(o=>me.role==='farmer'?o.consumerId:o.farmerId)]);return{me:{id:me.id,name:me.name,role:me.role},state:{users:db.users.filter(u=>u.role==='farmer'||relevant.has(u.id)).map(({id,name,role})=>({id,name,role})),products:db.products,orders,msgs:[]}}}
const uid=()=>crypto.randomBytes(9).toString('base64url');
const apiError=(res,status,error)=>send(res,status,{error});
const server=http.createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,`http://${req.headers.host||'localhost'}`);const pathname=decodeURIComponent(url.pathname);
  if(req.method==='GET'&&pathname==='/api/health')return send(res,200,{ok:true,service:'Krishi Sahayi API'});
  if(req.method==='POST'&&pathname==='/api/auth'){
   const b=await readBody(req),name=String(b.name||'').trim().slice(0,60),password=String(b.password||''),role=b.role;
   if(!name||password.length<8||!['farmer','consumer'].includes(role))return apiError(res,400,'Enter your name and a password of at least 8 characters.');
   let user=db.users.find(u=>u.name.toLowerCase()===name.toLowerCase()&&u.role===role);
   if(user){if(!user.salt||!user.hash)return apiError(res,401,'This account needs to be recreated.');const hash=await scrypt(password,user.salt,64);if(!crypto.timingSafeEqual(hash,Buffer.from(user.hash,'hex')))return apiError(res,401,'Incorrect password.');}
   else{const salt=crypto.randomBytes(16).toString('hex'),hash=await scrypt(password,salt,64);user={id:uid(),name,role,salt,hash:hash.toString('hex')};db.users.push(user);saveDB()}
   const token=crypto.randomBytes(32).toString('base64url');sessions.set(token,user.id);const secure=req.headers['x-forwarded-proto']==='https'?' Secure':'';
   return send(res,200,publicState(user),'application/json; charset=utf-8',{'Set-Cookie':`ks_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800${secure}`});
  }
  if(req.method==='POST'&&pathname==='/api/logout'){const token=(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('ks_session='))?.slice(11);if(token)sessions.delete(token);return send(res,200,{ok:true},'application/json; charset=utf-8',{'Set-Cookie':'ks_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'})}
  if(pathname.startsWith('/api/')){
   const me=who(req);if(!me)return apiError(res,401,'Sign in to continue.');
   if(req.method==='GET'&&pathname==='/api/state')return send(res,200,publicState(me));
   if(req.method==='POST'&&pathname==='/api/products'){
    if(me.role!=='farmer')return apiError(res,403,'Farmer account required.');const b=await readBody(req);const name=String(b.name||'').trim().slice(0,80),cat=String(b.cat||'');const price=Number(b.price),stock=Number(b.stock),unit=String(b.unit||'').slice(0,16);
    if(!name||!['Vegetables','Fruits','Grains','Dairy','Spices'].includes(cat)||!Number.isFinite(price)||price<1||!Number.isFinite(stock)||stock<0||!unit)return apiError(res,400,'Check the produce details.');
    db.products.push({id:uid(),farmerId:me.id,name,cat,price,stock,unit});saveDB();return send(res,201,publicState(me));
   }
   const productMatch=pathname.match(/^\/api\/products\/([\w-]+)$/);
   if(productMatch&&['PATCH','DELETE'].includes(req.method)){
    if(me.role!=='farmer')return apiError(res,403,'Farmer account required.');const p=db.products.find(x=>x.id===productMatch[1]&&x.farmerId===me.id);if(!p)return apiError(res,404,'Listing not found.');
    if(req.method==='DELETE')db.products=db.products.filter(x=>x.id!==p.id);else{const b=await readBody(req);if(b.price!==undefined&&Number(b.price)>=1)p.price=Number(b.price);if(b.stock!==undefined&&Number(b.stock)>=0)p.stock=Number(b.stock)}saveDB();return send(res,200,publicState(me));
   }
   if(req.method==='POST'&&pathname==='/api/orders'){
    if(me.role!=='consumer')return apiError(res,403,'Shopper account required.');const b=await readBody(req),items=Array.isArray(b.items)?b.items:[];if(!items.length)return apiError(res,400,'Your cart is empty.');const by={};
    for(const x of items){const p=db.products.find(y=>y.id===x.pid),qty=Number(x.qty);if(!p||!Number.isInteger(qty)||qty<1||qty>p.stock)return apiError(res,409,'Stock changed. Refresh the market and try again.');(by[p.farmerId]??=[]).push({pid:p.id,name:p.name,price:p.price,unit:p.unit,qty})}
    const now=Date.now();for(const [farmerId,lines] of Object.entries(by)){for(const i of lines)db.products.find(p=>p.id===i.pid).stock-=i.qty;db.orders.push({id:uid(),consumerId:me.id,farmerId,items:lines,total:lines.reduce((n,x)=>n+x.price*x.qty,0),status:'Approved',ts:now})}saveDB();return send(res,201,{...publicState(me),sentTo:Object.keys(by).map(id=>db.users.find(u=>u.id===id)?.name||'Farmer')});
   }
   const orderMatch=pathname.match(/^\/api\/orders\/([\w-]+)$/);
   if(orderMatch&&req.method==='PATCH'){
    const o=db.orders.find(x=>x.id===orderMatch[1]);if(!o)return apiError(res,404,'Order not found.');const b=await readBody(req);
    if(me.role==='farmer'&&o.farmerId===me.id&&((o.status==='Approved'&&b.status==='Shipped')||(o.status==='Shipped'&&b.status==='Delivered')))o.status=b.status;
    else if(me.role==='consumer'&&o.consumerId===me.id&&o.status==='Approved'&&b.status==='Cancelled'){for(const i of o.items){const p=db.products.find(x=>x.id===i.pid);if(p)p.stock+=i.qty}o.status='Cancelled'}else return apiError(res,403,'You cannot change this order.');saveDB();return send(res,200,publicState(me));
   }
   return apiError(res,404,'API route not found.');
  }
  if(req.method!=='GET')return apiError(res,405,'Method not allowed');let file=pathname==='/ '?'/index.html':pathname;if(file==='/')file='/index.html';const target=path.resolve(root,'.'+file);if(!target.startsWith(root+path.sep))return apiError(res,403,'Forbidden');fs.readFile(target,(err,data)=>{if(err)return send(res,404,'Not found','text/plain; charset=utf-8');res.writeHead(200,{'Content-Type':types[path.extname(target)]||'application/octet-stream','X-Content-Type-Options':'nosniff'});res.end(data)});
 }catch(e){if(!res.headersSent)apiError(res,400,'Request could not be processed.')}
});
server.listen(port,host,()=>console.log(`Krishi Sahayi API ready on ${host}:${port}`));
