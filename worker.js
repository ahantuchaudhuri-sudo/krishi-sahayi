'use strict';
const encoder = new TextEncoder();
const categories = ['Vegetables','Fruits','Grains','Dairy','Spices'];
const emptyState = () => ({users:[],products:[],orders:[],msgs:[]});
const json = (body,status=200,headers={}) => new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}});
const fail = (status,error) => json({error},status);
const id = () => crypto.randomUUID();
const bytesHex = (bytes) => [...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,'0')).join('');
const randomToken = () => {const b=crypto.getRandomValues(new Uint8Array(32));return btoa(String.fromCharCode(...b)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','')};
async function digest(text){return bytesHex(await crypto.subtle.digest('SHA-256',encoder.encode(text)))}
async function passwordHash(password,salt){const key=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveBits']);const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:Uint8Array.from(salt.match(/.{2}/g),x=>parseInt(x,16)),iterations:100000},key,256);return bytesHex(bits)}
function cookieValue(request,name){const raw=request.headers.get('Cookie')||'';for(const part of raw.split(';')){const at=part.indexOf('=');if(at>0&&part.slice(0,at).trim()===name)return part.slice(at+1).trim()}return ''}
async function body(request){const raw=await request.text();if(raw.length>256000)throw new Error('Request too large');try{return JSON.parse(raw||'{}')}catch{throw new Error('Invalid JSON')}}
async function currentUser(request,db){const token=cookieValue(request,'ks_session');if(!token)return null;const row=await db.prepare('SELECT u.id,u.name,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?').bind(await digest(token),Date.now()).first();return row||null}
async function publicState(db,me){const orders=me.role==='farmer'
 ? (await db.prepare('SELECT id,consumer_id AS consumerId,farmer_id AS farmerId,total,status,ts FROM orders WHERE farmer_id=? ORDER BY ts DESC').bind(me.id).all()).results
 : (await db.prepare('SELECT id,consumer_id AS consumerId,farmer_id AS farmerId,total,status,ts FROM orders WHERE consumer_id=? ORDER BY ts DESC').bind(me.id).all()).results;
 if(orders.length){const scope=me.role==='farmer'?'o.farmer_id=?':'o.consumer_id=?';const items=(await db.prepare(`SELECT oi.order_id AS orderId,oi.product_id AS pid,oi.product_name AS name,oi.price,oi.unit,oi.qty FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE ${scope} ORDER BY oi.rowid`).bind(me.id).all()).results;const byOrder=new Map();for(const item of items){if(!byOrder.has(item.orderId))byOrder.set(item.orderId,[]);const {orderId,...line}=item;byOrder.get(orderId).push(line)}for(const order of orders)order.items=byOrder.get(order.id)||[]}else for(const order of orders)order.items=[];
 const people=new Set([me.id,...orders.map(o=>me.role==='farmer'?o.consumerId:o.farmerId)]);
 const marks=[...people].map(()=>'?').join(',');
 const users=(await db.prepare(`SELECT id,name,role FROM users WHERE role='farmer' OR id IN (${marks})`).bind(...people).all()).results;
 const products=(await db.prepare('SELECT id,farmer_id AS farmerId,name,cat,price,stock,unit FROM products ORDER BY rowid DESC').all()).results;
 return {me:{id:me.id,name:me.name,role:me.role},state:{users,products,orders,msgs:[]}};
}
async function handleApi(request,env){const db=env.DB;const url=new URL(request.url);const path=decodeURIComponent(url.pathname);const method=request.method;
 if(method==='GET'&&path==='/api/health')return json({ok:true,service:'Krishi Sahayi API'});
 if(method==='POST'&&path==='/api/auth'){
  const b=await body(request),name=String(b.name||'').trim().slice(0,60),password=String(b.password||''),role=b.role;
  if(!name||password.length<8||!['farmer','consumer'].includes(role))return fail(400,'Enter your name and a password of at least 8 characters.');
  let user=await db.prepare('SELECT id,name,role,salt,hash FROM users WHERE name=? COLLATE NOCASE AND role=?').bind(name,role).first();
  if(!user&&b.intent==='login')return fail(404,'No account found for this name and role.');
  if(user){const check=await passwordHash(password,user.salt);if(check!==user.hash)return fail(401,'Incorrect password.');}
  else{const salt=bytesHex(crypto.getRandomValues(new Uint8Array(16)));const hash=await passwordHash(password,salt);user={id:id(),name,role,salt,hash};try{await db.prepare('INSERT INTO users(id,name,role,salt,hash,created_at) VALUES(?,?,?,?,?,?)').bind(user.id,name,role,salt,hash,Date.now()).run()}catch{return fail(409,'An account with this name and role already exists. Sign in with its password.')}}
  const token=randomToken(),tokenHash=await digest(token),expires=Date.now()+7*24*60*60*1000;
  await db.batch([db.prepare('DELETE FROM sessions WHERE expires_at<=?').bind(Date.now()),db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').bind(tokenHash,user.id,expires)]);
  const secure=new URL(request.url).protocol==='https:'?' Secure':'';
  return json(await publicState(db,user),200,{'Set-Cookie':`ks_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800${secure}`});
 }
 if(method==='POST'&&path==='/api/logout'){
  const token=cookieValue(request,'ks_session');if(token)await db.prepare('DELETE FROM sessions WHERE token_hash=?').bind(await digest(token)).run();
  return json({ok:true},200,{'Set-Cookie':'ks_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'});
 }
 const me=await currentUser(request,db);if(!me)return fail(401,'Sign in to continue.');
 if(method==='GET'&&path==='/api/state')return json(await publicState(db,me));
 if(method==='POST'&&path==='/api/products'){
  if(me.role!=='farmer')return fail(403,'Farmer account required.');const b=await body(request),name=String(b.name||'').trim().slice(0,80),cat=String(b.cat||''),price=Number(b.price),stock=Number(b.stock),unit=String(b.unit||'').slice(0,16);
  if(!name||!categories.includes(cat)||!Number.isFinite(price)||price<1||!Number.isFinite(stock)||stock<0||!unit)return fail(400,'Check the produce details.');
  await db.prepare('INSERT INTO products(id,farmer_id,name,cat,price,stock,unit) VALUES(?,?,?,?,?,?,?)').bind(id(),me.id,name,cat,price,stock,unit).run();return json(await publicState(db,me),201);
 }
 const productMatch=path.match(/^\/api\/products\/([\w-]+)$/);
 if(productMatch&&['PATCH','DELETE'].includes(method)){
  if(me.role!=='farmer')return fail(403,'Farmer account required.');const p=await db.prepare('SELECT id FROM products WHERE id=? AND farmer_id=?').bind(productMatch[1],me.id).first();if(!p)return fail(404,'Listing not found.');
  if(method==='DELETE')await db.prepare('DELETE FROM products WHERE id=? AND farmer_id=?').bind(p.id,me.id).run();
  else{const b=await body(request),updates=[],values=[];if(b.price!==undefined&&Number.isFinite(Number(b.price))&&Number(b.price)>=1){updates.push('price=?');values.push(Number(b.price))}if(b.stock!==undefined&&Number.isFinite(Number(b.stock))&&Number(b.stock)>=0){updates.push('stock=?');values.push(Number(b.stock))}if(!updates.length)return fail(400,'Check the produce details.');values.push(p.id,me.id);await db.prepare(`UPDATE products SET ${updates.join(',')} WHERE id=? AND farmer_id=?`).bind(...values).run()}
  return json(await publicState(db,me));
 }
 if(method==='POST'&&path==='/api/orders'){
  if(me.role!=='consumer')return fail(403,'Shopper account required.');const b=await body(request),requested=Array.isArray(b.items)?b.items:[];if(!requested.length)return fail(400,'Your cart is empty.');
  const quantities=new Map();for(const item of requested){const pid=String(item.pid||''),qty=Number(item.qty);if(!pid||!Number.isInteger(qty)||qty<1)return fail(400,'Check the quantities in your cart.');quantities.set(pid,(quantities.get(pid)||0)+qty)}
  const products=[];for(const [pid,qty] of quantities){const p=await db.prepare('SELECT id,farmer_id AS farmerId,name,price,stock,unit FROM products WHERE id=?').bind(pid).first();if(!p||qty>p.stock)return fail(409,'Stock changed. Refresh the market and try again.');products.push({...p,qty})}
  const groups=new Map();for(const p of products){if(!groups.has(p.farmerId))groups.set(p.farmerId,[]);groups.get(p.farmerId).push({pid:p.id,name:p.name,price:p.price,unit:p.unit,qty:p.qty})}
  const statements=[],now=Date.now();
  for(const [farmerId,items] of groups){const orderId=id();const total=items.reduce((sum,item)=>sum+item.price*item.qty,0);statements.push(db.prepare('INSERT INTO orders(id,consumer_id,farmer_id,total,status,ts) VALUES(?,?,?,?,?,?)').bind(orderId,me.id,farmerId,total,'Approved',now));for(const item of items)statements.push(db.prepare('INSERT INTO order_items(order_id,product_id,product_name,price,unit,qty) VALUES(?,?,?,?,?,?)').bind(orderId,item.pid,item.name,item.price,item.unit,item.qty))}
  try{await db.batch(statements)}catch{return fail(409,'Stock changed. Refresh the market and try again.')}
  const result=await publicState(db,me),sentTo=[];for(const farmerId of groups.keys()){const farmer=await db.prepare('SELECT name FROM users WHERE id=?').bind(farmerId).first();sentTo.push(farmer?.name||'Farmer')}return json({...result,sentTo},201);
 }
 const orderMatch=path.match(/^\/api\/orders\/([\w-]+)$/);
 if(orderMatch&&method==='PATCH'){
  const order=await db.prepare('SELECT id,consumer_id AS consumerId,farmer_id AS farmerId,items,status FROM orders WHERE id=?').bind(orderMatch[1]).first();if(!order)return fail(404,'Order not found.');const b=await body(request);
  if(me.role==='farmer'&&order.farmerId===me.id&&((order.status==='Approved'&&b.status==='Shipped')||(order.status==='Shipped'&&b.status==='Delivered')))await db.prepare('UPDATE orders SET status=? WHERE id=?').bind(b.status,order.id).run();
  else if(me.role==='consumer'&&order.consumerId===me.id&&order.status==='Approved'&&b.status==='Cancelled')await db.prepare('UPDATE orders SET status=? WHERE id=?').bind('Cancelled',order.id).run();
  else return fail(403,'You cannot change this order.');return json(await publicState(db,me));
 }
 return fail(404,'API route not found.');
}
export default {async fetch(request,env){try{const url=new URL(request.url);if(url.pathname.startsWith('/api/'))return await handleApi(request,env);return await env.ASSETS.fetch(request)}catch(error){const message=String(error?.message||'');if(message==='Request too large')return fail(413,message);if(message==='Invalid JSON')return fail(400,message);return fail(500,'Service temporarily unavailable. Please try again.')}}};
