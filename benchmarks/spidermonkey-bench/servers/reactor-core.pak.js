"use strict";
var ReactorCore = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // ../../server-reactor/dist/reactor-core.js
  var reactor_core_exports = {};
  __export(reactor_core_exports, {
    default: () => reactor_core_default
  });

  // ../../server-reactor/dist/types.js
  function globMatch(path, pattern) {
    if (pattern === "**" || pattern === void 0 || pattern === "")
      return true;
    if (pattern === path)
      return true;
    const pathParts = path.split("/").filter(Boolean);
    const patParts = pattern.split("/").filter(Boolean);
    let pi = 0;
    let pp = 0;
    while (pi < patParts.length && pp < pathParts.length) {
      const seg = patParts[pi];
      if (seg === ">")
        return true;
      if (seg === "**")
        return true;
      if (seg === "*") {
        pi++;
        pp++;
        continue;
      }
      if (seg !== pathParts[pp])
        return false;
      pi++;
      pp++;
    }
    return pi === patParts.length && pp === pathParts.length;
  }
  var SELF_CLOSING_TAGS = /* @__PURE__ */ new Set([
    "area",
    "base",
    "br",
    "col",
    "embed",
    "hr",
    "img",
    "input",
    "link",
    "meta",
    "param",
    "source",
    "track",
    "wbr"
  ]);
  function isSelfClosing(tag) {
    return SELF_CLOSING_TAGS.has(tag);
  }
  var _ESCAPE_RE = /[&<>"']/g;
  var _ESCAPE_MAP = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  };
  var _DANGEROUS = /[&<>"']/;
  function escapeHtml(str) {
    if (!_DANGEROUS.test(str))
      return str;
    return str.replace(_ESCAPE_RE, (ch) => _ESCAPE_MAP[ch]);
  }
  function camelToKebab(str) {
    return str.replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase();
  }
  function renderAttrs(attrs) {
    if (!attrs)
      return "";
    let result = "";
    for (const key in attrs) {
      if (!Object.prototype.hasOwnProperty.call(attrs, key))
        continue;
      const value = attrs[key];
      if (value === null || value === void 0 || value === false)
        continue;
      if (key === "children" || key === "key" || key === "dangerouslySetInnerHTML")
        continue;
      if (key.charCodeAt(0) === 111 && key.charCodeAt(1) === 110) {
        if (typeof value === "function")
          continue;
        if (value && typeof value === "object" && value.__clientFn === true)
          continue;
      }
      const attrName = key === "className" ? "class" : key === "charSet" ? "charset" : key === "htmlFor" ? "for" : key;
      if (value === true) {
        result += ` ${attrName}`;
      } else if (attrName === "style" && typeof value === "object") {
        const styleStr = Object.entries(value).map(([k, v]) => `${camelToKebab(k)}: ${v}`).join("; ");
        result += ` style="${escapeHtml(styleStr)}"`;
      } else if (typeof value === "object") {
        result += ` ${attrName}="${escapeHtml(JSON.stringify(value))}"`;
      } else {
        result += ` ${attrName}="${escapeHtml(String(value))}"`;
      }
    }
    return result;
  }
  var RenderMode;
  (function(RenderMode2) {
    RenderMode2["Cached"] = "cached";
    RenderMode2["Direct"] = "direct";
  })(RenderMode || (RenderMode = {}));

  // ../../server-reactor/dist/sym.js
  var _pool = [""];
  var _map = /* @__PURE__ */ new Map();
  var _nextId = 1;
  function sym(s) {
    let id = _map.get(s);
    if (id !== void 0)
      return id;
    id = _nextId++;
    _pool[id] = s;
    _map.set(s, id);
    return id;
  }
  function symStr(id) {
    return _pool[id];
  }
  var SYM_REQUEST_HTTP = sym("request:http");
  var SYM_REQUEST_WS = sym("request:ws");
  var SYM_WILDCARD = sym("*");
  var SYM_SEQ = sym("seq");
  var SYM_TEXTWRITER = sym("textwriter");
  var SYM_STREAMWRITER = sym("streamwriter");
  var SYM_HTMLELE = sym("htmlele");
  var SYM_SESSION = sym("session");
  var SYM_PROVIDER = sym("provider");
  var SYM_AUTOWIRE = sym("autowire");
  var SYM_STATIC = sym("static");
  var SYM_CUSTOM = sym("custom");
  var SYM_EDGE = sym("edge");
  var SYM_DYNAMIC = sym("dynamic");
  var SYM_ISLAND = sym("island");
  var SYM_JSONOBJ = sym("jsonobj");
  var SYM_JSONPROP = sym("jsonprop");
  var SYM_JSONARR = sym("jsonarr");
  var SYM_JSONITEM = sym("jsonitem");
  var SYM_ENSURE_RESPONSE = sym("ensure-response");
  var SYM_TAG_AREA = sym("area");
  var SYM_TAG_BASE = sym("base");
  var SYM_TAG_BR = sym("br");
  var SYM_TAG_COL = sym("col");
  var SYM_TAG_EMBED = sym("embed");
  var SYM_TAG_HR = sym("hr");
  var SYM_TAG_IMG = sym("img");
  var SYM_TAG_INPUT = sym("input");
  var SYM_TAG_LINK = sym("link");
  var SYM_TAG_META = sym("meta");
  var SYM_TAG_PARAM = sym("param");
  var SYM_TAG_SOURCE = sym("source");
  var SYM_TAG_TRACK = sym("track");
  var SYM_TAG_WBR = sym("wbr");
  var _SELF_CLOSING = [
    SYM_TAG_AREA,
    SYM_TAG_BASE,
    SYM_TAG_BR,
    SYM_TAG_COL,
    SYM_TAG_EMBED,
    SYM_TAG_HR,
    SYM_TAG_IMG,
    SYM_TAG_INPUT,
    SYM_TAG_LINK,
    SYM_TAG_META,
    SYM_TAG_PARAM,
    SYM_TAG_SOURCE,
    SYM_TAG_TRACK,
    SYM_TAG_WBR
  ].sort((a, b) => a - b);
  var EventSymSet = class {
    _set;
    _hasWildcard;
    constructor(eventTypes) {
      const syms = eventTypes.map((t) => sym(t));
      this._set = new Set(syms);
      this._hasWildcard = this._set.has(SYM_WILDCARD);
    }
    /** O(1) check: does this set contain the given event type symbol? */
    has(eventSym) {
      return this._set.has(eventSym);
    }
    /** Does this set include the wildcard '*'? */
    hasWildcard() {
      return this._hasWildcard;
    }
  };

  // ../../server-reactor/dist/sidecar.js
  var _clientAuthorContextProvider = null;
  function setClientAuthorContextProvider(provider) {
    _clientAuthorContextProvider = provider;
  }
  var SIDECAR_RUNTIME_JS = `
function __rc_q(u,p){
  if(!p)return u;
  return u+(u.indexOf('?')===-1?'?':'&')+p
}
function __rc_node(p){
  return document.querySelector('[data-partial="'+p+'"],[data-island="'+p+'"]')
}
function __rc_scope(){
  if(window.__rc_scope)return window.__rc_scope;
  var t=window.event&&window.event.currentTarget,n;
  if(t&&t.closest)n=t.closest('[data-partial],[data-island]');
  if(!n&&document.currentScript&&document.currentScript.closest)n=document.currentScript.closest('[data-partial],[data-island]');
  return n&&(n.getAttribute('data-partial')||n.getAttribute('data-island'))||''
}
var __rc_state=window.__rc_state||(window.__rc_state={
  lastSearch:location.search,
  partials:{},
  modes:{},
  lastPartial:null,
  lastMode:'patch'
});
function __rc_changed(a,b){
  var A=new URLSearchParams(a||''),B=new URLSearchParams(b||''),s={},r=[];
  A.forEach(function(_,k){s[k]=1});
  B.forEach(function(_,k){s[k]=1});
  for(var k in s)if(A.get(k)!==B.get(k))r.push(k);
  return r
}
function __rc_remember(d){
  if(!d||!d.__partial)return;
  __rc_state.lastPartial=d.__partial;
  __rc_state.lastMode=d.__mode||'replace';
  __rc_state.modes[d.__partial]=d.__mode||'replace';
  if(d.__query)for(var k in d.__query)__rc_state.partials[k]=d.__partial
}
function __rc_pick(keys){
  for(var i=0;i<keys.length;i++){
    var p=__rc_state.partials[keys[i]];
    if(p&&__rc_node(p))return p
  }
  return __rc_state.lastPartial&&__rc_node(__rc_state.lastPartial)?__rc_state.lastPartial:null
}
function __rc_merge(a,b){
  if(!a||!b)return;
  if(a.nodeType!==b.nodeType||a.nodeName!==b.nodeName){a.replaceWith(b);return b}
  if(a.nodeType===3){if(a.nodeValue!==b.nodeValue)a.nodeValue=b.nodeValue;return a}
  if(a.nodeType!==1)return a;
  for(var i=a.attributes.length-1;i>=0;i--){
    var n=a.attributes[i].name;
    if(!b.hasAttribute(n))a.removeAttribute(n)
  }
  for(var j=0;j<b.attributes.length;j++){
    var at=b.attributes[j];
    if(a.getAttribute(at.name)!==at.value)a.setAttribute(at.name,at.value)
  }
  var ac=Array.from(a.childNodes),bc=Array.from(b.childNodes),used=new Set;
  function key(x){return x.nodeType===1&&(x.id||x.getAttribute('data-key')||x.getAttribute('key'))}
  for(var k=0;k<bc.length;k++){
    var nb=bc[k],kb=key(nb),old=null;
    if(kb){
      for(var m=0;m<ac.length;m++)if(!used.has(m)&&key(ac[m])===kb){old=ac[m];used.add(m);break}
    }else if(k<ac.length&&!used.has(k)){old=ac[k];used.add(k)}
    if(old){
      var merged=__rc_merge(old,nb)||old;
      if(a.childNodes[k]!==merged)a.insertBefore(merged,a.childNodes[k]||null)
    }else a.insertBefore(nb,a.childNodes[k]||null)
  }
  while(a.childNodes.length>bc.length)a.removeChild(a.lastChild)
  return a
}
function __rc_apply_html(el,d){
  if(!el)return;
  if(d.__mode==='patch'){
    if(d.__merge&&window[d.__merge])window[d.__merge](el,d.__html,d);
    else{
      var w=el.cloneNode(false);
      w.innerHTML=d.__html;
      __rc_merge(el,w)
    }
  }else{
    if(d.__replace&&window[d.__replace])window[d.__replace](el,d.__html,d);
    else el.innerHTML=d.__html
  }
}
function __rc_apply(d){
  if(d.__script)(0,eval)(d.__script);
  if(d.__client)__rc_apply_client(d.__client);
  if(d.__cookies)for(var ck=0;ck<d.__cookies.length;ck++)document.cookie=d.__cookies[ck];
  if(d.__query){
    var u=new URL(location.href);
    for(var k in d.__query){
      var v=d.__query[k];
      if(v===null||v===undefined)u.searchParams.delete(k);
      else u.searchParams.set(k,String(v))
    }
    history.pushState(null,'',u.pathname+u.search+u.hash);
    __rc_state.lastSearch=location.search
  }
  __rc_remember(d);
  if(d.__partial)__rc_apply_html(__rc_node(d.__partial),d);
  else if(d.__swap)document.querySelector(d.__swap.sel).outerHTML=d.__swap.html;
  else if(d.__full)document.documentElement.innerHTML=d.__full;
  else __rc_state.lastSearch=location.search
  if(typeof __rc_bind_client_refs==='function')__rc_bind_client_refs(document)
}
function __rc_http(path,a,h,q){
  return fetch(__rc_q(path,q),{method:'POST',headers:h,body:JSON.stringify(a||null)})
    .then(function(r){return r.json()})
}
var __rc_ws=window.__rc_ws||(window.__rc_ws={sock:null,pending:{},seq:0,connecting:false,ok:false});
function __rc_ws_url(){
  var p=window.__REACTOR_WS_PATH||'/__reactor_ws';
  return (location.protocol==='https:'?'wss:':'ws:')+'//'+location.host+p
}
function __rc_ws_connect(){
  if(window.__REACTOR_SIDECAR_TRANSPORT==='http')return Promise.reject(new Error('ws disabled'));
  if(!('WebSocket'in window))return Promise.reject(new Error('ws unavailable'));
  if(__rc_ws.sock&&__rc_ws.sock.readyState===1)return Promise.resolve(__rc_ws.sock);
  if(__rc_ws.connecting)return new Promise(function(res,rej){
    var n=0,t=setInterval(function(){
      if(__rc_ws.sock&&__rc_ws.sock.readyState===1){clearInterval(t);res(__rc_ws.sock)}
      else if(!__rc_ws.connecting||++n>50){clearInterval(t);rej(new Error('ws connect timeout'))}
    },20)
  });
  __rc_ws.connecting=true;
  return new Promise(function(res,rej){
    var s=new WebSocket(__rc_ws_url());
    __rc_ws.sock=s;
    s.onopen=function(){__rc_ws.connecting=false;__rc_ws.ok=true;res(s)};
    s.onerror=function(){__rc_ws.connecting=false;__rc_ws.ok=false;rej(new Error('ws error'))};
    s.onclose=function(){__rc_ws.connecting=false;__rc_ws.ok=false;__rc_ws.sock=null};
    s.onmessage=function(ev){
      var d;
      try{d=JSON.parse(ev.data)}catch(e){return}
      if(!d||d.type!=='response')return;
      var p=__rc_ws.pending[d.requestId];
      if(!p)return;
      delete __rc_ws.pending[d.requestId];
      if(d.status>=400){p.reject(new Error(d.body||('ws status '+d.status)));return}
      try{p.resolve(typeof d.body==='string'?JSON.parse(d.body):d.body)}catch(e){p.resolve(d)}
    }
  })
}
function __rc_ws_call(path,a,h){
  return __rc_ws_connect().then(function(s){
    return new Promise(function(res,rej){
      var id='rc_'+(++__rc_ws.seq);
      __rc_ws.pending[id]={resolve:res,reject:rej};
      var q={},sp=new URLSearchParams(location.search?location.search.slice(1):'');
      sp.forEach(function(v,k){q[k]=v});
      s.send(JSON.stringify({type:'request',requestId:id,method:'POST',path:path,query:q,headers:h,body:a||null}))
    })
  })
}
function __rc_valid(d,p){
  if(!p)return true;
  return !!(d&&(d.__partial||d.__html||d.__swap||d.__full))
}
function __rc_call(path,a,h,q,p,c){
  c=c||window.__REACTOR_SIDECAR_TRANSPORT||'ws-fallback';
  if(c==='http')return __rc_http(path,a,h,q);
  if(c==='ws')return __rc_ws_call(path,a,h);
  return __rc_ws_call(path,a,h).then(function(d){
    return __rc_valid(d,p)?d:__rc_http(path,a,h,q)
  }).catch(function(){return __rc_http(path,a,h,q)})
}
function __rc(id,a,p,c){
  var h={'Content-Type':'application/json'},q=location.search?location.search.slice(1):'';
  var cv=__rc_client_values();
  var t=window.event&&window.event.currentTarget,td,th,pt,started=Date.now();
  if(t&&t.setAttribute){
    td=t.disabled;
    th=t.innerHTML;
    t.setAttribute('data-reactor-loading','true');
    t.setAttribute('aria-busy','true');
    if((t.tagName==='BUTTON'||t.getAttribute('role')==='button')&&t.textContent)t.textContent=t.getAttribute('data-reactor-loading-text')||'Loading...';
    if('disabled'in t)t.disabled=true
  }
  if(p){
    pt=__rc_node(p);
    if(pt&&pt.setAttribute){
      pt.setAttribute('data-reactor-loading','true');
      pt.setAttribute('aria-busy','true')
    }
  }
  if(p)h['X-Reactor-Partial']=p;
  h['X-Reactor-Route']=location.pathname;
  if(q)h['X-Reactor-Query']=q;
  if(cv)h['X-Reactor-Client-Values']=cv;
  __rc_call('/__rc/'+id,a,h,q,p,c)
    .then(function(d){
      var wait=Math.max(0,180-(Date.now()-started));
      return wait?new Promise(function(resolve){setTimeout(function(){resolve(d)},wait)}):d
    })
    .then(__rc_apply)
    .catch(function(e){console.error('__rc error:',e);if(c==='ws'||c==='http')alert('server-reactor sidecar '+c+' error: '+(e&&e.message||e))})
    .finally(function(){
      if(t&&t.removeAttribute){
        if(th!==undefined)t.innerHTML=th;
        t.removeAttribute('data-reactor-loading');
        t.removeAttribute('aria-busy');
        if('disabled'in t)t.disabled=td
      }
      if(pt&&pt.removeAttribute){
        pt.removeAttribute('data-reactor-loading');
        pt.removeAttribute('aria-busy')
      }
    })
}
addEventListener('popstate',function(){
  var keys=__rc_changed(__rc_state.lastSearch,location.search),p=__rc_pick(keys);
  __rc_state.lastSearch=location.search;
  if(!p)return;
  var h={'X-Reactor-Partial':p,'X-Reactor-Route':location.pathname},cv=__rc_client_values();
  if(cv)h['X-Reactor-Client-Values']=cv;
  fetch(__rc_q(p,location.search?location.search.slice(1):''),{headers:h})
    .then(function(r){return r.text()})
    .then(function(h){
      __rc_apply_html(__rc_node(p),{__html:h,__mode:__rc_state.modes[p]||__rc_state.lastMode||'patch'})
    })
    .catch(function(e){console.error('__rc popstate error:',e)})
})
function __rc_client_values(){
  var ks=window.__rc_client_value_keys||[],out={},has=false;
  window.__rc_client_value_sources=window.__rc_client_value_sources||{};
  for(var i=0;i<ks.length;i++){
    var k=ks[i],v=null;
    if(k.clientOnly)continue;
    try{
      var d=window.__rc_client_value_sources[k.source];
      if(d&&typeof d.get==='function')v=d.get(k);
      else if(window.__rc_client_value_cache)v=window.__rc_client_value_cache[k.storageKey]
    }catch(e){}
    if(v!==null&&v!==undefined){
      (out[k.source]||(out[k.source]={}))[k.storageKey]=String(v);
      has=true
    }
  }
  return has?JSON.stringify(out):''
}
function __rc_client_value_find(r){
  var ks=window.__rc_client_value_keys||[];
  for(var i=0;i<ks.length;i++){
    var k=ks[i];
    if(k.source===r.source&&k.storageKey===r.storageKey)return k
  }
  return r
}
function __rc_client_value_read(r){
  var k=__rc_client_value_find(r),v=null;
  window.__rc_client_value_cache=window.__rc_client_value_cache||{};
  window.__rc_client_value_sources=window.__rc_client_value_sources||{};
  try{
    var d=window.__rc_client_value_sources[k.source];
    if(d&&typeof d.get==='function')v=d.get(k);
    else v=window.__rc_client_value_cache[k.storageKey]
  }catch(e){}
  if(v===null||v===undefined)v=k.initial!==undefined?k.initial:r.initial;
  return v
}
function __rc_client_value_write(r,v){
  var k=__rc_client_value_find(r);
  window.__rc_client_value_cache=window.__rc_client_value_cache||{};
  window.__rc_client_value_sources=window.__rc_client_value_sources||{};
  try{
    var d=window.__rc_client_value_sources[k.source];
    if(d&&typeof d.set==='function')d.set(k,v);
    else if(v===null||v===undefined)delete window.__rc_client_value_cache[k.storageKey];
    else window.__rc_client_value_cache[k.storageKey]=String(v)
  }catch(e){}
  window.dispatchEvent(new CustomEvent('reactor:client-value-change',{detail:{source:k.source,key:k.key,storageKey:k.storageKey,value:v,clientOnly:!!k.clientOnly}}))
}
function __rc_apply_client_value_ref_node(node,ref,value){
  var attr=node.getAttribute&&node.getAttribute('data-rc-bind-attr');
  if(attr)node.setAttribute(attr,value==null?'':String(value));
  else if(node.type==='checkbox')node.checked=value===true||value==='true'||value==='1';
  else if('value'in node)node.value=value==null?'':String(value);
  else node.textContent=value==null?'':String(value)
}
function __rc_client_value_ref(r){
  return {
    __clientValueRef:true,
    source:r.source,
    key:r.key,
    storageKey:r.storageKey,
    clientOnly:!!r.clientOnly,
    initial:r.initial,
    get value(){return __rc_client_value_read(r)},
    set:function(v){
      var prev=__rc_client_value_read(r);
      var next=typeof v==='function'?v(prev):v;
      __rc_client_value_write(r,next)
    },
    setValue:function(v){this.set(v)}
  }
}
function __rc_bind_client_refs(root){
  root=root||document;
  var fns=root.querySelectorAll?root.querySelectorAll('[data-rc-ref]'):[];
  for(var i=0;i<fns.length;i++){
    var el=fns[i];
    if(el.__rc_ref_bound)continue;
    el.__rc_ref_bound=true;
    var id=el.getAttribute('data-rc-ref'),fn=id&&window[id];
    if(typeof fn==='function')try{fn(el)}catch(e){setTimeout(function(){throw e},0)}
  }
  var vals=root.querySelectorAll?root.querySelectorAll('[data-rc-value-ref]'):[];
  for(var j=0;j<vals.length;j++){
    var node=vals[j];
    if(node.__rc_value_ref_bound)continue;
    var raw=node.getAttribute('data-rc-value-ref'),ref=null;
    try{ref=raw?JSON.parse(raw):null}catch(e){}
    if(!ref)continue;
    node.__rc_value_ref_bound=true;
    __rc_apply_client_value_ref_node(node,ref,__rc_client_value_read(ref));
    node.addEventListener('input',function(r,n){return function(){
      __rc_client_value_write(r,n.type==='checkbox'?!!n.checked:n.value)
    }}(ref,node));
    node.addEventListener('change',function(r,n){return function(){
      __rc_client_value_write(r,n.type==='checkbox'?!!n.checked:n.value)
    }}(ref,node))
  }
}
function __rc_bind_client_refs_when_ready(){
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',function(){__rc_bind_client_refs(document)},{once:true});
  else __rc_bind_client_refs(document)
}
function __rc_prime_client_values(){
  var ks=window.__rc_client_value_keys||[];
  window.__rc_client_value_cache=window.__rc_client_value_cache||{};
  window.__rc_client_value_sources=window.__rc_client_value_sources||{};
  for(var i=0;i<ks.length;i++){
    var k=ks[i],d=window.__rc_client_value_sources[k.source];
    if(k.initial!==undefined&&window.__rc_client_value_cache[k.storageKey]===undefined)window.__rc_client_value_cache[k.storageKey]=String(k.initial);
    try{if(d&&typeof d.prime==='function')d.prime(k)}catch(e){}
  }
}
window.addEventListener('reactor:client-value-change',function(event){
  var detail=event.detail||{},nodes=document.querySelectorAll?document.querySelectorAll('[data-rc-value-ref]'):[];
  for(var i=0;i<nodes.length;i++){
    var node=nodes[i],raw=node.getAttribute('data-rc-value-ref'),ref=null;
    try{ref=raw?JSON.parse(raw):null}catch(e){}
    if(ref&&ref.source===detail.source&&ref.storageKey===detail.storageKey)__rc_apply_client_value_ref_node(node,ref,detail.value)
  }
});
function __rc_register_client_value_source(n,d){
  window.__rc_client_value_sources=window.__rc_client_value_sources||{};
  window.__rc_client_value_sources[n]=d
}
function __rc_apply_client(p){
  window.__rc_client_value_sources=window.__rc_client_value_sources||{};
  for(var s in p){
    var m=p[s]||{};
    for(var k in m){
      var v=m[k];
      try{
        var d=window.__rc_client_value_sources[s],def=(window.__rc_client_value_keys||[]).filter(function(x){return x.source===s&&x.storageKey===k})[0]||{source:s,key:k,storageKey:k};
        if(d&&typeof d.set==='function'){
          d.set(def,v)
        }else{
          window.__rc_client_value_cache=window.__rc_client_value_cache||{};
          if(v===null||v===undefined)delete window.__rc_client_value_cache[k];else window.__rc_client_value_cache[k]=String(v)
        }
      }catch(e){}
    }
  }
}
__rc_bind_client_refs_when_ready();
`;
  var SidecarRegistry = class {
    _handlers = /* @__PURE__ */ new Map();
    _responders = /* @__PURE__ */ new Map();
    _pathToId = /* @__PURE__ */ new Map();
    _counter = 0;
    _responderCounter = 0;
    _clientFnCounter = 0;
    _clientFns = /* @__PURE__ */ new Map();
    _clientFnConnectionCounter = 0;
    _clientFnConnections = /* @__PURE__ */ new Map();
    _clientValueSources = /* @__PURE__ */ new Map();
    _serverFnCounter = 0;
    _serverFns = /* @__PURE__ */ new Map();
    _serverFnNameToId = /* @__PURE__ */ new Map();
    _autoResponderCounter = 0;
    _centerId;
    _ttlTimer = null;
    _queryPatch = {};
    _cookiePatch = [];
    _clientValueKeys = /* @__PURE__ */ new Map();
    _clientValuePatch = {};
    constructor(centerId) {
      this._centerId = centerId;
    }
    /** Register a handler, return its auto-gen ID */
    register(fn, partialUrl, opts = {}) {
      const id = `h_${this._counter++}`;
      this._handlers.set(id, {
        fn,
        centerId: this._centerId,
        partialUrl,
        channel: opts.channel ?? "ws-fallback",
        scope: opts.scope,
        sessionId: opts.sessionId,
        debounceMs: opts.debounceMs,
        meta: opts.meta,
        rejectCount: 0
      });
      return id;
    }
    /** Update an existing handler's function (keeps same ID) */
    update(id, fn, partialUrl, opts = {}) {
      const existing = this._handlers.get(id);
      if (existing) {
        existing.fn = fn;
        existing.partialUrl = partialUrl;
        existing.channel = opts.channel ?? existing.channel ?? "ws-fallback";
        existing.scope = opts.scope ?? existing.scope;
        existing.sessionId = opts.sessionId ?? existing.sessionId;
        existing.debounceMs = opts.debounceMs ?? existing.debounceMs;
        existing.meta = opts.meta ?? existing.meta;
      }
    }
    /** Get a handler by ID */
    get(id) {
      return this._handlers.get(id);
    }
    /** Check if a handler exists */
    has(id) {
      return this._handlers.has(id);
    }
    /** Execute a handler by ID */
    async execute(id, args) {
      const handler = this._handlers.get(id);
      if (!handler)
        throw new Error(`[sidecar] Unknown handler: ${id}`);
      const now = Date.now();
      if (handler.debounceMs && handler.lastInvokeAt && now - handler.lastInvokeAt < handler.debounceMs) {
        handler.rejectCount = (handler.rejectCount || 0) + 1;
        throw new Error(`[sidecar] Handler ${id} rejected by debounce window`);
      }
      if (handler.sessionId && args && typeof args === "object" && args.sessionId !== void 0 && args.sessionId !== handler.sessionId) {
        handler.rejectCount = (handler.rejectCount || 0) + 1;
        throw new Error(`[sidecar] Handler ${id} rejected foreign session ${String(args.sessionId)}`);
      }
      handler.lastInvokeAt = now;
      await handler.fn(args);
    }
    /** Queue query updates produced by query-trigger setters. */
    queueQueryPatch(patch) {
      for (const [key, value] of Object.entries(patch)) {
        if (!key)
          continue;
        this._queryPatch[key] = value === null || value === void 0 ? null : String(value);
      }
    }
    /** Consume and clear queued query updates after a sidecar handler runs. */
    consumeQueryPatch() {
      const keys = Object.keys(this._queryPatch);
      if (keys.length === 0)
        return void 0;
      const patch = this._queryPatch;
      this._queryPatch = {};
      return patch;
    }
    /** Queue Set-Cookie headers produced by cookie-trigger setters. */
    queueCookiePatch(cookie) {
      if (Array.isArray(cookie))
        this._cookiePatch.push(...cookie.filter(Boolean));
      else if (cookie)
        this._cookiePatch.push(cookie);
    }
    /** Consume and clear queued Set-Cookie headers after a sidecar handler runs. */
    consumeCookiePatch() {
      if (this._cookiePatch.length === 0)
        return void 0;
      const patch = this._cookiePatch;
      this._cookiePatch = [];
      return patch;
    }
    /** Register a browser-owned value so the runtime knows which keys to push. */
    registerClientValue(key) {
      this._clientValueKeys.set(`${key.source}:${key.storageKey}`, key);
    }
    /** Register a browser-owned value source driver. */
    registerClientValueSource(source, driverScript) {
      if (!source || !driverScript)
        return;
      this._clientValueSources.set(source, driverScript);
    }
    /** Queue browser storage updates produced by useClientValue setters. */
    queueClientValuePatch(source, storageKey, value) {
      if (!this._clientValuePatch[source])
        this._clientValuePatch[source] = {};
      this._clientValuePatch[source][storageKey] = value;
    }
    /** Consume and clear browser storage updates after a sidecar handler runs. */
    consumeClientValuePatch() {
      const sources = Object.keys(this._clientValuePatch);
      if (sources.length === 0)
        return void 0;
      const patch = this._clientValuePatch;
      this._clientValuePatch = {};
      return patch;
    }
    /** Generate runtime key registration for client-owned value sources. */
    getClientValueScript() {
      if (this._clientValueKeys.size === 0 && this._clientValueSources.size === 0)
        return "";
      const parts = [];
      for (const [source, driver] of this._clientValueSources) {
        parts.push(`__rc_register_client_value_source(${JSON.stringify(source)},${driver});`);
      }
      if (this._clientValueKeys.size > 0) {
        parts.push(`window.__rc_client_value_keys=${JSON.stringify(Array.from(this._clientValueKeys.values()))};if(window.__rc_prime_client_values)__rc_prime_client_values();`);
      }
      return parts.join("");
    }
    /** Generate client-side scripts needed after a partial/island refresh. */
    getRefreshScript() {
      return [this.getServerFnScript(), this.getClientFnScript(), this.getClientValueScript()].filter(Boolean).join("");
    }
    /** Generate the client-side runtime JS (injected once per page) */
    getRuntimeJS() {
      return SIDECAR_RUNTIME_JS;
    }
    /** Total registered handlers */
    get size() {
      return this._handlers.size;
    }
    /** Whether any client-owned value source/key has been registered. */
    get hasClientValues() {
      return this._clientValueKeys.size > 0 || this._clientValueSources.size > 0;
    }
    /** Return primitive link metadata for a server event handler. */
    getHandlerLink(id, opts = {}) {
      const handler = this._handlers.get(id);
      if (!handler)
        return void 0;
      return {
        id,
        url: buildBypassUrl(`/__rc/${id}`, opts.baseUrl),
        method: "POST",
        direction: "client-to-server",
        channel: opts.channel ?? handler.channel ?? "ws-fallback",
        meta: {
          kind: "handler",
          centerId: handler.centerId,
          partialUrl: handler.partialUrl,
          scope: handler.scope,
          sessionId: handler.sessionId,
          debounceMs: handler.debounceMs,
          rejectCount: handler.rejectCount || 0,
          ...handler.meta || {}
        }
      };
    }
    /** List primitive link metadata for all server event handlers. */
    listHandlerLinks(opts = {}) {
      return Array.from(this._handlers.keys(), (id) => this.getHandlerLink(id, opts)).filter(Boolean);
    }
    /**
     * Return primitive bypass metadata for any registered sidecar endpoint.
     * This is the non-HTML entry point custom clients can use instead of
     * reading generated event attributes.
     */
    getBypassLink(id, opts = {}) {
      const handlerLink = this.getHandlerLink(id, opts);
      if (handlerLink)
        return handlerLink;
      const serverFn = this._serverFns.get(id);
      if (serverFn) {
        return {
          id,
          url: buildBypassUrl(`/__rc/${id}`, opts.baseUrl),
          method: "POST",
          direction: "client-to-server",
          channel: opts.channel ?? "ws-fallback",
          meta: { kind: "server-function", centerId: this._centerId, name: serverFn.name, sessionId: serverFn.sessionId }
        };
      }
      const responder = this._responders.get(id);
      if (responder) {
        return {
          id,
          url: buildBypassUrl(responder.path, opts.baseUrl),
          method: "GET",
          direction: "client-to-server",
          channel: opts.channel ?? "ws-fallback",
          meta: {
            kind: "responder",
            centerId: responder.centerId,
            responderId: responder.id,
            mode: responder.mode,
            parentId: responder.parentId
          }
        };
      }
      return void 0;
    }
    /** List all primitive bypass endpoints known to this registry. */
    listBypassLinks(opts = {}) {
      const links = [];
      for (const id of this._handlers.keys())
        links.push(this.getBypassLink(id, opts));
      for (const id of this._serverFns.keys())
        links.push(this.getBypassLink(id, opts));
      for (const id of this._responders.keys())
        links.push(this.getBypassLink(id, opts));
      return links;
    }
    // ── Client Function Registry ───────────────────────────────────────────
    /** Register a client-side function. Returns its ID (cf_0, cf_1, ...). */
    registerClientFn(fnBody, depsJson, isAsync = false, opts = {}) {
      const id = `cf_${this._clientFnCounter++}`;
      this._clientFns.set(id, { fnBody, depsJson, isAsync, serverCallable: opts.serverCallable ?? false });
      return id;
    }
    /** Get a client function by ID */
    getClientFn(id) {
      return this._clientFns.get(id);
    }
    /** Update an existing client function's body (keeps same ID) */
    updateClientFn(id, fnBody, depsJson, isAsync = false, opts = {}) {
      const entry = this._clientFns.get(id);
      if (entry) {
        entry.fnBody = fnBody;
        entry.depsJson = depsJson;
        entry.isAsync = isAsync;
        if (opts.serverCallable !== void 0)
          entry.serverCallable = opts.serverCallable;
      }
    }
    /** Total registered client functions */
    get clientFnSize() {
      return this._clientFns.size;
    }
    /** Whether a client function was explicitly declared server-callable. */
    isClientFnServerCallable(id) {
      return this._clientFns.get(id)?.serverCallable === true;
    }
    /**
     * Mount a browser-owned client function connection for one component.
     *
     * A client function definition (`cf_N`) is static script. A connection is the
     * live, component-scoped channel that says the browser currently has that
     * function mounted and can receive a server-to-client invocation.
     */
    mountClientFunction(opts) {
      const clientFn = this._clientFns.get(opts.clientFnId);
      if (!clientFn) {
        throw new Error(`[sidecar] Unknown client function: ${opts.clientFnId}`);
      }
      if (!clientFn.serverCallable) {
        throw new Error(`[sidecar] Client function is not declared server-callable: ${opts.clientFnId}`);
      }
      const id = `cfc_${this._clientFnConnectionCounter++}`;
      const connection = {
        id,
        centerId: this._centerId,
        componentId: opts.componentId,
        clientFnId: opts.clientFnId,
        channel: opts.channel ?? "ws-fallback",
        connected: true,
        invoke: opts.invoke,
        meta: opts.meta
      };
      this._clientFnConnections.set(id, connection);
      return connection;
    }
    /** Disconnect a mounted client function connection. */
    unmountClientFunction(connectionId) {
      const connection = this._clientFnConnections.get(connectionId);
      if (!connection)
        return false;
      connection.connected = false;
      this._clientFnConnections.delete(connectionId);
      return true;
    }
    /** Get a mounted client function connection by ID. */
    getClientFunctionConnection(connectionId) {
      return this._clientFnConnections.get(connectionId);
    }
    /** List live client function connections, optionally scoped to a component. */
    listClientFunctionConnections(componentId) {
      const connections = Array.from(this._clientFnConnections.values());
      return componentId ? connections.filter((connection) => connection.componentId === componentId) : connections;
    }
    /** Total mounted client function connections. */
    get clientFunctionConnectionSize() {
      return this._clientFnConnections.size;
    }
    /**
     * Server-to-client call through a mounted component connection.
     *
     * Runtime adapters provide `invoke` to bridge the request to the browser
     * channel. Tests and custom runtimes can use the same interface without
     * scraping generated HTML.
     */
    async callClientFunction(connectionId, args, thisArg) {
      const connection = this._clientFnConnections.get(connectionId);
      if (!connection || !connection.connected) {
        throw new Error(`[sidecar] Client function connection is not mounted: ${connectionId}`);
      }
      if (!connection.invoke) {
        throw new Error(`[sidecar] Client function connection has no invoker: ${connectionId}`);
      }
      return connection.invoke({
        callId: `cfc_call_${Date.now()}_${Math.random().toString(36).slice(2)}`,
        centerId: this._centerId,
        connectionId,
        componentId: connection.componentId,
        clientFnId: connection.clientFnId,
        channel: connection.channel,
        args,
        thisArg
      });
    }
    /** Call the first live client function connection mounted by a component. */
    async callClientFunctionByComponent(componentId, args, thisArg) {
      const connection = this.listClientFunctionConnections(componentId)[0];
      if (!connection)
        throw new Error(`[sidecar] No mounted client function connection for component: ${componentId}`);
      return this.callClientFunction(connection.id, args, thisArg);
    }
    /** Generate the <script> block for all registered client functions */
    getClientFnScript() {
      if (this._clientFns.size === 0)
        return "";
      const parts = [];
      const reviveDeps = '(function revive(v){if(!v||typeof v!=="object")return v;if(v.__serverFnId)return function(a){return __serverCall(v.__serverFnId,a,v.__serverFnSessionId)};if(v.__clientValueRef&&typeof __rc_client_value_ref==="function")return __rc_client_value_ref(v);if(Array.isArray(v)){for(var i=0;i<v.length;i++)v[i]=revive(v[i]);return v}for(var k in v)v[k]=revive(v[k]);return v})';
      for (const [id, entry] of this._clientFns) {
        if (entry.depsJson !== "{}") {
          parts.push(`var ${id}_deps=${reviveDeps}(${entry.depsJson});`);
        }
        const body = entry.depsJson !== "{}" ? entry.fnBody.replace(/__deps\./g, `${id}_deps.`) : entry.fnBody;
        parts.push(`${entry.isAsync ? "async " : ""}function ${id}(){var event=window.event,node=arguments[0],__name=function(fn){return fn};${body}}`);
      }
      return parts.join("");
    }
    // ── Server Function Registry ──────────────────────────────────────────
    /** Register a server function callable from client code. Returns its ID (sfn_0, sfn_1, ...). */
    registerServerFn(name, fn, existingId, opts = {}) {
      if (existingId) {
        const entry = this._serverFns.get(existingId);
        if (entry) {
          entry.fn = fn;
          entry.sessionId = opts.sessionId ?? entry.sessionId;
          if (name) {
            this._serverFnNameToId.delete(entry.name);
            entry.name = name;
            this._serverFnNameToId.set(name, existingId);
          }
          return createServerFunctionHandle(entry.id, entry.name, entry.sessionId);
        }
      }
      const finalName = name || `sf_${Math.random().toString(36).slice(2, 8)}`;
      const registeredId = name ? this._serverFnNameToId.get(name) : void 0;
      if (name && registeredId) {
        const entry = this._serverFns.get(registeredId);
        if (entry) {
          entry.fn = fn;
          entry.sessionId = opts.sessionId ?? entry.sessionId;
          return createServerFunctionHandle(registeredId, entry.name, entry.sessionId);
        }
      }
      const id = `sfn_${this._serverFnCounter++}`;
      this._serverFns.set(id, { fn, id, name: finalName, sessionId: opts.sessionId });
      this._serverFnNameToId.set(finalName, id);
      return createServerFunctionHandle(id, finalName, opts.sessionId);
    }
    /** Get a server function by ID */
    getServerFn(id) {
      return this._serverFns.get(id);
    }
    /** Get a server function by its registered name */
    getServerFnByName(name) {
      const id = this._serverFnNameToId.get(name);
      return id ? this._serverFns.get(id) : void 0;
    }
    /** Execute a server function by ID — returns the function's return value */
    async executeServerFn(id, args, opts = {}) {
      const entry = this._serverFns.get(id);
      if (!entry)
        throw new Error(`[sidecar] Unknown server function: ${id}`);
      if (entry.sessionId && opts.sessionId && entry.sessionId !== opts.sessionId) {
        throw new Error(`[sidecar] Server function ${id} rejected foreign session ${String(opts.sessionId)}`);
      }
      return entry.fn(args);
    }
    /** Execute a server function by its registered name — returns the function's return value */
    async executeServerFnByName(name, args) {
      const entry = this.getServerFnByName(name);
      if (!entry)
        throw new Error(`[sidecar] Unknown server function: ${name}`);
      return entry.fn(args);
    }
    /** Total registered server functions */
    get serverFnSize() {
      return this._serverFns.size;
    }
    /** Generate the client-side __server proxy JS for all registered server functions */
    getServerFnScript() {
      if (this._serverFns.size === 0)
        return "";
      const parts = [
        "function __serverCall(id,a,s){var h={'Content-Type':'application/json','X-Reactor-Route':location.pathname},q=location.search?location.search.slice(1):'',cv=typeof __rc_client_values==='function'?__rc_client_values():'',p=typeof __rc_scope==='function'?__rc_scope():'';if(p)h['X-Reactor-Partial']=p;if(s)h['X-Reactor-Session']=s;if(q)h['X-Reactor-Query']=q;if(cv)h['X-Reactor-Client-Values']=cv;var c=typeof __rc_call==='function'?__rc_call:function(path,args,headers,query){return fetch(path+(query?(path.indexOf('?')===-1?'?':'&')+query:''),{method:'POST',headers:headers,body:JSON.stringify(args||null)}).then(function(r){return r.json()})};return c('/__rc/'+id,a,h,q).then(function(d){if(d.__error)throw new Error(d.__error);if(typeof __rc_apply==='function')__rc_apply(d);return d.__result}).catch(function(e){console.error('__serverCall error:',e)})}"
      ];
      const methods = [];
      for (const [id, entry] of this._serverFns) {
        methods.push(`"${entry.name}":function(a){return __serverCall('${id}',a,${JSON.stringify(entry.sessionId || "")})}`);
      }
      parts.push(`var __server={${methods.join(",")}};`);
      return parts.join(";");
    }
    // ── Responder Registry (Islands + Partials) ────────────────────────────
    /** Generate a unique internal responder path for islands/partials without a public path. */
    createAutoResponderPath(parentId = this._centerId) {
      return `/__partial/${encodeURIComponent(parentId || this._centerId)}/${this._autoResponderCounter++}`;
    }
    /** Register a responder — returns the entry with id and path */
    registerResponder(path, opts) {
      const id = `i_${this._responderCounter++}`;
      const fullPath = path.startsWith("/") ? path : "/" + path;
      const entry = {
        id,
        path: fullPath,
        render: opts.render,
        centerId: this._centerId,
        ttl: opts.ttl ?? 0,
        lastAccess: Date.now(),
        parentId: opts.parentId ?? "",
        mode: opts.mode ?? "replace",
        mergeId: opts.mergeId,
        replaceId: opts.replaceId
      };
      this._responders.set(id, entry);
      this._pathToId.set(fullPath, id);
      if (!this._ttlTimer && this._responders.size > 0) {
        this._ttlTimer = setInterval(() => this._sweep(), 6e4);
        if (this._ttlTimer)
          this._ttlTimer.unref?.();
      }
      return entry;
    }
    /** Unregister a responder by ID */
    unregisterResponder(id) {
      const entry = this._responders.get(id);
      if (!entry)
        return false;
      this._responders.delete(id);
      this._pathToId.delete(entry.path);
      if (this._responders.size === 0 && this._ttlTimer) {
        clearInterval(this._ttlTimer);
        this._ttlTimer = null;
      }
      return true;
    }
    /** Get a responder by ID */
    getResponder(id) {
      return this._responders.get(id);
    }
    /** Get a responder by path */
    getResponderByPath(path) {
      const id = this._pathToId.get(path.startsWith("/") ? path : "/" + path);
      if (id === void 0)
        return void 0;
      return this._responders.get(id);
    }
    /** Heartbeat — update lastAccess to reset TTL */
    heartbeat(id) {
      const entry = this._responders.get(id);
      if (entry)
        entry.lastAccess = Date.now();
    }
    /** Render a responder — returns WriterNode, updates heartbeat */
    renderResponder(id) {
      const entry = this._responders.get(id);
      if (!entry)
        return null;
      entry.lastAccess = Date.now();
      return entry.render();
    }
    /** Total registered responders */
    get responderSize() {
      return this._responders.size;
    }
    /** Sweep expired responders (called by TTL timer) */
    _sweep() {
      const now = Date.now();
      for (const [id, entry] of this._responders) {
        if (entry.ttl > 0 && now - entry.lastAccess > entry.ttl) {
          this._responders.delete(id);
          this._pathToId.delete(entry.path);
        }
      }
      if (this._responders.size === 0 && this._ttlTimer) {
        clearInterval(this._ttlTimer);
        this._ttlTimer = null;
      }
    }
  };
  function buildBypassUrl(path, baseUrl) {
    if (!baseUrl)
      return path;
    return new URL(path, baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`).toString();
  }
  function createServerFunctionHandle(id, name, sessionId) {
    const call = async (args) => {
      const g = globalThis;
      if (typeof g.__serverCall === "function")
        return g.__serverCall(id, args, sessionId);
      throw new Error(`[sidecar] Server function ${id} can only be called through generated client runtime`);
    };
    Object.defineProperties(call, {
      __serverFn: { value: true },
      __serverFnId: { value: id },
      __serverFnName: { value: name },
      __serverFnSessionId: { value: sessionId }
    });
    call.toString = () => `__serverCall(${JSON.stringify(id)}, arguments[0], ${JSON.stringify(sessionId || "")})`;
    return call;
  }
  var _sidecarRegistries = /* @__PURE__ */ new Map();
  function getSidecarRegistry(centerId) {
    let registry = _sidecarRegistries.get(centerId);
    if (!registry) {
      registry = new SidecarRegistry(centerId);
      _sidecarRegistries.set(centerId, registry);
    }
    return registry;
  }
  var EVENT_TO_DOM = {
    onClick: "onclick",
    onDblClick: "ondblclick",
    onChange: "onchange",
    onInput: "oninput",
    onSubmit: "onsubmit",
    onFocus: "onfocus",
    onBlur: "onblur",
    onKeyDown: "onkeydown",
    onKeyUp: "onkeyup",
    onKeyPress: "onkeypress",
    onMouseDown: "onmousedown",
    onMouseUp: "onmouseup",
    onMouseOver: "onmouseover",
    onMouseOut: "onmouseout",
    onTouchStart: "ontouchstart",
    onTouchEnd: "ontouchend",
    onScroll: "onscroll"
  };
  function extractEventHandlers(attrs, registry, partialUrl, hookContext) {
    const handlerIds = [];
    const newAttrs = {};
    for (const key in attrs) {
      if (!Object.prototype.hasOwnProperty.call(attrs, key))
        continue;
      const value = attrs[key];
      if (key.charCodeAt(0) === 111 && key.charCodeAt(1) === 110) {
        const domEvent = EVENT_TO_DOM[key];
        if (domEvent) {
          if (value && typeof value === "object" && value.__clientFn === true) {
            if (hookContext && typeof value.withInferredDeps === "function") {
              ;
              value.withInferredDeps(hookContext.clientValueRefs?.map((entry) => entry.ref) || [], hookContext.componentSource);
            }
            const existingClientId = value.__clientId;
            const clientId = existingClientId ?? registry.registerClientFn(value.browserBody, value.depsJson, value.isAsync, { serverCallable: value.__serverCallable === true });
            if (!existingClientId)
              value.__clientId = clientId;
            handlerIds.push(clientId);
            newAttrs[domEvent] = `${clientId}()`;
          } else if (typeof value === "function") {
            const existingId = value.__sidecarId;
            const channel = value.__sidecarChannel;
            const handlerId = existingId ?? registry.register(value, partialUrl, { channel });
            if (existingId)
              registry.update(existingId, value, partialUrl, { channel });
            handlerIds.push(handlerId);
            const sidecarArgAttr = value.__sidecarArgAttr;
            const sidecarArgExprOverride = value.__sidecarArgExpr;
            const needsValue = !!sidecarArgAttr || !!sidecarArgExprOverride || key === "onChange" || key === "onInput" || key === "onSubmit";
            const valueExpr = `((this&&this.type==='checkbox')?this.checked:this.value)`;
            const submitExpr = `(function(f){var o={};new FormData(f).forEach(function(v,k){if(o[k]!==undefined)o[k]=Array.isArray(o[k])?o[k].concat([v]):[o[k],v];else o[k]=v});return o})(this)`;
            const sidecarArgExpr = sidecarArgExprOverride || (sidecarArgAttr ? `(function(e){try{return JSON.parse(e.getAttribute('${sidecarArgAttr}')||'null')}catch(_){return null}})(this)` : void 0);
            const argExpr = sidecarArgExpr || (key === "onSubmit" ? submitExpr : valueExpr);
            const prefix = key === "onSubmit" ? `event&&event.preventDefault();` : "";
            const channelArg = channel ? `,'${channel}'` : "";
            if (partialUrl) {
              newAttrs[domEvent] = needsValue ? `${prefix}__rc('${handlerId}',${argExpr},'${partialUrl}'${channelArg})` : `${prefix}__rc('${handlerId}',null,'${partialUrl}'${channelArg})`;
            } else {
              newAttrs[domEvent] = needsValue ? `${prefix}__rc('${handlerId}',${argExpr}${channel ? `,null,'${channel}'` : ""})` : channel ? `${prefix}__rc('${handlerId}',null,null,'${channel}')` : `${prefix}__rc('${handlerId}')`;
            }
          }
        }
      } else {
        newAttrs[key] = value;
      }
    }
    return { attrs: newAttrs, handlerIds };
  }
  var _sidecarScript = null;
  function getSidecarScript() {
    if (!_sidecarScript) {
      const runtimeJs = SIDECAR_RUNTIME_JS;
      _sidecarScript = $static("sidecar-runtime", () => {
        return new HtmlEleWriter("script", { dangerouslySetInnerHTML: { __html: runtimeJs } }, []);
      });
    }
    return _sidecarScript;
  }
  var SidecarScript = new Proxy({}, { get: () => getSidecarScript() });

  // ../../server-reactor/dist/channel-lease.js
  var ChannelLeaseRegistry = class {
    _connectionSeq = 0;
    _leaseSeq = 0;
    _connections = /* @__PURE__ */ new Map();
    _leases = /* @__PURE__ */ new Map();
    registerConnection(info) {
      const existing = this._connections.get(info.connectionId);
      if (existing) {
        existing.transport = info.transport;
        existing.state = info.state ?? "open";
        existing.meta = info.meta;
        return this.snapshotConnection(existing);
      }
      const record = {
        transport: info.transport,
        connectionId: info.connectionId,
        state: info.state ?? "open",
        meta: info.meta,
        topics: /* @__PURE__ */ new Map()
      };
      this._connections.set(record.connectionId, record);
      return this.snapshotConnection(record);
    }
    unregisterConnection(connectionId) {
      const record = this._connections.get(connectionId);
      if (!record)
        return false;
      for (const leaseIds of record.topics.values()) {
        for (const leaseId of leaseIds)
          this._leases.delete(leaseId);
      }
      return this._connections.delete(connectionId);
    }
    acquire(request) {
      if (!request.topic)
        throw new Error("[channel-lease] topic is required");
      if (!request.ownerId)
        throw new Error("[channel-lease] ownerId is required");
      const transport = request.transport ?? "wss";
      const applyMode = request.applyMode ?? "shared";
      let connection = request.connectionId ? this._connections.get(request.connectionId) : void 0;
      if (!connection && applyMode === "shared")
        connection = this.findOpenConnection(transport);
      let requiresConnection = false;
      if (!connection) {
        requiresConnection = true;
        const connectionId = request.connectionId ?? `${transport}_${++this._connectionSeq}`;
        connection = {
          transport,
          connectionId,
          state: "requested",
          meta: request.meta,
          topics: /* @__PURE__ */ new Map()
        };
        this._connections.set(connectionId, connection);
      }
      const id = `lease_${++this._leaseSeq}`;
      const lease = {
        id,
        topic: request.topic,
        ownerId: request.ownerId,
        direction: request.direction,
        transport: connection.transport,
        applyMode,
        connectionId: connection.connectionId,
        requiresConnection
      };
      this._leases.set(id, lease);
      let topicLeases = connection.topics.get(request.topic);
      if (!topicLeases) {
        topicLeases = /* @__PURE__ */ new Set();
        connection.topics.set(request.topic, topicLeases);
      }
      topicLeases.add(id);
      return { ...lease };
    }
    release(leaseId) {
      const lease = this._leases.get(leaseId);
      if (!lease)
        return false;
      this._leases.delete(leaseId);
      const connection = this._connections.get(lease.connectionId);
      const topicLeases = connection?.topics.get(lease.topic);
      topicLeases?.delete(leaseId);
      if (topicLeases && topicLeases.size === 0)
        connection?.topics.delete(lease.topic);
      return true;
    }
    getLease(leaseId) {
      const lease = this._leases.get(leaseId);
      return lease ? { ...lease } : void 0;
    }
    listLeases() {
      return Array.from(this._leases.values(), (lease) => ({ ...lease }));
    }
    getConnection(connectionId) {
      const record = this._connections.get(connectionId);
      return record ? this.snapshotConnection(record) : void 0;
    }
    listConnections() {
      return Array.from(this._connections.values(), (record) => this.snapshotConnection(record));
    }
    findOpenConnection(transport) {
      for (const record of this._connections.values()) {
        if (record.transport === transport && record.state === "open")
          return record;
      }
      return void 0;
    }
    snapshotConnection(record) {
      return {
        transport: record.transport,
        connectionId: record.connectionId,
        state: record.state,
        meta: record.meta,
        topics: Array.from(record.topics.entries(), ([topic, leaseIds]) => ({
          topic,
          refCount: leaseIds.size,
          leaseIds: Array.from(leaseIds)
        }))
      };
    }
  };
  var _channelLeaseRegistries = /* @__PURE__ */ new Map();
  function getChannelLeaseRegistry(centerId = "default") {
    let registry = _channelLeaseRegistries.get(centerId);
    if (!registry) {
      registry = new ChannelLeaseRegistry();
      _channelLeaseRegistries.set(centerId, registry);
    }
    return registry;
  }
  function deleteChannelLeaseRegistry(centerId) {
    _channelLeaseRegistries.delete(centerId);
  }

  // ../../server-reactor/dist/session-registry.js
  var subSessionContexts = /* @__PURE__ */ new Map();
  var childSessionIds = /* @__PURE__ */ new Map();
  function linkParent(sessionId, parentSessionId) {
    if (!parentSessionId)
      return;
    let children = childSessionIds.get(parentSessionId);
    if (!children) {
      children = /* @__PURE__ */ new Set();
      childSessionIds.set(parentSessionId, children);
    }
    children.add(sessionId);
  }
  function unlinkParent(sessionId, parentSessionId) {
    if (!parentSessionId)
      return;
    const children = childSessionIds.get(parentSessionId);
    if (!children)
      return;
    children.delete(sessionId);
    if (children.size === 0)
      childSessionIds.delete(parentSessionId);
  }
  function registerSessionContext(sessionId, context) {
    const prev = subSessionContexts.get(sessionId);
    if (prev?.parentSessionId !== context.parentSessionId) {
      unlinkParent(sessionId, prev?.parentSessionId);
      linkParent(sessionId, context.parentSessionId);
    }
    subSessionContexts.set(sessionId, context);
  }
  function getSubSessionContext(sessionId, parentEvent, parentSessionId) {
    let ctx = subSessionContexts.get(sessionId);
    if (!ctx) {
      ctx = {
        event: parentEvent,
        hookIndex: 0,
        stateSlots: [],
        effects: [],
        cleanups: [],
        memos: /* @__PURE__ */ new Map(),
        refs: /* @__PURE__ */ new Map(),
        providers: [],
        dirty: false,
        sessionId,
        parentSessionId,
        sessionValues: /* @__PURE__ */ new Map()
      };
      subSessionContexts.set(sessionId, ctx);
      linkParent(sessionId, parentSessionId);
    }
    if (ctx.parentSessionId !== parentSessionId) {
      unlinkParent(sessionId, ctx.parentSessionId);
      linkParent(sessionId, parentSessionId);
    }
    ctx.event = parentEvent;
    ctx.hookIndex = 0;
    ctx.sessionId = sessionId;
    ctx.parentSessionId = parentSessionId;
    if (!ctx.sessionValues)
      ctx.sessionValues = /* @__PURE__ */ new Map();
    return ctx;
  }
  function getSessionContext(sessionId) {
    return subSessionContexts.get(sessionId);
  }
  function hasSessionContext(sessionId) {
    return subSessionContexts.has(sessionId);
  }
  function listSessionChildren(sessionId) {
    return Array.from(childSessionIds.get(sessionId) ?? []);
  }
  function deleteSubSession(sessionId) {
    const ctx = subSessionContexts.get(sessionId);
    if (ctx) {
      for (const childId of listSessionChildren(sessionId)) {
        deleteSubSession(childId);
      }
      for (const cleanup of ctx.cleanups) {
        if (cleanup)
          cleanup();
      }
      unlinkParent(sessionId, ctx.parentSessionId);
      childSessionIds.delete(sessionId);
      subSessionContexts.delete(sessionId);
    }
  }

  // ../../server-reactor/dist/hooks.js
  var currentContext = null;
  setClientAuthorContextProvider(() => currentContext);
  function setCurrentContext(ctx) {
    currentContext = ctx;
    if (ctx)
      ctx.hookIndex = 0;
  }
  function getCurrentContext() {
    return currentContext;
  }
  function restoreCurrentContext(ctx) {
    currentContext = ctx;
  }
  function nextSlot() {
    if (!currentContext)
      throw new Error("Hooks can only be called inside a reactor component");
    const ctx = currentContext;
    const index = ctx.hookIndex;
    ctx.hookIndex++;
    while (ctx.stateSlots.length <= index)
      ctx.stateSlots.push(void 0);
    return { index, context: ctx };
  }
  function requireCurrentSessionContext() {
    if (!currentContext)
      throw new Error("Session APIs can only be used inside a reactor component");
    if (!currentContext.sessionId)
      throw new Error("Current hook context does not have a session id");
    return currentContext;
  }
  function resolveSessionId(pathOrSession, base = requireCurrentSessionContext()) {
    if (!pathOrSession || pathOrSession === ".")
      return base.sessionId;
    if (typeof pathOrSession !== "string")
      return pathOrSession.id;
    const path = pathOrSession.trim();
    if (!path || path === ".")
      return base.sessionId;
    if (path === "..") {
      if (!base.parentSessionId)
        throw new Error('Session path ".." has no parent session');
      return base.parentSessionId;
    }
    if (path.startsWith("../")) {
      let cursor = base;
      let rest = path;
      while (rest.startsWith("../")) {
        if (!cursor?.parentSessionId)
          throw new Error(`Session path "${path}" has no parent session`);
        cursor = getSessionContext(cursor.parentSessionId);
        rest = rest.slice(3);
      }
      if (!rest || rest === ".") {
        if (!cursor?.sessionId)
          throw new Error(`Session path "${path}" could not be resolved`);
        return cursor.sessionId;
      }
      return rest;
    }
    if (path.startsWith("/")) {
      const segments = path.split("/").filter(Boolean);
      if (segments.length === 0)
        return base.sessionId;
      if (segments[0] === "parent") {
        if (!base.parentSessionId)
          throw new Error(`Session path "${path}" has no parent session`);
        return segments[1] ?? base.parentSessionId;
      }
      return segments[segments.length - 1];
    }
    return path;
  }
  function makeSessionNode(sessionId) {
    const ctx = getSessionContext(sessionId);
    return {
      id: sessionId,
      parentId: ctx?.parentSessionId,
      exists: !!ctx,
      run(fn) {
        return runOnSession(sessionId, fn);
      }
    };
  }
  function runOnSession(sessionOrPath, fn) {
    const base = requireCurrentSessionContext();
    const callback = typeof sessionOrPath === "function" ? sessionOrPath : fn;
    if (!callback)
      throw new Error("runOnSession() requires a callback");
    const sessionId = typeof sessionOrPath === "function" ? base.sessionId : resolveSessionId(sessionOrPath, base);
    const target = getSessionContext(sessionId);
    if (!target)
      throw new Error(`Session "${sessionId}" does not exist`);
    const savedContext = currentContext;
    const savedTargetIndex = target.hookIndex;
    restoreCurrentContext(target);
    try {
      return callback();
    } finally {
      target.hookIndex = savedTargetIndex;
      restoreCurrentContext(savedContext);
    }
  }
  function useSession(path) {
    const { context } = nextSlot();
    return makeSessionNode(resolveSessionId(path, context));
  }
  function useSessionTree() {
    const { context } = nextSlot();
    return {
      current() {
        return makeSessionNode(context.sessionId);
      },
      get(path) {
        return makeSessionNode(resolveSessionId(path, context));
      },
      parent(path) {
        const node = makeSessionNode(resolveSessionId(path, context));
        return node.parentId ? makeSessionNode(node.parentId) : null;
      },
      children(path) {
        return listSessionChildren(resolveSessionId(path, context)).map(makeSessionNode);
      },
      exists(path) {
        return hasSessionContext(resolveSessionId(path, context));
      },
      run(path, fn) {
        return runOnSession(resolveSessionId(path, context), fn);
      },
      delete(path) {
        const sessionId = resolveSessionId(path, context);
        if (sessionId === context.sessionId)
          return false;
        if (!hasSessionContext(sessionId))
          return false;
        deleteSubSession(sessionId);
        return true;
      }
    };
  }
  function useEvent() {
    const { context } = nextSlot();
    return context.event ?? null;
  }
  function useRequest() {
    const { context } = nextSlot();
    if (!context.event || context.event.type !== "request:http" && context.event.type !== "request:ws") {
      throw new Error("useRequest() can only be used inside a request:http or request:ws event handler");
    }
    return context.event.data;
  }
  function useResponse() {
    const { context } = nextSlot();
    if (!context.response)
      context.response = { headers: {} };
    if (!context.response.headers)
      context.response.headers = {};
    return context.response;
  }
  function useTransport() {
    const { context } = nextSlot();
    return context.transport;
  }
  function useSimpleRequest() {
    const { context } = nextSlot();
    if (!context.event || context.event.type !== "request:http" && context.event.type !== "request:ws") {
      throw new Error("useSimpleRequest() can only be used inside a request:http or request:ws event handler");
    }
    const data = context.event.data;
    return {
      method: data.method,
      path: data.path,
      query: data.query,
      params: data.params,
      body: data.body
    };
  }
  function useState(initial) {
    const { index, context } = nextSlot();
    if (context.stateSlots[index] === void 0) {
      context.stateSlots[index] = typeof initial === "function" ? initial() : initial;
    }
    const value = context.stateSlots[index];
    const setter = (newValue) => {
      const resolved = typeof newValue === "function" ? newValue(context.stateSlots[index]) : newValue;
      context.stateSlots[index] = resolved;
    };
    return [value, setter];
  }
  function useReducer(reducer, initialArg, init) {
    const [state, setState] = useState(() => init ? init(initialArg) : initialArg);
    const dispatch = useCallback((action) => {
      setState((prev) => reducer(prev, action));
    }, [reducer]);
    return [state, dispatch];
  }
  var contextSymbol = Symbol.for("server-reactor.context");
  var contextIdCounter = 0;
  function createContext(defaultValue) {
    const id = `react-context:${++contextIdCounter}`;
    const context = {
      $$typeof: contextSymbol,
      id,
      defaultValue,
      Provider(props) {
        const children = normalizeContextChildren(props.children);
        return providerWriter({ id, class: "react-context", value: props.value }, children);
      }
    };
    return context;
  }
  function normalizeContextChildren(children) {
    if (Array.isArray(children)) {
      return seq(children.filter((child) => child && typeof child === "object" && "write" in child));
    }
    if (children && typeof children === "object" && "write" in children) {
      return children;
    }
    return seq([]);
  }
  function useContext(contextObject) {
    const { context } = nextSlot();
    const providers = context.providers || [];
    for (let i = providers.length - 1; i >= 0; i--) {
      const provider = providers[i];
      if (provider.id === contextObject.id && provider.class === "react-context") {
        return provider.value;
      }
    }
    return contextObject.defaultValue;
  }
  function useRef(initial) {
    const { index, context } = nextSlot();
    const key = `ref_${index}`;
    if (!context.refs.has(key)) {
      context.refs.set(key, { current: initial });
    }
    return context.refs.get(key);
  }
  function useMutableState(initial) {
    const { index, context } = nextSlot();
    if (context.stateSlots[index] === void 0) {
      context.stateSlots[index] = typeof initial === "function" ? initial() : initial;
    }
    const value = context.stateSlots[index];
    const markDirty = () => {
      context.dirty = true;
    };
    return [value, value, markDirty];
  }
  function useValue(initial) {
    const { index, context } = nextSlot();
    if (context.stateSlots[index] === void 0) {
      context.stateSlots[index] = typeof initial === "function" ? initial() : initial;
    }
    const key = `valbox_${index}`;
    let box = context.memos.get(key)?.value;
    if (!box) {
      const ctx = context;
      box = {
        get value() {
          return ctx.stateSlots[index];
        },
        set value(newVal) {
          ctx.stateSlots[index] = newVal;
          ctx.dirty = true;
        }
      };
      context.memos.set(key, { value: box, deps: [] });
    }
    return box;
  }
  function getInitialValue(initial) {
    return typeof initial === "function" ? initial() : initial;
  }
  function ensureSessionValueMap(context) {
    if (!context.sessionValues)
      context.sessionValues = /* @__PURE__ */ new Map();
    return context.sessionValues;
  }
  function findSessionValueOwner(context, name) {
    let cursor = context;
    const seen = /* @__PURE__ */ new Set();
    while (cursor) {
      const values = ensureSessionValueMap(cursor);
      const entry = values.get(name);
      if (entry)
        return { context: cursor, entry };
      const parentId = cursor.parentSessionId;
      if (!parentId || seen.has(parentId))
        break;
      seen.add(parentId);
      cursor = getSessionContext(parentId);
    }
    return null;
  }
  function useSessionValue(name, initial, options = {}) {
    const { index, context } = nextSlot();
    const scope = options.scope ?? "leaf";
    const boxKey = `sessionval_${index}_${scope}_${name}`;
    const leafValues = ensureSessionValueMap(context);
    let owner = scope === "tree" ? findSessionValueOwner(context, name) : null;
    if (!owner) {
      let entry = leafValues.get(name);
      if (!entry) {
        entry = { value: getInitialValue(initial) };
        leafValues.set(name, entry);
      }
      owner = { context, entry };
    }
    const prev = context.memos.get(boxKey)?.value;
    if (prev && prev.owner.entry === owner.entry)
      return prev.box;
    const currentOwner = owner;
    const box = {
      get value() {
        return currentOwner.entry.value;
      },
      set value(newVal) {
        currentOwner.entry.value = newVal;
        currentOwner.context.dirty = true;
      }
    };
    context.memos.set(boxKey, { value: { owner: currentOwner, box }, deps: [name, scope] });
    return box;
  }
  function ofvalue(initial) {
    let current = initial;
    return {
      get() {
        return current;
      },
      set(value) {
        current = value;
      }
    };
  }
  function ofprop(target, key) {
    return {
      get() {
        return target[key];
      },
      set(value) {
        target[key] = value;
      }
    };
  }
  function isValueAgent(source) {
    return typeof source.get === "function" && typeof source.set === "function";
  }
  function packTriggerValue(context, index, value, write, options = {}) {
    context.stateSlots[index] = value;
    const setter = (next) => {
      const prev = context.stateSlots[index];
      const resolved = typeof next === "function" ? next(prev) : next;
      options.beforeset?.(resolved, prev);
      const stored = write(resolved, prev);
      const nextState = stored === void 0 ? resolved : stored;
      context.stateSlots[index] = nextState;
      context.dirty = true;
      options.afterset?.(nextState, prev);
    };
    return [value, setter];
  }
  function packTriggerAgent(context, index, agent, options = {}) {
    options.beforeget?.();
    const value = agent.get();
    options.afterget?.(value);
    return packTriggerValue(context, index, value, (next) => agent.set(next), options);
  }
  function useTrigger(source, options = {}) {
    const { index, context } = nextSlot();
    if (isValueAgent(source)) {
      return packTriggerAgent(context, index, source, options);
    }
    options.beforeget?.();
    const value = source.value;
    options.afterget?.(value);
    return packTriggerValue(context, index, value, (value2) => {
      source.value = value2;
    }, options);
  }
  function useRefresher() {
    const { context } = nextSlot();
    return () => {
      context.dirty = true;
    };
  }
  function isQueryObjectValue(value) {
    return !!value && typeof value === "object" && typeof value.toString === "function" && typeof value.fromString === "function";
  }
  function queryInitial(raw, initial) {
    if (raw === void 0)
      return initial;
    if (typeof initial === "number") {
      const value = Number(raw);
      return Number.isFinite(value) ? value : initial;
    }
    if (isQueryObjectValue(initial)) {
      return initial.fromString(raw);
    }
    return raw;
  }
  function queryValueToString(value) {
    if (isQueryObjectValue(value))
      return value.toString();
    return String(value);
  }
  function parseClientValuesHeader(header) {
    if (typeof header !== "string" || header.length === 0)
      return {};
    try {
      const parsed = JSON.parse(header);
      if (!parsed || typeof parsed !== "object")
        return {};
      return parsed;
    } catch {
      return {};
    }
  }
  function clientValueStorageKey(name, opts = {}) {
    return opts.storageKey ?? name;
  }
  function clientValueAutoName(context, index) {
    const memoKey = `client_state_auto_name_${index}`;
    const existing = context.memos.get(memoKey)?.value;
    if (typeof existing === "string")
      return existing;
    const generated = `__client_state_${Math.random().toString(36).slice(2, 10)}_${index}`;
    context.memos.set(memoKey, { value: generated, deps: [] });
    return generated;
  }
  function registerClientValueRef(context, slot, ref) {
    if (!context.clientValueRefs)
      context.clientValueRefs = [];
    const existing = context.clientValueRefs.find((entry) => entry.slot === slot);
    if (existing)
      existing.ref = ref;
    else
      context.clientValueRefs.push({ slot, ref });
  }
  function queryObjectInitial(raw, initial) {
    if (raw === void 0)
      return initial;
    if (typeof initial === "number") {
      const value = Number(raw);
      return Number.isFinite(value) ? value : initial;
    }
    if (typeof initial === "boolean")
      return raw === "1" || raw === "true";
    return raw;
  }
  function queryObjectValueToString(value) {
    if (typeof value === "boolean")
      return value ? "true" : "false";
    return String(value);
  }
  function parseCookieHeader(header) {
    const cookies = {};
    if (!header)
      return cookies;
    for (const part of header.split(";")) {
      const index = part.indexOf("=");
      if (index <= 0)
        continue;
      const key = part.slice(0, index).trim();
      if (!key)
        continue;
      const value = part.slice(index + 1).trim();
      try {
        cookies[key] = decodeURIComponent(value);
      } catch {
        cookies[key] = value;
      }
    }
    return cookies;
  }
  function cookieInitial(raw, initial) {
    return queryInitial(raw, initial);
  }
  function cookieValueToString(value) {
    return queryValueToString(value);
  }
  function serializeCookie(name, value, opts = {}) {
    const parts = [`${encodeURIComponent(name)}=${value === null ? "" : encodeURIComponent(value)}`];
    parts.push(`Path=${opts.path ?? "/"}`);
    if (value === null)
      parts.push("Max-Age=0");
    else if (opts.maxAge !== void 0)
      parts.push(`Max-Age=${Math.trunc(opts.maxAge)}`);
    if (opts.expires)
      parts.push(`Expires=${opts.expires.toUTCString()}`);
    if (opts.domain)
      parts.push(`Domain=${opts.domain}`);
    if (opts.httpOnly)
      parts.push("HttpOnly");
    if (opts.secure)
      parts.push("Secure");
    if (opts.sameSite) {
      const sameSite = `${opts.sameSite.charAt(0).toUpperCase()}${opts.sameSite.slice(1).toLowerCase()}`;
      parts.push(`SameSite=${sameSite}`);
    }
    return parts.join("; ");
  }
  function appendSetCookieHeader(response, cookie) {
    if (!response.headers)
      response.headers = {};
    const existing = response.headers["Set-Cookie"] ?? response.headers["set-cookie"];
    if (Array.isArray(existing))
      response.headers["Set-Cookie"] = [...existing, cookie];
    else if (existing)
      response.headers["Set-Cookie"] = [existing, cookie];
    else
      response.headers["Set-Cookie"] = cookie;
    delete response.headers["set-cookie"];
  }
  function useQueryValueInternal(nameOrInitial, maybeInitial, trigger) {
    const { index, context } = nextSlot();
    if (!context.event || context.event.type !== "request:http" && context.event.type !== "request:ws") {
      throw new Error("useQueryValue() can only be used inside a request:http or request:ws event handler");
    }
    const hasExplicitName = maybeInitial !== void 0;
    const name = hasExplicitName ? String(nameOrInitial) : `__rq${index}`;
    const initial = hasExplicitName ? maybeInitial : nameOrInitial;
    const data = context.event.data;
    const key = `query_state_${index}_${name}`;
    const raw = data.query?.[name];
    const queryValue = queryInitial(raw, initial);
    if (!trigger)
      return queryValue;
    context.memos.set(key, { value: raw, deps: [] });
    return packTriggerValue(context, index, queryValue, (resolved) => {
      const nextValue = resolved === null ? initial : resolved;
      const patchValue = resolved === null ? null : queryValueToString(resolved);
      context.memos.set(key, { value: patchValue, deps: [] });
      context.queryPatch = { ...context.queryPatch || {}, [name]: patchValue };
      context.sidecar?.queueQueryPatch({ [name]: patchValue });
      return nextValue;
    });
  }
  function useQueryValue(name, initial, options) {
    return useQueryValueInternal(name, initial, !!options?.trigger);
  }
  function useTriggerQueryValue(nameOrInitial, maybeInitial) {
    return useQueryValueInternal(nameOrInitial, maybeInitial, true);
  }
  function buildQueryObject(query, prefix, initial) {
    const target = {};
    for (const key of Object.keys(initial)) {
      target[key] = queryObjectInitial(query?.[`${prefix}${String(key)}`], initial[key]);
    }
    return target;
  }
  function useQueryObject(prefix, initial, options) {
    const { index, context } = nextSlot();
    if (!context.event || context.event.type !== "request:http" && context.event.type !== "request:ws") {
      throw new Error("useQueryObject() can only be used inside a request:http or request:ws event handler");
    }
    const data = context.event.data;
    const target = buildQueryObject(data.query, prefix, initial);
    if (!options?.trigger)
      return target;
    context.stateSlots[index] = target;
    const proxyKey = `query_object_${index}_${prefix}`;
    let proxy = context.memos.get(proxyKey)?.value;
    if (!proxy) {
      const ctx = context;
      const slot = index;
      const baseInitial = initial;
      const queryPrefix = prefix;
      proxy = new Proxy(target, {
        get(_obj, prop) {
          return Reflect.get(ctx.stateSlots[slot], prop);
        },
        set(_obj, prop, value) {
          if (typeof prop !== "string")
            return false;
          const current = ctx.stateSlots[slot];
          if (!(prop in baseInitial))
            return false;
          const queryName = `${queryPrefix}${prop}`;
          const patchValue = value === null || value === void 0 ? null : queryObjectValueToString(value);
          current[prop] = value === null || value === void 0 ? baseInitial[prop] : queryObjectInitial(queryObjectValueToString(value), baseInitial[prop]);
          ctx.dirty = true;
          ctx.queryPatch = { ...ctx.queryPatch || {}, [queryName]: patchValue };
          ctx.sidecar?.queueQueryPatch({ [queryName]: patchValue });
          return true;
        }
      });
      context.memos.set(proxyKey, { value: proxy, deps: [] });
    }
    return proxy;
  }
  function useTriggerQueryPatch() {
    const { context } = nextSlot();
    if (!context.event || context.event.type !== "request:http" && context.event.type !== "request:ws") {
      throw new Error("useTriggerQueryPatch() can only be used inside a request:http or request:ws event handler");
    }
    return (patch) => {
      const normalized = {};
      for (const [key, value] of Object.entries(patch || {})) {
        if (!key)
          continue;
        normalized[key] = value === null || value === void 0 || value === "" ? null : String(value);
      }
      if (Object.keys(normalized).length === 0)
        return;
      context.dirty = true;
      context.queryPatch = { ...context.queryPatch || {}, ...normalized };
      context.sidecar?.queueQueryPatch(normalized);
    };
  }
  function useClientValueInternal(name, initial, options = {}, trigger) {
    const { index, context } = nextSlot();
    if (!context.event || context.event.type !== "request:http" && context.event.type !== "request:ws") {
      throw new Error("useClientValue() can only be used inside a request:http or request:ws event handler");
    }
    const source = options.source ?? "client";
    const headerName = (options.header ?? "x-reactor-client-values").toLowerCase();
    const data = context.event.data;
    const headers = data.headers || {};
    const rawHeader = Object.entries(headers).find(([key]) => key.toLowerCase() === headerName)?.[1];
    const pushed = parseClientValuesHeader(rawHeader);
    const finalName = name ?? clientValueAutoName(context, index);
    const storageKey = clientValueStorageKey(finalName, options);
    if (options.driver)
      context.sidecar?.registerClientValueSource(source, options.driver);
    const clientOnly = options.client_only === true;
    context.sidecar?.registerClientValue({ source, key: finalName, storageKey, meta: options.meta, clientOnly, initial: queryValueToString(initial) });
    const value = clientOnly ? initial : queryInitial(pushed[source]?.[storageKey], initial);
    if (!trigger)
      return value;
    const [current, set] = packTriggerValue(context, index, value, (resolved) => {
      const nextValue = resolved === null ? initial : resolved;
      const patchValue = resolved === null ? null : queryValueToString(resolved);
      context.sidecar?.queueClientValuePatch(source, storageKey, patchValue);
      context.dirty = true;
      return nextValue;
    });
    const ref = {
      __clientValueRef: true,
      source,
      key: finalName,
      storageKey,
      clientOnly,
      initial,
      get value() {
        return context.stateSlots[index];
      },
      set,
      setValue: set,
      toJSON() {
        return {
          __clientValueRef: true,
          source,
          key: finalName,
          storageKey,
          clientOnly,
          initial: queryValueToString(initial)
        };
      }
    };
    registerClientValueRef(context, index, ref);
    return [current, set, ref];
  }
  function useClientValue(nameOrInitial, initialOrOptions, maybeOptions = {}) {
    const anonymous = !!initialOrOptions && typeof initialOrOptions === "object" && !isQueryObjectValue(initialOrOptions) && initialOrOptions.client_only === true;
    if (anonymous) {
      const [, , ref] = useClientValueInternal(void 0, nameOrInitial, { ...initialOrOptions, trigger: true }, true);
      return ref;
    }
    return useClientValueInternal(String(nameOrInitial), initialOrOptions, maybeOptions, !!maybeOptions.trigger);
  }
  function useClientState(nameOrInitial, initialOrOptions, maybeOptions = {}) {
    const anonymous = !!initialOrOptions && typeof initialOrOptions === "object" && !isQueryObjectValue(initialOrOptions) && initialOrOptions.client_only === true;
    if (anonymous) {
      return useClientValue(nameOrInitial, initialOrOptions);
    }
    const [value, set] = useClientValueInternal(String(nameOrInitial), initialOrOptions, { ...maybeOptions, trigger: true }, true);
    return [value, set];
  }
  function useCookieValueInternal(name, initial, opts, trigger) {
    const { index, context } = nextSlot();
    if (!context.event || context.event.type !== "request:http" && context.event.type !== "request:ws") {
      throw new Error("useCookieValue() can only be used inside a request:http or request:ws event handler");
    }
    const data = context.event.data;
    const headers = data.headers || {};
    const rawHeader = headers.cookie ?? headers.Cookie;
    const cookies = parseCookieHeader(rawHeader);
    const raw = cookies[name];
    const cookieValue = cookieInitial(raw, initial);
    if (!trigger)
      return cookieValue;
    const cookieOpts = opts || {};
    return packTriggerValue(context, index, cookieValue, (resolved) => {
      const nextValue = resolved === null ? initial : resolved;
      const patchValue = resolved === null ? null : cookieValueToString(resolved);
      const setCookie = serializeCookie(name, patchValue, cookieOpts);
      context.cookiePatch = { ...context.cookiePatch || {}, [name]: patchValue };
      if (!context.response)
        context.response = { headers: {} };
      appendSetCookieHeader(context.response, setCookie);
      context.sidecar?.queueCookiePatch(setCookie);
      return nextValue;
    });
  }
  function useCookieValue(name, initial, options) {
    return useCookieValueInternal(name, initial, options, !!options?.trigger);
  }
  function useTriggerCookieValue(name, initial, opts = {}) {
    return useCookieValueInternal(name, initial, { ...opts, trigger: true }, true);
  }
  function useEffect(effect, _deps) {
    const { index, context } = nextSlot();
    if (context.cleanups[index]) {
      context.cleanups[index]();
      context.cleanups[index] = null;
    }
    context.effects[index] = effect;
  }
  var useLayoutEffect = useEffect;
  var useInsertionEffect = useEffect;
  function useImperativeHandle(ref, create, deps = []) {
    const value = useMemo(create, deps);
    useEffect(() => {
      if (!ref)
        return;
      if (typeof ref === "function") {
        ref(value);
        return () => ref(null);
      }
      ref.current = value;
      return () => {
        ref.current = null;
      };
    }, [ref, value]);
  }
  function flushEffects(context) {
    for (let i = 0; i < context.effects.length; i++) {
      const effect = context.effects[i];
      if (effect) {
        const cleanup = effect();
        if (cleanup)
          context.cleanups[i] = cleanup;
        context.effects[i] = null;
      }
    }
  }
  function useChannelLease(topic, options = {}) {
    const { index, context } = nextSlot();
    const registry = options.registry ?? getChannelLeaseRegistry(context.centerId ?? "default");
    const ownerId = options.ownerId ?? `${context.partialUrl ?? context.centerId ?? "reactor"}:${index}`;
    const direction = options.direction ?? "bidirectional";
    const deps = [
      topic,
      ownerId,
      direction,
      options.transport ?? "wss",
      options.applyMode ?? "shared",
      options.connectionId ?? "",
      JSON.stringify(options.meta ?? {})
    ];
    const key = `channel_lease_${index}`;
    const prev = context.memos.get(key);
    if (prev && depsEqual(prev.deps, deps) && prev.value.registry === registry) {
      return prev.value.lease;
    }
    if (prev)
      prev.value.registry.release(prev.value.lease.id);
    const lease = registry.acquire({
      topic,
      ownerId,
      direction,
      transport: options.transport,
      applyMode: options.applyMode,
      connectionId: options.connectionId,
      meta: options.meta
    });
    context.memos.set(key, { value: { lease, registry }, deps });
    context.cleanups[index] = () => {
      registry.release(lease.id);
      context.cleanups[index] = null;
    };
    return lease;
  }
  function useBidirectionalChannelLease(topic, options = {}) {
    return useChannelLease(topic, { ...options, direction: "bidirectional" });
  }
  function useMemo(factory, deps) {
    const { index, context } = nextSlot();
    const key = `memo_${index}`;
    const prev = context.memos.get(key);
    if (prev && depsEqual(prev.deps, deps)) {
      return prev.value;
    }
    const value = factory();
    context.memos.set(key, { value, deps });
    return value;
  }
  function useCallback(callback, deps) {
    return useMemo(() => callback, deps);
  }
  function useId() {
    const { index, context } = nextSlot();
    return `sr-${context.centerId || "default"}-${context.sessionId || "root"}-${index}`;
  }
  function useDeferredValue(value) {
    nextSlot();
    return value;
  }
  function useTransition() {
    nextSlot();
    return [false, (callback) => callback()];
  }
  function useDebugValue(_value, _format) {
    nextSlot();
  }
  function useSyncExternalStore(_subscribe, getSnapshot, getServerSnapshot = getSnapshot) {
    nextSlot();
    return getServerSnapshot();
  }
  function useEventHandler(fn, deps = [], options = {}) {
    const { index, context } = nextSlot();
    const key = `handler_${index}`;
    if (!context.sidecar) {
      return fn;
    }
    const prev = context.memos.get(key);
    if (prev && depsEqual(prev.deps, deps)) {
      context.sidecar.update(prev.value, fn, context.partialUrl, options);
      const wrapper2 = Object.assign(function _sidecarHandler(args) {
        return fn(args);
      }, { __sidecarId: prev.value, __sidecarChannel: options.channel });
      return wrapper2;
    }
    const handlerId = context.sidecar.register(fn, context.partialUrl, options);
    context.memos.set(key, { value: handlerId, deps });
    if (prev) {
    }
    const wrapper = Object.assign(function _sidecarHandler(args) {
      return fn(args);
    }, { __sidecarId: handlerId, __sidecarChannel: options.channel });
    return wrapper;
  }
  function useCrossSessionEventHandler(sessionId, fn, deps = [], options = {}) {
    const { index, context } = nextSlot();
    const key = `cross_session_handler_${index}`;
    const normalizedSessionId = String(sessionId || "default");
    if (!context.sidecar) {
      return Object.assign(function _crossSessionHandler(args) {
        return fn(args);
      }, { id: "", sessionId: normalizedSessionId, link: void 0 });
    }
    const handlerOptions = {
      channel: options.channel,
      scope: options.scope ?? "session",
      sessionId: normalizedSessionId,
      debounceMs: options.debounceMs,
      meta: options.meta
    };
    const handlerDeps = [
      normalizedSessionId,
      options.channel ?? "ws-fallback",
      options.scope ?? "session",
      options.debounceMs ?? 0,
      JSON.stringify(options.meta ?? {}),
      ...deps
    ];
    const prev = context.memos.get(key);
    let handlerId;
    if (prev && depsEqual(prev.deps, handlerDeps)) {
      handlerId = prev.value;
      context.sidecar.update(handlerId, fn, context.partialUrl, handlerOptions);
    } else {
      handlerId = context.sidecar.register(fn, context.partialUrl, handlerOptions);
      context.memos.set(key, { value: handlerId, deps: handlerDeps });
    }
    const link = context.sidecar.getBypassLink(handlerId, { baseUrl: options.baseUrl, channel: options.channel });
    return Object.assign(function _crossSessionHandler(args) {
      return fn(args);
    }, {
      id: handlerId,
      sessionId: normalizedSessionId,
      link,
      __sidecarId: handlerId,
      __sidecarChannel: options.channel
    });
  }
  function useParameterizedEventHandler(fn, deps = [], options = {}) {
    const handler = useEventHandler(fn, deps);
    return Object.assign(handler, {
      __sidecarArgAttr: options.argExpr ? void 0 : options.argAttr ?? "data-sidecar-args",
      __sidecarArgExpr: options.argExpr
    });
  }
  function useConditional(condition, writer, fallback) {
    return condition ? writer : fallback ?? null;
  }
  function memo(component, areEqual) {
    let cachedProps = null;
    let cachedResult = null;
    const memoComponent = (props) => {
      if (cachedProps !== null) {
        const equal = areEqual ? areEqual(cachedProps, props) : shallowEqual(cachedProps, props);
        if (equal) {
          return cachedResult;
        }
      }
      const result = component(props);
      if (result instanceof Promise) {
        return result;
      }
      cachedProps = props;
      cachedResult = result;
      return result;
    };
    return memoComponent;
  }
  function shallowEqual(a, b) {
    const keysA = Object.keys(a);
    const keysB = Object.keys(b);
    if (keysA.length !== keysB.length)
      return false;
    for (const key of keysA) {
      if (a[key] !== b[key])
        return false;
      if (!Object.prototype.hasOwnProperty.call(b, key))
        return false;
    }
    return true;
  }
  var NullCache = class {
    async get(_key) {
      return void 0;
    }
    async set(_key, _value, _ttl) {
    }
    async del(_key) {
    }
    async has(_key) {
      return false;
    }
    async getJson(_key) {
      return void 0;
    }
    async setJson(_key, _value, _ttl) {
    }
  };
  var cacheProvider = new NullCache();
  function depsEqual(a, b) {
    if (a.length !== b.length)
      return false;
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i])
        return false;
    }
    return true;
  }
  function useInjected(options = {}) {
    const { context } = nextSlot();
    const providers = context.providers || [];
    const matches = providers.filter((info) => {
      if (options.filter)
        return options.filter(info);
      if (options.id && info.id !== options.id)
        return false;
      if (options.class && info.class !== options.class)
        return false;
      return true;
    });
    if (matches.length === 0)
      return void 0;
    if (matches.length === 1)
      return matches[0].value;
    return matches.map((m) => m.value);
  }
  function useRendererInfo() {
    const { context } = nextSlot();
    return {
      mode: context.renderMode ?? RenderMode.Cached,
      isDirect: context.isDirect ?? false,
      centerId: context.centerId ?? ""
    };
  }
  function useServerFunction(nameOrFn, maybeFn) {
    const { index, context } = nextSlot();
    const key = `serverfn_${index}`;
    const explicitName = typeof nameOrFn === "string" ? nameOrFn : void 0;
    const fn = typeof nameOrFn === "function" ? nameOrFn : maybeFn;
    if (typeof fn !== "function")
      throw new Error("useServerFunction() requires a function");
    const prev = context.memos.get(key);
    if (prev && prev.name === explicitName) {
      if (context.sidecar) {
        const next = context.sidecar.registerServerFn(explicitName, fn, prev.value.__serverFnId, { sessionId: context.sessionId });
        context.memos.set(key, { value: next, name: explicitName, deps: [explicitName, next.__serverFnId] });
        return next;
      }
      return prev.value;
    }
    let handle;
    if (context.sidecar) {
      handle = context.sidecar.registerServerFn(explicitName, fn, void 0, { sessionId: context.sessionId });
    } else {
      const fallbackId = explicitName || `sf_${Math.random().toString(36).slice(2, 8)}`;
      handle = Object.assign(async () => {
        throw new Error("useServerFunction() requires a sidecar registry to be callable from the client");
      }, { __serverFn: true, __serverFnId: fallbackId, __serverFnName: fallbackId, __serverFnSessionId: context.sessionId });
    }
    context.memos.set(key, { value: handle, name: explicitName, deps: [explicitName, handle.__serverFnId] });
    return handle;
  }
  function useServerEventHandler(fn) {
    return useServerFunction(fn);
  }
  function createIslandComponent(comp) {
    const islandComp = (props) => {
      const { path, shadow, ttl, ...compProps } = props;
      const sourceId = `island:${comp.displayName || comp.name || "Anonymous"}`;
      const content = new DynamicWriter({ id: sourceId, load: () => comp }, compProps);
      return new IslandWriter([content], path, shadow, ttl);
    };
    islandComp.displayName = `Island(${comp.displayName || comp.name || "Anonymous"})`;
    return islandComp;
  }
  var island = Object.assign(createIslandComponent, {
    current: {
      reload: () => useRefresher()
    }
  });

  // ../../server-reactor/dist/jsx-runtime.js
  var _EMPTY_SLOTS = [];
  function ensureResponse(ctx) {
    if (!ctx.response)
      ctx.response = { headers: {} };
    if (!ctx.response.headers)
      ctx.response.headers = {};
    return ctx.response;
  }
  function applyResponseInfo(ctx, info) {
    const res = ensureResponse(ctx);
    if (info.status !== void 0)
      res.status = info.status;
    if (info.contentType !== void 0)
      res.contentType = info.contentType;
    if (info.headers) {
      for (const [key, value] of Object.entries(info.headers)) {
        res.headers[key] = value;
      }
    }
  }
  var seqImpl = {
    kind: "seq",
    write(node, ctx) {
      const s = node;
      if (s._staticHtml !== void 0)
        return s._staticHtml;
      if (s._templateFn) {
        if (!s._dynamicSlots || s._dynamicSlots.length === 0) {
          const html2 = s._templateFn(_EMPTY_SLOTS);
          s._staticHtml = html2;
          return html2;
        }
        const slots = [];
        for (const idx of s._dynamicSlots) {
          slots[idx] = s.children[idx].write(ctx);
        }
        return s._templateFn(slots);
      }
      const children = s.children;
      if (children.length === 0)
        return "";
      if (children.length === 1)
        return children[0].write(ctx);
      let html = children[0].write(ctx);
      for (let i = 1; i < children.length; i++)
        html += children[i].write(ctx);
      return html;
    },
    execute(node, ctx) {
      return { html: seqImpl.write(node, ctx) };
    }
  };
  var textImpl = {
    kind: "textwriter",
    write(node, _ctx) {
      return escapeHtml(node.content);
    },
    execute(node, ctx) {
      return { html: textImpl.write(node, ctx) };
    }
  };
  var streamImpl = {
    kind: "streamwriter",
    write(node, _ctx) {
      const sw = node;
      if (typeof sw.source === "string")
        return sw.source;
      if (Buffer.isBuffer(sw.source))
        return sw.source.toString("utf-8");
      if (!sw._async)
        return sw.writeSync();
      return "";
    },
    execute(node, ctx) {
      return { html: streamImpl.write(node, ctx) };
    }
  };
  var SeqWriter = class {
    children;
    kind = "seq";
    get _kindSym() {
      return SYM_SEQ;
    }
    key;
    impl = seqImpl;
    /** L1: Whether this node changed vs previous dispatch */
    _dirty = true;
    /** L2: Renderer-generated template function */
    _templateFn = null;
    /** Which children indices are dynamic (not merged into template) */
    _dynamicSlots = null;
    /** Whether this subtree is fully cacheable */
    _cacheable = null;
    /** L3: Pre-rendered string for fully static subtrees — zero overhead */
    _staticHtml = void 0;
    constructor(children) {
      this.children = children;
      this.children = children.filter(Boolean);
    }
    write(ctx) {
      return this.impl.write(this, ctx);
    }
    execute(ctx) {
      return this.impl.execute(this, ctx);
    }
  };
  var TextWriter = class {
    content;
    kind = "textwriter";
    get _kindSym() {
      return SYM_TEXTWRITER;
    }
    key;
    impl = textImpl;
    _dirty = true;
    _templateFn = null;
    constructor(content) {
      this.content = content;
    }
    write(ctx) {
      return this.impl.write(this, ctx);
    }
    execute(ctx) {
      return this.impl.execute(this, ctx);
    }
  };
  var staticImpl = {
    kind: "static",
    write(node, _ctx) {
      return node.html;
    },
    execute(node, ctx) {
      return { html: staticImpl.write(node, ctx) };
    }
  };
  var StaticWriter = class {
    kind = "static";
    get _kindSym() {
      return SYM_STATIC;
    }
    key;
    impl = staticImpl;
    _dirty = false;
    _templateFn = null;
    /** The pre-rendered HTML string — set once, never recomputed */
    html;
    constructor(html) {
      this.html = html;
    }
    write(_ctx) {
      return this.html;
    }
    execute(_ctx) {
      return { html: this.html };
    }
  };
  function writeCustomSlot(value, ctx) {
    if (value === null || value === void 0 || value === false)
      return "";
    if (Array.isArray(value))
      return value.map((item) => writeCustomSlot(item, ctx)).join("");
    if (typeof value === "string" || typeof value === "number")
      return escapeHtml(String(value));
    if (typeof value === "object" && typeof value.write === "function")
      return value.write(ctx);
    return "";
  }
  async function writeCustomSlotAsync(value, ctx) {
    if (value === null || value === void 0 || value === false)
      return "";
    if (Array.isArray(value)) {
      const parts = [];
      for (const item of value)
        parts.push(await writeCustomSlotAsync(item, ctx));
      return parts.join("");
    }
    if (typeof value === "string" || typeof value === "number")
      return escapeHtml(String(value));
    if (typeof value === "object" && typeof value.write === "function") {
      const result = await resolveWriterAsync(value, ctx);
      return result.json !== void 0 ? JSON.stringify(result.json) : result.html;
    }
    return "";
  }
  function writeCustomSlotMaybe(value, ctx) {
    return customSlotNeedsAsync(value) ? writeCustomSlotAsync(value, ctx) : writeCustomSlot(value, ctx);
  }
  function customSlotNeedsAsync(value) {
    if (value === null || value === void 0 || value === false)
      return false;
    if (Array.isArray(value))
      return value.some(customSlotNeedsAsync);
    return !!(value && typeof value === "object" && typeof value.write === "function" && _hasStream(value));
  }
  function rawScriptText(children) {
    return children.map((child) => {
      if (child._kindSym === SYM_TEXTWRITER)
        return child.content;
      if (child._kindSym === SYM_STATIC)
        return child.html;
      return "";
    }).join("");
  }
  function scopedScriptSource(scope, source) {
    const scopeKey = JSON.stringify(scope);
    return `window[${scopeKey}]=(function(){var exports={};var module={exports:exports};var result=(function(exports,module){${source}
}).call(exports,exports,module);return result===undefined?module.exports:result;})();`;
  }
  function normalizeCustomWriteResult(value, ctx) {
    return typeof value === "string" ? value : writeCustomSlot(value, ctx);
  }
  async function normalizeCustomWriteResultAsync(value, ctx) {
    return typeof value === "string" ? value : writeCustomSlotAsync(value, ctx);
  }
  var customImpl = {
    kind: "custom",
    write(node, ctx) {
      const custom = node;
      const value = custom.writeFn(custom.children, ctx, writeCustomSlot);
      if (value instanceof Promise)
        return "";
      return normalizeCustomWriteResult(value, ctx);
    },
    execute(node, ctx) {
      return { html: customImpl.write(node, ctx) };
    }
  };
  var CustomWriter = class {
    writeFn;
    children;
    _async;
    kind = "custom";
    get _kindSym() {
      return SYM_CUSTOM;
    }
    key;
    impl = customImpl;
    _dirty = true;
    _templateFn = null;
    /** Captured sidecar registry from creation-time HookContext (for deferred child writers) */
    _sidecar;
    /** Captured partialUrl from creation-time HookContext */
    _partialUrl;
    /** Captured center id from creation-time HookContext */
    _centerId;
    /** Captured render mode from creation-time HookContext */
    _renderMode;
    /** Captured direct-mode flag from creation-time HookContext */
    _isDirect;
    /** Captured HookContext from creation time, so deferred custom writers keep request/hooks alive */
    _context;
    /** Event snapshot from creation time; the owning context clears event after dispatch */
    _event;
    /** Transport snapshot from creation time */
    _transport;
    constructor(writeFn, children = [], _async = true) {
      this.writeFn = writeFn;
      this.children = children;
      this._async = _async;
      const ctx = getCurrentContext();
      if (ctx) {
        this._context = ctx;
        this._event = ctx.event;
        this._transport = ctx.transport;
        this._sidecar = ctx.sidecar;
        this._partialUrl = ctx.partialUrl;
        this._centerId = ctx.centerId;
        this._renderMode = ctx.renderMode;
        this._isDirect = ctx.isDirect;
      }
    }
    write(ctx) {
      return this.impl.write(this, ctx);
    }
    execute(ctx) {
      return this.impl.execute(this, ctx);
    }
    async executeAsync(ctx) {
      const value = await this.writeFn(this.children, ctx, writeCustomSlotMaybe);
      return { html: await normalizeCustomWriteResultAsync(value, ctx) };
    }
  };
  var edgeImpl = {
    kind: "edge",
    write(node, ctx) {
      const edge = node;
      if (edge._prevChild) {
        reconcileWriter(edge.child, edge._prevChild);
      }
      if (!edge._cacheBuilt || edge.child._dirty !== false) {
        buildMergedCache(edge.child, ctx);
        edge._cacheBuilt = true;
      }
      if (edge.child._dirty) {
        rebuildDirtyCache(edge.child, ctx);
      }
      const html = edge.child.write(ctx);
      edge._prevChild = edge.child;
      edge._dirty = false;
      return html;
    },
    execute(node, ctx) {
      return { html: edgeImpl.write(node, ctx) };
    }
  };
  var EdgeWriter = class {
    child;
    kind = "edge";
    get _kindSym() {
      return SYM_EDGE;
    }
    key;
    impl = edgeImpl;
    _dirty = true;
    _templateFn = null;
    /** Whether the child's merged cache has been built */
    _cacheBuilt = false;
    /** Previous child tree for independent reconciliation */
    _prevChild = null;
    constructor(child, edgeKey) {
      this.child = child;
      this.key = edgeKey;
    }
    write(ctx) {
      return this.impl.write(this, ctx);
    }
    execute(ctx) {
      return this.impl.execute(this, ctx);
    }
  };
  var _staticFnCache = /* @__PURE__ */ new WeakMap();
  var _staticKeyCache = /* @__PURE__ */ new Map();
  function $static(keyOrThunk, thunk) {
    if (typeof keyOrThunk === "string") {
      const key = keyOrThunk;
      const fn2 = thunk;
      let cached2 = _staticKeyCache.get(key);
      if (cached2)
        return cached2;
      cached2 = _renderStatic(fn2);
      _staticKeyCache.set(key, cached2);
      return cached2;
    }
    const fn = keyOrThunk;
    let cached = _staticFnCache.get(fn);
    if (cached)
      return cached;
    cached = _renderStatic(fn);
    _staticFnCache.set(fn, cached);
    return cached;
  }
  function _renderStatic(fn) {
    const node = fn();
    if (node === null || node === false || node === void 0)
      return new StaticWriter("");
    const ctx = {};
    return new StaticWriter(node.write(ctx));
  }
  var StreamWriter = class {
    kind = "streamwriter";
    get _kindSym() {
      return SYM_STREAMWRITER;
    }
    key;
    impl = streamImpl;
    /** Whether this stream is cacheable.
     *  Priority: node's `cachable` prop > source object's `cachable` flag > false
     */
    _cacheable = false;
    _dirty = true;
    _templateFn = null;
    /** Whether this stream requires async resolution.
     *  Set by: <stream async> prop > source.async flag > auto-detect from source type
     */
    _async = false;
    /** Source: string, Buffer, or StreamSource */
    source;
    constructor(source, cachable, async_) {
      this.source = source ?? "";
      if (cachable !== void 0) {
        this._cacheable = !!cachable;
      } else if (typeof source === "object" && source !== null && !Buffer.isBuffer(source) && source.cachable === true) {
        this._cacheable = true;
      }
      if (async_ !== void 0) {
        this._async = !!async_;
      } else if (typeof source === "object" && source !== null && !Buffer.isBuffer(source)) {
        if (source.async === true) {
          this._async = true;
        } else if (source.async === false) {
          this._async = false;
        } else if (typeof source[Symbol.asyncIterator] === "function") {
          this._async = true;
        }
      }
    }
    write(ctx) {
      return this.impl.write(this, ctx);
    }
    execute(ctx) {
      return this.impl.execute(this, ctx);
    }
    /** Write sync stream content — only works for ISyncStreamSource */
    writeSync() {
      if (typeof this.source === "string")
        return this.source;
      if (Buffer.isBuffer(this.source))
        return this.source.toString("utf-8");
      if (!this._async && typeof this.source === "object" && this.source !== null) {
        const chunks = [];
        const syncSrc = this.source;
        for (const chunk of syncSrc) {
          chunks.push(typeof chunk === "string" ? chunk : chunk.toString("utf-8"));
        }
        return chunks.join("");
      }
      return "";
    }
    async writeAll(ctx) {
      if (typeof this.source === "string")
        return this.source;
      if (Buffer.isBuffer(this.source))
        return this.source.toString("utf-8");
      if (!this._async)
        return this.writeSync();
      const chunks = [];
      for await (const chunk of this.source) {
        chunks.push(typeof chunk === "string" ? chunk : chunk.toString("utf-8"));
      }
      return chunks.join("");
    }
    async executeAsync(ctx) {
      const html = await this.writeAll(ctx);
      return { html };
    }
  };
  var htmlEleImpl = {
    kind: "htmlele",
    write(node, ctx) {
      const el = node;
      if (el._staticHtml !== void 0)
        return el._staticHtml;
      if (el._templateFn) {
        if (!el._dynamicSlots || el._dynamicSlots.length === 0) {
          const html = el._templateFn(_EMPTY_SLOTS);
          el._staticHtml = html;
          return html;
        }
        const slots = [];
        for (const idx of el._dynamicSlots) {
          slots[idx] = el.children[idx].write(ctx);
        }
        return el._templateFn(slots);
      }
      const parts = [];
      htmlEleImpl.writeHtmlTo(node, ctx, parts);
      return parts.join("");
    },
    execute(node, ctx) {
      return { html: htmlEleImpl.write(node, ctx) };
    },
    writeHtmlTo(node, ctx, parts) {
      const el = node;
      const stack = [[el, 0, 0]];
      while (stack.length > 0) {
        const top = stack[stack.length - 1];
        const [cur, phase, _ci] = top;
        if (phase === 0) {
          refreshElementEventAttrs(cur, ctx);
          if (cur._templateFn) {
            if (!cur._dynamicSlots || cur._dynamicSlots.length === 0) {
              parts.push(cur._templateFn(_EMPTY_SLOTS));
            } else {
              const slots = [];
              for (const idx of cur._dynamicSlots) {
                slots[idx] = cur.children[idx].write(ctx);
              }
              parts.push(cur._templateFn(slots));
            }
            stack.pop();
            continue;
          }
          const attrStr = cur._attrsFingerprint ?? renderAttrs(cur.attrs);
          const dhtml = cur.attrs?.dangerouslySetInnerHTML;
          if (dhtml && dhtml.__html) {
            parts.push(`<${cur.tag}${attrStr}>`, dhtml.__html, `</${cur.tag}>`);
            stack.pop();
            continue;
          }
          if (isSelfClosing(cur.tag)) {
            parts.push(`<${cur.tag}${attrStr} />`);
            stack.pop();
            continue;
          }
          parts.push(`<${cur.tag}${attrStr}>`);
          if (cur.children.length === 0) {
            stack[stack.length - 1] = [cur, 2, 0];
          } else {
            stack[stack.length - 1] = [cur, 1, 0];
          }
        } else if (phase === 1) {
          const ci = _ci;
          if (ci >= cur.children.length) {
            stack[stack.length - 1] = [cur, 2, ci];
            continue;
          }
          const child = cur.children[ci];
          stack[stack.length - 1] = [cur, 1, ci + 1];
          const cks = child._kindSym;
          if (cks === SYM_HTMLELE) {
            stack.push([child, 0, 0]);
          } else if (cks === SYM_TEXTWRITER) {
            parts.push(escapeHtml(child.content));
          } else if (cks === SYM_STATIC) {
            parts.push(child.html);
          } else if (cks === SYM_EDGE) {
            parts.push(child.write(ctx));
          } else if (cks === SYM_STREAMWRITER) {
            const sw = child;
            if (typeof sw.source === "string")
              parts.push(sw.source);
            else if (Buffer.isBuffer(sw.source))
              parts.push(sw.source.toString("utf-8"));
            else if (!sw._async)
              parts.push(sw.writeSync());
            else
              parts.push("");
          } else if (cks === SYM_DYNAMIC) {
            const dw = child;
            const result = dynamicImpl.execute(dw, ctx);
            parts.push(result.html);
          } else {
            parts.push(child.write(ctx));
          }
        } else {
          parts.push(`</${cur.tag}>`);
          stack.pop();
        }
      }
    }
  };
  var HtmlEleWriter = class {
    tag;
    attrs;
    children;
    kind = "htmlele";
    get _kindSym() {
      return SYM_HTMLELE;
    }
    key;
    impl = htmlEleImpl;
    _dirty = true;
    _templateFn = null;
    /** Which children indices are dynamic (not merged into template) */
    _dynamicSlots = null;
    _cacheable = null;
    _attrsFingerprint = null;
    /** L3: Pre-rendered string for fully static subtrees — zero overhead */
    _staticHtml = void 0;
    /** Original attrs before on* handlers are lowered to __rc calls. */
    _sourceAttrs = null;
    /** partialUrl used for the current lowered event attrs. */
    _eventPartialUrl = void 0;
    constructor(tag, attrs, children) {
      this.tag = tag;
      this.attrs = attrs;
      this.children = children;
      this.children = children.filter(Boolean);
      if (attrs && Object.keys(attrs).length > 0) {
        this._attrsFingerprint = null;
      } else {
        this._attrsFingerprint = "";
      }
    }
    write(ctx) {
      return this.impl.write(this, ctx);
    }
    execute(ctx) {
      return this.impl.execute(this, ctx);
    }
    /** Backward compat: flatten nested elements into parts array. */
    writeHtmlTo(ctx, parts) {
      htmlEleImpl.writeHtmlTo(this, ctx, parts);
    }
  };
  var sessionImpl = {
    kind: "session",
    write(node, ctx) {
      const sess = node;
      const parentCtx = getCurrentContext();
      const subCtx = getSubSessionContext(sess.effectiveSessionId, parentCtx?.event ?? null, parentCtx?.sessionId);
      subCtx.providers = [...parentCtx?.providers || []];
      subCtx.sidecar = parentCtx?.sidecar ?? ctx.sidecar;
      subCtx.centerId = parentCtx?.centerId ?? ctx.centerId;
      subCtx.sessionId = sess.effectiveSessionId;
      subCtx.renderMode = parentCtx?.renderMode ?? ctx.renderMode;
      subCtx.isDirect = parentCtx?.isDirect ?? ctx.isDirect;
      subCtx.transport = parentCtx?.transport;
      subCtx.partialUrl = parentCtx?.partialUrl ?? ctx.partialUrl;
      subCtx.response = parentCtx?.response ?? ensureResponse(ctx);
      const savedContext = getCurrentContext();
      setCurrentContext(subCtx);
      try {
        const html = sess.child.write(ctx);
        flushEffects(subCtx);
        return html;
      } finally {
        setCurrentContext(savedContext);
      }
    },
    execute(node, ctx) {
      const sess = node;
      const parentCtx = getCurrentContext();
      const subCtx = getSubSessionContext(sess.effectiveSessionId, parentCtx?.event ?? null, parentCtx?.sessionId);
      subCtx.providers = [...parentCtx?.providers || []];
      subCtx.sidecar = parentCtx?.sidecar ?? ctx.sidecar;
      subCtx.centerId = parentCtx?.centerId ?? ctx.centerId;
      subCtx.sessionId = sess.effectiveSessionId;
      subCtx.renderMode = parentCtx?.renderMode ?? ctx.renderMode;
      subCtx.isDirect = parentCtx?.isDirect ?? ctx.isDirect;
      subCtx.transport = parentCtx?.transport;
      subCtx.partialUrl = parentCtx?.partialUrl ?? ctx.partialUrl;
      subCtx.response = parentCtx?.response ?? ensureResponse(ctx);
      const savedContext = getCurrentContext();
      setCurrentContext(subCtx);
      try {
        const result = sess.child.execute(ctx);
        flushEffects(subCtx);
        return result;
      } finally {
        setCurrentContext(savedContext);
      }
    }
  };
  var SessionWriter = class {
    sessionId;
    child;
    ref;
    kind = "session";
    get _kindSym() {
      return SYM_SESSION;
    }
    key;
    impl = sessionImpl;
    _dirty = true;
    _templateFn = null;
    constructor(sessionId, child, ref) {
      this.sessionId = sessionId;
      this.child = child;
      this.ref = ref;
    }
    /** Effective session ID used for context lookup: ref overrides id. */
    get effectiveSessionId() {
      return this.ref || this.sessionId;
    }
    write(ctx) {
      return this.impl.write(this, ctx);
    }
    execute(ctx) {
      return this.impl.execute(this, ctx);
    }
  };
  function refreshElementEventAttrs(ele, ctx) {
    if (!ele._sourceAttrs || !ctx.sidecar)
      return;
    if (ele._eventPartialUrl === ctx.partialUrl)
      return;
    const result = extractEventHandlers(ele._sourceAttrs, ctx.sidecar, ctx.partialUrl, getCurrentContext() || void 0);
    if (result.handlerIds.length > 0) {
      ele.attrs = result.attrs;
      ele._attrsFingerprint = null;
      ele._eventPartialUrl = ctx.partialUrl;
    }
  }
  var providerImpl = {
    kind: "provider",
    write(node, ctx) {
      const prov = node;
      const parentCtx = getCurrentContext();
      const childCtx = parentCtx || {
        event: null,
        hookIndex: 0,
        stateSlots: [],
        effects: [],
        cleanups: [],
        memos: /* @__PURE__ */ new Map(),
        refs: /* @__PURE__ */ new Map(),
        providers: [],
        dirty: false
      };
      childCtx.providers = [...childCtx.providers || [], prov.info];
      const savedContext = getCurrentContext();
      setCurrentContext(childCtx);
      try {
        return prov.child.write(ctx);
      } finally {
        childCtx.providers = childCtx.providers.slice(0, -1);
        if (parentCtx)
          setCurrentContext(savedContext);
      }
    },
    execute(node, ctx) {
      const prov = node;
      const parentCtx = getCurrentContext();
      const childCtx = parentCtx || {
        event: null,
        hookIndex: 0,
        stateSlots: [],
        effects: [],
        cleanups: [],
        memos: /* @__PURE__ */ new Map(),
        refs: /* @__PURE__ */ new Map(),
        providers: [],
        dirty: false
      };
      childCtx.providers = [...childCtx.providers || [], prov.info];
      const savedContext = getCurrentContext();
      setCurrentContext(childCtx);
      try {
        return prov.child.execute(ctx);
      } finally {
        childCtx.providers = childCtx.providers.slice(0, -1);
        if (parentCtx)
          setCurrentContext(savedContext);
      }
    }
  };
  var ProviderWriter = class {
    info;
    child;
    kind = "provider";
    get _kindSym() {
      return SYM_PROVIDER;
    }
    key;
    impl = providerImpl;
    _dirty = true;
    _templateFn = null;
    constructor(info, child) {
      this.info = info;
      this.child = child;
    }
    write(ctx) {
      return this.impl.write(this, ctx);
    }
    execute(ctx) {
      return this.impl.execute(this, ctx);
    }
  };
  var autowireImpl = {
    kind: "autowire",
    write(node, ctx) {
      const aw = node;
      const hookCtx = getCurrentContext();
      const providers = hookCtx?.providers || [];
      const matches = providers.filter((info) => {
        if (typeof aw.filter === "function")
          return aw.filter(info);
        const f = aw.filter;
        if (f.id && info.id !== f.id)
          return false;
        if (f.class && info.class !== f.class)
          return false;
        return true;
      });
      const injectedProps = {};
      if (matches.length === 1) {
        injectedProps.value = matches[0].value;
        injectedProps.provider = matches[0];
      } else if (matches.length > 1) {
        injectedProps.values = matches.map((m) => m.value);
        injectedProps.providers = matches;
      }
      const result = aw.child(injectedProps);
      if (result === null || result === void 0 || result === false)
        return "";
      return result.write(ctx);
    },
    execute(node, ctx) {
      const aw = node;
      const hookCtx = getCurrentContext();
      const providers = hookCtx?.providers || [];
      const matches = providers.filter((info) => {
        if (typeof aw.filter === "function")
          return aw.filter(info);
        const f = aw.filter;
        if (f.id && info.id !== f.id)
          return false;
        if (f.class && info.class !== f.class)
          return false;
        return true;
      });
      const injectedProps = {};
      if (matches.length === 1) {
        injectedProps.value = matches[0].value;
        injectedProps.provider = matches[0];
      } else if (matches.length > 1) {
        injectedProps.values = matches.map((m) => m.value);
        injectedProps.providers = matches;
      }
      const result = aw.child(injectedProps);
      if (result === null || result === void 0 || result === false)
        return { html: "" };
      return result.execute(ctx);
    }
  };
  var AutowireWriter = class {
    filter;
    child;
    kind = "autowire";
    get _kindSym() {
      return SYM_AUTOWIRE;
    }
    key;
    impl = autowireImpl;
    _dirty = true;
    constructor(filter, child) {
      this.filter = filter;
      this.child = child;
    }
    write(ctx) {
      return this.impl.write(this, ctx);
    }
    execute(ctx) {
      return this.impl.execute(this, ctx);
    }
  };
  function isExecutableWriterNode(node) {
    return node !== null && node !== void 0 && node !== false && typeof node === "object" && typeof node.execute === "function";
  }
  function shouldUseDynamicTreeCache(dw, ctx) {
    return dw._treeCache && dw._context?.isDirect !== true && ctx.isDirect !== true && ctx.renderMode !== RenderMode.Direct;
  }
  function prepareDynamicChildCache(dw, writer, ctx) {
    const prev = dw._prevChild;
    const writerKind = writer._kindSym;
    const prevKind = prev ? prev._kindSym : void 0;
    if (prev && writerKind === prevKind) {
      reconcileWriter(writer, prev);
      if (writer._dirty)
        rebuildDirtyCache(writer, ctx);
    } else {
      buildMergedCache(writer, ctx);
    }
    dw._prevChild = writer;
    dw._cacheBuilt = true;
  }
  function executeDynamicChildSync(dw, child, ctx) {
    if (!shouldUseDynamicTreeCache(dw, ctx) || !isExecutableWriterNode(child)) {
      return executeWriter(child, ctx);
    }
    prepareDynamicChildCache(dw, child, ctx);
    return child.execute(ctx);
  }
  async function executeDynamicChildAsync(dw, child, ctx) {
    if (!shouldUseDynamicTreeCache(dw, ctx) || !isExecutableWriterNode(child)) {
      return resolveWriterAsync(child, ctx);
    }
    prepareDynamicChildCache(dw, child, ctx);
    return _hasStream(child) ? resolveWriterAsync(child, ctx) : child.execute(ctx);
  }
  var dynamicImpl = {
    kind: "dynamic",
    write(node, ctx) {
      const result = dynamicImpl.execute(node, ctx);
      if (result.json !== void 0)
        return JSON.stringify(result.json);
      return result.html;
    },
    execute(node, ctx) {
      const dw = node;
      let comp = dw._loadedComp;
      if (!comp) {
        const loaded = dw.source.load();
        if (loaded instanceof Promise) {
          return { html: "" };
        }
        comp = loaded;
        dw._loadedComp = comp;
      }
      const savedContext = getCurrentContext();
      let activatedContext = null;
      let prevEvent;
      let prevTransport;
      let prevResponse;
      let prevComponentSource;
      if (!savedContext || !savedContext.event && (dw._event || ctx.request)) {
        const tempContext = savedContext ?? dw._context ?? {
          event: null,
          hookIndex: 0,
          stateSlots: [],
          effects: [],
          cleanups: [],
          memos: /* @__PURE__ */ new Map(),
          refs: /* @__PURE__ */ new Map(),
          providers: [],
          dirty: false,
          // Use captured sidecar from creation-time HookContext, or fall back to WriterContext
          sidecar: dw._sidecar ?? ctx.sidecar,
          partialUrl: dw._partialUrl ?? ctx.partialUrl,
          centerId: dw._centerId ?? ctx.centerId,
          renderMode: dw._renderMode ?? ctx.renderMode,
          isDirect: dw._isDirect ?? ctx.isDirect
        };
        prevEvent = tempContext.event;
        prevTransport = tempContext.transport;
        prevResponse = tempContext.response;
        tempContext.event = dw._event ?? (ctx.request ? { type: "request:http", timestamp: Date.now(), source: "dynamic", data: ctx.request } : null);
        tempContext.transport = dw._transport ?? (tempContext.event?.type === "request:http" ? "http" : tempContext.event?.type === "request:ws" ? "ws" : void 0);
        tempContext.sidecar = tempContext.sidecar ?? dw._sidecar ?? ctx.sidecar;
        tempContext.partialUrl = tempContext.partialUrl ?? dw._partialUrl ?? ctx.partialUrl;
        tempContext.centerId = tempContext.centerId ?? dw._centerId ?? ctx.centerId;
        tempContext.renderMode = tempContext.renderMode ?? dw._renderMode ?? ctx.renderMode;
        tempContext.isDirect = tempContext.isDirect ?? dw._isDirect ?? ctx.isDirect;
        tempContext.response = ensureResponse(ctx);
        activatedContext = tempContext;
        if (!savedContext)
          setCurrentContext(tempContext);
      }
      try {
        const activeContext = getCurrentContext();
        if (activeContext) {
          prevComponentSource = activeContext.componentSource;
          activeContext.componentSource = comp.toString();
        }
        const maybePromise = comp(dw.props);
        if (!(maybePromise instanceof Promise)) {
          return executeDynamicChildSync(dw, maybePromise, ctx);
        }
        return { html: "" };
      } finally {
        if (activatedContext) {
          flushEffects(activatedContext);
        }
        if (activatedContext) {
          activatedContext.event = prevEvent ?? null;
          activatedContext.transport = prevTransport;
          activatedContext.response = prevResponse;
        }
        const activeContext = getCurrentContext();
        if (activeContext)
          activeContext.componentSource = prevComponentSource;
        if (!savedContext)
          setCurrentContext(savedContext);
      }
    }
  };
  var DynamicWriter = class {
    source;
    props;
    kind = "dynamic";
    get _kindSym() {
      return SYM_DYNAMIC;
    }
    key;
    impl = dynamicImpl;
    _dirty = true;
    _templateFn = null;
    /** Cached loaded component — avoids repeated require() */
    _loadedComp = null;
    /** If true, the component's returned writer tree gets its own reconcile/cache pass. */
    _treeCache = true;
    /** Whether the internal child cache has been built at least once. */
    _cacheBuilt = false;
    /** Previous rendered child tree for the internal tree-cache boundary. */
    _prevChild = null;
    /** Captured sidecar registry from creation-time HookContext (for child components) */
    _sidecar;
    /** Captured partialUrl from creation-time HookContext */
    _partialUrl;
    /** Captured center id from creation-time HookContext */
    _centerId;
    /** Captured render mode from creation-time HookContext */
    _renderMode;
    /** Captured direct-mode flag from creation-time HookContext */
    _isDirect;
    /** Captured HookContext from creation time, so deferred components render in the owning reactor instance */
    _context;
    /** Event snapshot from creation time; the owning context clears event after dispatch */
    _event;
    /** Transport snapshot from creation time */
    _transport;
    constructor(source, props, options = {}) {
      this.source = source;
      this.props = props;
      const ctx = getCurrentContext();
      this._treeCache = ctx?.isDirect === true ? false : options.treeCache ?? true;
      if (ctx) {
        this._context = ctx;
        this._event = ctx.event;
        this._transport = ctx.transport;
        this._sidecar = ctx.sidecar;
        this._partialUrl = ctx.partialUrl;
        this._centerId = ctx.centerId;
        this._renderMode = ctx.renderMode;
        this._isDirect = ctx.isDirect;
      }
    }
    write(ctx) {
      return this.impl.write(this, ctx);
    }
    execute(ctx) {
      return this.impl.execute(this, ctx);
    }
    /** Async execute — loads component lazily and resolves the writer tree */
    async executeAsync(ctx) {
      let comp = this._loadedComp;
      if (!comp) {
        const loaded = this.source.load();
        comp = loaded instanceof Promise ? await loaded : loaded;
        this._loadedComp = comp;
      }
      const savedContext = getCurrentContext();
      let activatedContext = null;
      let prevEvent;
      let prevTransport;
      let prevResponse;
      let prevComponentSource;
      if (!savedContext || !savedContext.event && (this._event || ctx.request)) {
        const tempContext = savedContext ?? this._context ?? {
          event: null,
          hookIndex: 0,
          stateSlots: [],
          effects: [],
          cleanups: [],
          memos: /* @__PURE__ */ new Map(),
          refs: /* @__PURE__ */ new Map(),
          providers: [],
          dirty: false,
          // Use captured sidecar from creation-time HookContext, or fall back to WriterContext
          sidecar: this._sidecar ?? ctx.sidecar,
          partialUrl: this._partialUrl ?? ctx.partialUrl,
          centerId: this._centerId ?? ctx.centerId,
          renderMode: this._renderMode ?? ctx.renderMode,
          isDirect: this._isDirect ?? ctx.isDirect
        };
        prevEvent = tempContext.event;
        prevTransport = tempContext.transport;
        prevResponse = tempContext.response;
        tempContext.event = this._event ?? (ctx.request ? { type: "request:http", timestamp: Date.now(), source: "dynamic", data: ctx.request } : null);
        tempContext.transport = this._transport ?? (tempContext.event?.type === "request:http" ? "http" : tempContext.event?.type === "request:ws" ? "ws" : void 0);
        tempContext.sidecar = tempContext.sidecar ?? this._sidecar ?? ctx.sidecar;
        tempContext.partialUrl = tempContext.partialUrl ?? this._partialUrl ?? ctx.partialUrl;
        tempContext.centerId = tempContext.centerId ?? this._centerId ?? ctx.centerId;
        tempContext.renderMode = tempContext.renderMode ?? this._renderMode ?? ctx.renderMode;
        tempContext.isDirect = tempContext.isDirect ?? this._isDirect ?? ctx.isDirect;
        tempContext.response = ensureResponse(ctx);
        activatedContext = tempContext;
        if (!savedContext)
          setCurrentContext(tempContext);
      }
      try {
        const activeContext = getCurrentContext();
        if (activeContext) {
          prevComponentSource = activeContext.componentSource;
          activeContext.componentSource = comp.toString();
        }
        const maybePromise = comp(this.props);
        const writer = maybePromise instanceof Promise ? await maybePromise : maybePromise;
        return await executeDynamicChildAsync(this, writer, ctx);
      } finally {
        if (activatedContext) {
          flushEffects(activatedContext);
        }
        if (activatedContext) {
          activatedContext.event = prevEvent ?? null;
          activatedContext.transport = prevTransport;
          activatedContext.response = prevResponse;
        }
        const activeContext = getCurrentContext();
        if (activeContext)
          activeContext.componentSource = prevComponentSource;
        if (!savedContext)
          setCurrentContext(savedContext);
      }
    }
  };
  function activateDynamicWriterContext(dw, ctx) {
    const savedContext = getCurrentContext();
    if (savedContext)
      return null;
    const tempContext = dw._context ?? {
      event: null,
      hookIndex: 0,
      stateSlots: [],
      effects: [],
      cleanups: [],
      memos: /* @__PURE__ */ new Map(),
      refs: /* @__PURE__ */ new Map(),
      providers: [],
      dirty: false,
      sidecar: dw._sidecar ?? ctx.sidecar,
      partialUrl: dw._partialUrl ?? ctx.partialUrl,
      centerId: dw._centerId ?? ctx.centerId,
      renderMode: dw._renderMode ?? ctx.renderMode,
      isDirect: dw._isDirect ?? ctx.isDirect
    };
    const prevEvent = tempContext.event;
    const prevTransport = tempContext.transport;
    const prevResponse = tempContext.response;
    tempContext.event = dw._event ?? (ctx.request ? { type: "request:http", timestamp: Date.now(), source: "dynamic", data: ctx.request } : null);
    tempContext.transport = dw._transport ?? (tempContext.event?.type === "request:http" ? "http" : tempContext.event?.type === "request:ws" ? "ws" : void 0);
    tempContext.sidecar = tempContext.sidecar ?? dw._sidecar ?? ctx.sidecar;
    tempContext.partialUrl = tempContext.partialUrl ?? dw._partialUrl ?? ctx.partialUrl;
    tempContext.centerId = tempContext.centerId ?? dw._centerId ?? ctx.centerId;
    tempContext.renderMode = tempContext.renderMode ?? dw._renderMode ?? ctx.renderMode;
    tempContext.isDirect = tempContext.isDirect ?? dw._isDirect ?? ctx.isDirect;
    tempContext.response = ensureResponse(ctx);
    setCurrentContext(tempContext);
    return () => {
      tempContext.event = prevEvent ?? null;
      tempContext.transport = prevTransport;
      tempContext.response = prevResponse;
      setCurrentContext(savedContext);
    };
  }
  function resolveDynamicWriterSync(dw, ctx) {
    let loaded = dw._loadedComp;
    if (!loaded) {
      const maybeLoaded = dw.source.load();
      if (maybeLoaded instanceof Promise)
        return null;
      loaded = maybeLoaded;
      dw._loadedComp = loaded;
    }
    const restore = activateDynamicWriterContext(dw, ctx);
    try {
      const result = loaded(dw.props);
      return result instanceof Promise ? null : result;
    } finally {
      restore?.();
    }
  }
  async function resolveDynamicWriterAsync(dw, ctx) {
    let comp = dw._loadedComp;
    if (!comp) {
      const loaded = dw.source.load();
      comp = loaded instanceof Promise ? await loaded : loaded;
      dw._loadedComp = comp;
    }
    const restore = activateDynamicWriterContext(dw, ctx);
    try {
      return await comp(dw.props);
    } finally {
      restore?.();
    }
  }
  function resolveJsonCarrierSync(child, ctx) {
    if (child._kindSym === SYM_DYNAMIC) {
      return resolveDynamicWriterSync(child, ctx);
    }
    return child;
  }
  async function resolveJsonCarrierAsync(child, ctx) {
    if (child._kindSym === SYM_DYNAMIC) {
      return resolveDynamicWriterAsync(child, ctx);
    }
    return child;
  }
  async function writeJsonValueAsync(writer, ctx) {
    const result = await resolveWriterAsync(writer, ctx);
    return result.json !== void 0 ? JSON.stringify(result.json) : result.html;
  }
  async function writeJsonObjectAsync(node, ctx) {
    const parts = [];
    for (const rawChild of node.children) {
      const child = await resolveJsonCarrierAsync(rawChild, ctx);
      if (child?._kindSym === SYM_JSONPROP) {
        const prop = child;
        const val = prop.valueWriter ? await writeJsonValueAsync(prop.valueWriter, ctx) : JSON.stringify(prop.value);
        parts.push(`"${prop.name}":${val}`);
      }
    }
    return `{${parts.join(",")}}`;
  }
  async function writeJsonArrayAsync(node, ctx) {
    const parts = [];
    for (const rawChild of node.children) {
      const child = await resolveJsonCarrierAsync(rawChild, ctx);
      if (child?._kindSym === SYM_JSONITEM) {
        const item = child;
        const val = item.valueWriter ? await writeJsonValueAsync(item.valueWriter, ctx) : JSON.stringify(item.value);
        parts.push(val);
      }
    }
    return `[${parts.join(",")}]`;
  }
  var islandAutoPathCounter = 0;
  var IslandWriter = class {
    children;
    shadow;
    ttl;
    partial;
    refreshMode;
    onmerge;
    onreplace;
    kind = "island";
    get _kindSym() {
      return SYM_ISLAND;
    }
    key;
    impl = islandImpl;
    _dirty = true;
    _templateFn = null;
    /** The responder entry (set during resolution) */
    _entry = null;
    /** Captured HookContext and slot offset for independent responder renders. */
    _context;
    _hookStartIndex = 0;
    /** The island URL path */
    _path;
    _autoPath;
    constructor(children, path, shadow = false, ttl = 0, partial = false, refreshMode = "replace", onmerge, onreplace) {
      this.children = children;
      this.shadow = shadow;
      this.ttl = ttl;
      this.partial = partial;
      this.refreshMode = refreshMode;
      this.onmerge = onmerge;
      this.onreplace = onreplace;
      this.children = children.filter(Boolean);
      this._autoPath = !path;
      this._path = path ? path.startsWith("/") ? path : "/" + path : `/__partial/local/${islandAutoPathCounter++}`;
    }
    write(ctx) {
      return this.impl.write(this, ctx);
    }
    execute(ctx) {
      return this.impl.execute(this, ctx);
    }
  };
  function renderIslandResponder(island2) {
    return new CustomWriter(async (children, ctx, write) => {
      const savedContext = getCurrentContext();
      const savedHookIndex = savedContext?.hookIndex;
      const hookCtx = island2._context;
      const prevHookIndex = hookCtx?.hookIndex;
      const prevPartialUrl = hookCtx?.partialUrl;
      const prevEvent = hookCtx?.event;
      const prevTransport = hookCtx?.transport;
      const prevResponse = hookCtx?.response;
      if (hookCtx) {
        const event = requestEventFromContext(ctx);
        if (event) {
          hookCtx.event = event;
          hookCtx.transport = event.type === "request:http" ? "http" : event.type === "request:ws" ? "ws" : hookCtx.transport;
          hookCtx.response = ensureResponse(ctx);
        }
        hookCtx.partialUrl = island2._entry?.path ?? island2._path;
        setCurrentContext(hookCtx);
        hookCtx.hookIndex = island2._hookStartIndex;
      }
      try {
        const parts = [];
        for (const child of children)
          parts.push(await write(child, ctx));
        return parts.join("");
      } finally {
        if (hookCtx) {
          hookCtx.hookIndex = prevHookIndex ?? hookCtx.hookIndex;
          hookCtx.partialUrl = prevPartialUrl;
          hookCtx.event = prevEvent ?? null;
          hookCtx.transport = prevTransport;
          hookCtx.response = prevResponse;
        }
        setCurrentContext(savedContext);
        if (savedContext && savedHookIndex !== void 0)
          savedContext.hookIndex = savedHookIndex;
      }
    }, island2.children);
  }
  var islandImpl = {
    kind: "island",
    write(node, ctx) {
      const result = islandImpl.execute(node, ctx);
      return result.html;
    },
    execute(node, ctx) {
      const island2 = node;
      const parts = [];
      const hookCtx = getCurrentContext();
      const sidecar = hookCtx?.sidecar ?? ctx.sidecar;
      let mergeId;
      let replaceId;
      if (sidecar) {
        mergeId = island2.onmerge && typeof island2.onmerge === "object" && island2.onmerge.__clientFn === true ? island2.onmerge.__clientId ?? sidecar.registerClientFn(island2.onmerge.fnBody, island2.onmerge.depsJson, island2.onmerge.isAsync, { serverCallable: island2.onmerge.__serverCallable === true }) : void 0;
        if (mergeId && !island2.onmerge.__clientId)
          island2.onmerge.__clientId = mergeId;
        replaceId = island2.onreplace && typeof island2.onreplace === "object" && island2.onreplace.__clientFn === true ? island2.onreplace.__clientId ?? sidecar.registerClientFn(island2.onreplace.fnBody, island2.onreplace.depsJson, island2.onreplace.isAsync, { serverCallable: island2.onreplace.__serverCallable === true }) : void 0;
        if (replaceId && !island2.onreplace.__clientId)
          island2.onreplace.__clientId = replaceId;
      }
      if (hookCtx) {
        island2._context = hookCtx;
        island2._hookStartIndex = hookCtx.hookIndex;
      }
      if (island2._autoPath && sidecar && !island2._entry && island2._path.startsWith("/__partial/local/")) {
        island2._path = sidecar.createAutoResponderPath(hookCtx?.centerId);
      }
      if (sidecar && !island2._entry) {
        const render = () => renderIslandResponder(island2);
        const existing = sidecar.getResponderByPath(island2._path);
        if (existing) {
          existing.render = render;
          existing.ttl = island2.ttl;
          existing.parentId = hookCtx?.centerId ?? existing.parentId;
          island2._entry = existing;
        } else {
          island2._entry = sidecar.registerResponder(island2._path, {
            render,
            ttl: island2.ttl,
            parentId: hookCtx?.centerId ?? "",
            mode: island2.refreshMode,
            mergeId,
            replaceId
          });
        }
      }
      if (island2._entry) {
        island2._entry.render = () => renderIslandResponder(island2);
        island2._entry.ttl = island2.ttl;
        island2._entry.parentId = hookCtx?.centerId ?? island2._entry.parentId;
        island2._entry.mode = island2.refreshMode;
        island2._entry.mergeId = mergeId ?? island2._entry.mergeId;
        island2._entry.replaceId = replaceId ?? island2._entry.replaceId;
      }
      if (sidecar && island2._entry) {
        sidecar.heartbeat(island2._entry.id);
      }
      const islandUrl = island2._entry?.path ?? island2._path;
      const prevPartialUrl = hookCtx?.partialUrl;
      if (hookCtx)
        hookCtx.partialUrl = islandUrl;
      const childCtx = { ...ctx, sidecar, partialUrl: islandUrl };
      let childHtml = "";
      try {
        childHtml = island2.children.map((c) => c.write(childCtx)).join("");
      } finally {
        if (hookCtx)
          hookCtx.partialUrl = prevPartialUrl;
      }
      const attr = island2.partial ? "data-partial" : "data-island";
      if (island2.shadow) {
        parts.push(`<div ${attr}="${islandUrl}"><template shadowrootmode="open">${childHtml}</template></div>`);
      } else {
        parts.push(`<div ${attr}="${islandUrl}">${childHtml}</div>`);
      }
      return { html: parts.join("") };
    }
  };
  var PropWriter = class {
    name;
    value;
    valueWriter;
    kind = "jsonprop";
    get _kindSym() {
      return SYM_JSONPROP;
    }
    key;
    impl = propImpl;
    _dirty = true;
    _templateFn = null;
    constructor(name, value, valueWriter = null) {
      this.name = name;
      this.value = value;
      this.valueWriter = valueWriter;
    }
    write(ctx) {
      return this.impl.write(this, ctx);
    }
    execute(ctx) {
      return this.impl.execute(this, ctx);
    }
  };
  var propImpl = {
    kind: "jsonprop",
    write(_node, _ctx) {
      return "";
    },
    execute(node, ctx) {
      return { html: propImpl.write(node, ctx) };
    }
  };
  var JsonItemWriter = class {
    value;
    valueWriter;
    kind = "jsonitem";
    get _kindSym() {
      return SYM_JSONITEM;
    }
    key;
    impl = jsonItemImpl;
    _dirty = true;
    _templateFn = null;
    constructor(value, valueWriter = null) {
      this.value = value;
      this.valueWriter = valueWriter;
    }
    write(ctx) {
      return this.impl.write(this, ctx);
    }
    execute(ctx) {
      return this.impl.execute(this, ctx);
    }
  };
  var jsonItemImpl = {
    kind: "jsonitem",
    write(_node, _ctx) {
      return "";
    },
    execute(node, ctx) {
      return { html: jsonItemImpl.write(node, ctx) };
    }
  };
  var JsonObjectWriter = class {
    children;
    kind = "jsonobj";
    get _kindSym() {
      return SYM_JSONOBJ;
    }
    key;
    impl = jsonObjImpl;
    _dirty = true;
    _templateFn = null;
    constructor(children) {
      this.children = children;
      this.children = children.filter(Boolean);
    }
    write(ctx) {
      return this.impl.write(this, ctx);
    }
    execute(ctx) {
      return this.impl.execute(this, ctx);
    }
  };
  var jsonObjImpl = {
    kind: "jsonobj",
    write(node, ctx) {
      const obj = node;
      const parts = [];
      for (const rawChild of obj.children) {
        const child = resolveJsonCarrierSync(rawChild, ctx);
        if (child?._kindSym === SYM_JSONPROP) {
          const prop = child;
          const val = prop.valueWriter ? prop.valueWriter.write(ctx) : JSON.stringify(prop.value);
          parts.push(`"${prop.name}":${val}`);
        }
      }
      return `{${parts.join(",")}}`;
    },
    execute(node, ctx) {
      return { html: jsonObjImpl.write(node, ctx) };
    }
  };
  var JsonArrayWriter = class {
    children;
    kind = "jsonarr";
    get _kindSym() {
      return SYM_JSONARR;
    }
    key;
    impl = jsonArrImpl;
    _dirty = true;
    _templateFn = null;
    constructor(children) {
      this.children = children;
      this.children = children.filter(Boolean);
    }
    write(ctx) {
      return this.impl.write(this, ctx);
    }
    execute(ctx) {
      return this.impl.execute(this, ctx);
    }
  };
  var jsonArrImpl = {
    kind: "jsonarr",
    write(node, ctx) {
      const arr = node;
      const parts = [];
      for (const rawChild of arr.children) {
        const child = resolveJsonCarrierSync(rawChild, ctx);
        if (child?._kindSym === SYM_JSONITEM) {
          const item = child;
          const val = item.valueWriter ? item.valueWriter.write(ctx) : JSON.stringify(item.value);
          parts.push(val);
        }
      }
      return `[${parts.join(",")}]`;
    },
    execute(node, ctx) {
      return { html: jsonArrImpl.write(node, ctx) };
    }
  };
  var EnsureResponseWriter = class {
    response;
    children;
    kind = "ensure-response";
    get _kindSym() {
      return SYM_ENSURE_RESPONSE;
    }
    key;
    impl = ensureResponseImpl;
    _dirty = true;
    _templateFn = null;
    _cacheable = false;
    constructor(response, children) {
      this.response = response;
      this.children = children;
      this.children = children.filter(Boolean);
    }
    write(ctx) {
      return this.impl.write(this, ctx);
    }
    execute(ctx) {
      return this.impl.execute(this, ctx);
    }
  };
  var ensureResponseImpl = {
    kind: "ensure-response",
    write(node, ctx) {
      const er = node;
      const html = er.children.map((child) => child.write(ctx)).join("");
      applyResponseInfo(ctx, er.response);
      return html;
    },
    execute(node, ctx) {
      return { html: ensureResponseImpl.write(node, ctx) };
    }
  };
  function isCacheable(writer) {
    const ks = writer._kindSym;
    if (ks === SYM_TEXTWRITER)
      return true;
    if (ks === SYM_STATIC)
      return true;
    if (ks === SYM_CUSTOM)
      return false;
    if (ks === SYM_EDGE)
      return !_hasResponseEffect(writer.child);
    if (ks === SYM_STREAMWRITER)
      return writer._cacheable;
    if (ks === SYM_DYNAMIC)
      return false;
    if (ks === SYM_HTMLELE) {
      const el = writer;
      if (el._cacheable !== null)
        return el._cacheable;
      for (const child of el.children) {
        if (!isCacheable(child)) {
          el._cacheable = false;
          return false;
        }
      }
      el._cacheable = true;
      return true;
    }
    if (ks === SYM_SEQ) {
      const s = writer;
      if (s._cacheable !== null)
        return s._cacheable;
      for (const child of s.children) {
        if (!isCacheable(child)) {
          s._cacheable = false;
          return false;
        }
      }
      s._cacheable = true;
      return true;
    }
    if (ks === SYM_SESSION)
      return isCacheable(writer.child);
    if (ks === SYM_PROVIDER)
      return isCacheable(writer.child);
    if (ks === SYM_ISLAND) {
      const island2 = writer;
      for (const child of island2.children) {
        if (!isCacheable(child))
          return false;
      }
      return true;
    }
    if (ks === SYM_ENSURE_RESPONSE)
      return false;
    return false;
  }
  function buildMergedCache(writer, ctx) {
    if (writer === null || writer === void 0 || writer === false)
      return;
    _buildMerged(writer, ctx);
  }
  function _buildSeqTemplate(s, ctx) {
    const parts = [];
    const dynamicSlots = [];
    for (let i = 0; i < s.children.length; i++) {
      if (isCacheable(s.children[i]))
        parts.push(s.children[i].write(ctx));
      else {
        parts.push(`\0SLOT${i}\0`);
        dynamicSlots.push(i);
      }
    }
    return [parts.join(""), dynamicSlots];
  }
  function _makeSlotTemplateFn(template, slots) {
    const parts = [];
    const slotIndices = [];
    let last = 0;
    for (const idx of slots) {
      const m = `\0SLOT${idx}\0`, p = template.indexOf(m, last);
      if (p === -1)
        break;
      parts.push(template.slice(last, p));
      slotIndices.push(idx);
      last = p + m.length;
    }
    parts.push(template.slice(last));
    if (slotIndices.length === 0) {
      const p0 = parts[0];
      return () => p0;
    }
    if (slotIndices.length === 1) {
      const p0 = parts[0], p1 = parts[1], si0 = slotIndices[0];
      return (slotArr) => p0 + (slotArr[si0] ?? "") + p1;
    }
    return (slotArr) => {
      const r = [parts[0]];
      for (let i = 0; i < slotIndices.length; i++) {
        r.push(slotArr[slotIndices[i]] ?? "", parts[i + 1]);
      }
      return r.join("");
    };
  }
  function _hasResponseEffect(writer) {
    if (writer === null || writer === void 0 || writer === false)
      return false;
    const ks = writer._kindSym;
    if (ks === SYM_ENSURE_RESPONSE)
      return true;
    if (ks === SYM_CUSTOM)
      return customChildrenHaveResponseEffect(writer.children);
    if (ks === SYM_HTMLELE)
      return writer.children.some(_hasResponseEffect);
    if (ks === SYM_SEQ)
      return writer.children.some(_hasResponseEffect);
    if (ks === SYM_SESSION)
      return _hasResponseEffect(writer.child);
    if (ks === SYM_PROVIDER)
      return _hasResponseEffect(writer.child);
    if (ks === SYM_EDGE)
      return _hasResponseEffect(writer.child);
    if (ks === SYM_ISLAND)
      return writer.children.some(_hasResponseEffect);
    return false;
  }
  function customChildrenHaveResponseEffect(children) {
    for (const child of children) {
      if (Array.isArray(child)) {
        if (customChildrenHaveResponseEffect(child))
          return true;
      } else if (child && typeof child === "object" && typeof child.write === "function") {
        if (_hasResponseEffect(child))
          return true;
      }
    }
    return false;
  }
  function isCacheableLeaf(w) {
    const ks = w._kindSym;
    if (ks === SYM_TEXTWRITER || ks === SYM_STATIC)
      return true;
    if (ks === SYM_CUSTOM)
      return false;
    if (ks === SYM_EDGE)
      return !_hasResponseEffect(w.child);
    if (ks === SYM_DYNAMIC)
      return false;
    if (ks === SYM_STREAMWRITER)
      return w._cacheable;
    if (ks === SYM_HTMLELE || ks === SYM_SEQ)
      return w._cacheable === true;
    if (ks === SYM_SESSION)
      return isCacheableLeaf(w.child);
    if (ks === SYM_PROVIDER)
      return isCacheableLeaf(w.child);
    return false;
  }
  function _buildMerged(node, ctx) {
    const ks = node._kindSym;
    if (ks === SYM_HTMLELE) {
      const el = node;
      let allCacheable = true;
      for (const child of el.children) {
        _buildMerged(child, ctx);
        if (allCacheable && !child._cacheable && !isCacheableLeaf(child))
          allCacheable = false;
      }
      if (el._sourceAttrs)
        allCacheable = false;
      el._cacheable = allCacheable;
      if (allCacheable && el._templateFn === null) {
        const html = el.write(ctx);
        el._templateFn = () => html;
      }
      if (el._attrsFingerprint === null) {
        el._attrsFingerprint = renderAttrs(el.attrs);
      }
    } else if (ks === SYM_SEQ) {
      const s = node;
      let allCacheable = true;
      for (const child of s.children) {
        _buildMerged(child, ctx);
        if (allCacheable && !child._cacheable && !isCacheableLeaf(child))
          allCacheable = false;
      }
      s._cacheable = allCacheable;
      if (s._templateFn === null) {
        const [template, dynamicSlots] = _buildSeqTemplate(s, ctx);
        s._dynamicSlots = dynamicSlots;
        s._templateFn = dynamicSlots.length === 0 ? () => template : _makeSlotTemplateFn(template, dynamicSlots);
      }
    } else if (ks === SYM_STREAMWRITER) {
      const sw = node;
      if (sw._cacheable && sw._templateFn === null) {
        if (typeof sw.source === "string") {
          const s = sw.source;
          sw._templateFn = () => s;
        } else if (Buffer.isBuffer(sw.source)) {
          const s = sw.source.toString("utf-8");
          sw._templateFn = () => s;
        }
      }
    } else if (ks === SYM_STATIC) {
      const sw = node;
      if (sw._templateFn === null) {
        const h = sw.html;
        sw._templateFn = () => h;
      }
    } else if (ks === SYM_CUSTOM) {
    } else if (ks === SYM_EDGE) {
      const edge = node;
      if (_hasResponseEffect(edge.child)) {
        _buildMerged(edge.child, ctx);
        edge._templateFn = null;
        return;
      }
      if (edge._templateFn === null) {
        const html = edge.write(ctx);
        edge._templateFn = () => html;
      }
    } else if (ks === SYM_DYNAMIC) {
    } else if (ks === SYM_SESSION) {
      _buildMerged(node.child, ctx);
    } else if (ks === SYM_PROVIDER) {
      _buildMerged(node.child, ctx);
    } else if (ks === SYM_ISLAND) {
      const island2 = node;
      for (const child of island2.children)
        _buildMerged(child, ctx);
    } else if (ks === SYM_ENSURE_RESPONSE) {
      const er = node;
      for (const child of er.children)
        _buildMerged(child, ctx);
    }
  }
  function reconcileWriter(newTree, oldTree) {
    if (!oldTree)
      return newTree;
    _reconcile(newTree, oldTree);
    return newTree;
  }
  function _reconcile(n, o) {
    if (n === o) {
      n._dirty = false;
      return false;
    }
    const nks = n._kindSym;
    const oks = o._kindSym;
    if (nks !== oks) {
      n._dirty = true;
      return true;
    }
    if (nks === SYM_TEXTWRITER) {
      const nt = n;
      const ot = o;
      if (nt.content === ot.content) {
        n._dirty = false;
        return false;
      }
      n._dirty = true;
      return true;
    }
    if (nks === SYM_STATIC) {
      if (n === o) {
        n._dirty = false;
        n._templateFn = o._templateFn;
        return false;
      }
      if (n.html === o.html) {
        n._dirty = false;
        n._templateFn = o._templateFn;
        return false;
      }
      n._dirty = true;
      return true;
    }
    if (nks === SYM_CUSTOM) {
      const nc = n;
      const oc = o;
      nc._dirty = nc.writeFn !== oc.writeFn || nc.children !== oc.children;
      return nc._dirty;
    }
    if (nks === SYM_EDGE) {
      const ne = n;
      const oe = o;
      if (ne.key === oe.key) {
        ne._prevChild = oe._prevChild;
        ne._cacheBuilt = oe._cacheBuilt;
        ne._dirty = false;
        ne._templateFn = oe._templateFn;
        return false;
      }
      n._dirty = true;
      return true;
    }
    if (nks === SYM_DYNAMIC) {
      const nd = n;
      const od = o;
      if (nd.source.id === od.source.id) {
        nd._loadedComp = od._loadedComp;
        if (nd._treeCache && od._treeCache) {
          nd._prevChild = od._prevChild;
          nd._cacheBuilt = od._cacheBuilt;
        }
        nd._dirty = true;
        return true;
      }
      n._dirty = true;
      return true;
    }
    if (nks === SYM_STREAMWRITER) {
      const ns = n;
      const os = o;
      if (ns._cacheable) {
        if (ns.source === os.source) {
          ns._dirty = false;
          ns._templateFn = os._templateFn;
          return false;
        }
      }
      ns._dirty = true;
      return true;
    }
    if (nks === SYM_HTMLELE) {
      const ne = n;
      const oe = o;
      const newFp = ne._attrsFingerprint ?? renderAttrs(ne.attrs);
      const oldFp = oe._attrsFingerprint ?? renderAttrs(oe.attrs);
      if (ne.tag !== oe.tag || ne.key !== oe.key || newFp !== oldFp || ne.children.length !== oe.children.length) {
        ne._dirty = true;
        return true;
      }
      let anyChildDirty = false;
      for (let i = 0; i < ne.children.length; i++) {
        if (_reconcile(ne.children[i], oe.children[i]))
          anyChildDirty = true;
      }
      if (anyChildDirty) {
        ne._dirty = true;
      } else {
        ne._dirty = false;
        ne._templateFn = oe._templateFn;
        ne._staticHtml = oe._staticHtml;
        ne._attrsFingerprint = newFp;
      }
      return anyChildDirty;
    }
    if (nks === SYM_SEQ) {
      const ns = n;
      const os = o;
      if (ns.children.length !== os.children.length) {
        ns._dirty = true;
        return true;
      }
      let anyChildDirty = false;
      for (let i = 0; i < ns.children.length; i++) {
        if (_reconcile(ns.children[i], os.children[i]))
          anyChildDirty = true;
      }
      if (anyChildDirty) {
        ns._dirty = true;
      } else {
        ns._dirty = false;
        ns._templateFn = os._templateFn;
        ns._dynamicSlots = os._dynamicSlots;
        ns._staticHtml = os._staticHtml;
      }
      return anyChildDirty;
    }
    if (nks === SYM_SESSION) {
      const dirty = _reconcile(n.child, o.child);
      n._dirty = dirty;
      return dirty;
    }
    if (nks === SYM_PROVIDER) {
      const dirty = _reconcile(n.child, o.child);
      n._dirty = dirty;
      return dirty;
    }
    if (nks === SYM_ISLAND) {
      const ni = n;
      const oi = o;
      ni._entry = oi._entry;
      ni._context = oi._context;
      ni._hookStartIndex = oi._hookStartIndex;
      if (ni.children.length !== oi.children.length) {
        ni._dirty = true;
        return true;
      }
      let anyChildDirty = false;
      for (let i = 0; i < ni.children.length; i++) {
        if (_reconcile(ni.children[i], oi.children[i]))
          anyChildDirty = true;
      }
      ni._dirty = anyChildDirty;
      return anyChildDirty;
    }
    if (nks === SYM_ENSURE_RESPONSE) {
      const ne = n;
      const oe = o;
      if (ne.children.length === oe.children.length) {
        for (let i = 0; i < ne.children.length; i++) {
          _reconcile(ne.children[i], oe.children[i]);
        }
      }
      ne._dirty = true;
      ne._templateFn = null;
      return true;
    }
    n._dirty = true;
    return true;
  }
  function rebuildDirtyCache(writer, ctx) {
    if (writer === null || writer === void 0 || writer === false)
      return;
    _rebuildDirty(writer, ctx);
  }
  function _rebuildDirty(node, ctx) {
    const ks = node._kindSym;
    if (ks === SYM_HTMLELE) {
      const el = node;
      if (!el._dirty && el._templateFn !== null)
        return;
      for (const child of el.children)
        _rebuildDirty(child, ctx);
      if (isCacheable(el)) {
        const html = el._staticHtml !== void 0 ? el._staticHtml : el._templateFn ? el._templateFn(_EMPTY_SLOTS) : el.write(ctx);
        el._templateFn = () => html;
        el._staticHtml = html;
      } else {
        el._templateFn = null;
        el._staticHtml = void 0;
      }
      if (el._dirty)
        el._attrsFingerprint = renderAttrs(el.attrs);
    } else if (ks === SYM_SEQ) {
      const s = node;
      if (!s._dirty && s._templateFn !== null)
        return;
      for (const child of s.children)
        _rebuildDirty(child, ctx);
      const [template, dynamicSlots] = _buildSeqTemplate(s, ctx);
      s._dynamicSlots = dynamicSlots;
      if (dynamicSlots.length === 0) {
        s._templateFn = () => template;
        s._staticHtml = template;
      } else {
        s._templateFn = _makeSlotTemplateFn(template, dynamicSlots);
        s._staticHtml = void 0;
      }
    } else if (ks === SYM_STREAMWRITER) {
      const sw = node;
      if (!sw._dirty && sw._templateFn !== null)
        return;
      if (sw._cacheable) {
        if (typeof sw.source === "string") {
          const s = sw.source;
          sw._templateFn = () => s;
        } else if (Buffer.isBuffer(sw.source)) {
          const s = sw.source.toString("utf-8");
          sw._templateFn = () => s;
        }
      }
    } else if (ks === SYM_STATIC) {
    } else if (ks === SYM_CUSTOM) {
      ;
      node._templateFn = null;
    } else if (ks === SYM_EDGE) {
      const edge = node;
      if (!edge._dirty && edge._templateFn !== null)
        return;
      if (_hasResponseEffect(edge.child)) {
        _rebuildDirty(edge.child, ctx);
        edge._templateFn = null;
        return;
      }
      const html = edge.write(ctx);
      edge._templateFn = () => html;
    } else if (ks === SYM_DYNAMIC) {
    } else if (ks === SYM_SESSION) {
      _rebuildDirty(node.child, ctx);
    } else if (ks === SYM_PROVIDER) {
      _rebuildDirty(node.child, ctx);
    } else if (ks === SYM_ISLAND) {
      const island2 = node;
      if (!island2._dirty && island2._templateFn !== null)
        return;
      for (const child of island2.children)
        _rebuildDirty(child, ctx);
    } else if (ks === SYM_ENSURE_RESPONSE) {
      const er = node;
      for (const child of er.children)
        _rebuildDirty(child, ctx);
      er._templateFn = null;
    }
  }
  function seq(children) {
    return new SeqWriter(children);
  }
  function textWriter(content) {
    return new TextWriter(content);
  }
  function htmlEle(tag, attrs, children) {
    return new HtmlEleWriter(tag, attrs, children);
  }
  function providerWriter(info, child) {
    return new ProviderWriter(info, child);
  }
  function applyWriterRenderMode(ctx, writer) {
    if (writer === null || writer === void 0 || writer === false || typeof writer !== "object")
      return;
    const source = writer;
    if (ctx.renderMode === void 0 && source._renderMode !== void 0)
      ctx.renderMode = source._renderMode;
    if (ctx.isDirect === void 0 && source._isDirect !== void 0)
      ctx.isDirect = source._isDirect;
  }
  function executeToString(writer, request) {
    if (writer === null || writer === void 0 || writer === false)
      return "";
    const ctx = { request, response: { ...writer._response || {}, headers: { ...writer._response?.headers || {} } } };
    applyWriterRenderMode(ctx, writer);
    return writer.write(ctx);
  }
  function findCapturedRenderContext(writer) {
    if (writer === null || writer === void 0 || writer === false || typeof writer !== "object")
      return null;
    const ks = writer._kindSym;
    if (ks === SYM_DYNAMIC) {
      const dw = writer;
      if (dw._context) {
        return { context: dw._context, event: dw._event, transport: dw._transport };
      }
      return null;
    }
    if (ks === SYM_HTMLELE) {
      for (const child of writer.children) {
        const found = findCapturedRenderContext(child);
        if (found)
          return found;
      }
    } else if (ks === SYM_SEQ) {
      for (const child of writer.children) {
        const found = findCapturedRenderContext(child);
        if (found)
          return found;
      }
    } else if (ks === SYM_SESSION) {
      return findCapturedRenderContext(writer.child);
    } else if (ks === SYM_CUSTOM) {
      const custom = writer;
      if (custom._context) {
        return { context: custom._context, event: custom._event, transport: custom._transport };
      }
      for (const child of custom.children) {
        const found = findCapturedCustomChildContext(child);
        if (found)
          return found;
      }
    } else if (ks === SYM_PROVIDER) {
      return findCapturedRenderContext(writer.child);
    } else if (ks === SYM_EDGE) {
      return findCapturedRenderContext(writer.child);
    } else if (ks === SYM_ISLAND) {
      for (const child of writer.children) {
        const found = findCapturedRenderContext(child);
        if (found)
          return found;
      }
    }
    return null;
  }
  function findCapturedCustomChildContext(child) {
    if (Array.isArray(child)) {
      for (const item of child) {
        const found = findCapturedCustomChildContext(item);
        if (found)
          return found;
      }
      return null;
    }
    if (child && typeof child === "object" && typeof child.write === "function") {
      return findCapturedRenderContext(child);
    }
    return null;
  }
  function customChildrenHaveStream(children) {
    for (const child of children) {
      if (Array.isArray(child)) {
        if (customChildrenHaveStream(child))
          return true;
      } else if (child && typeof child === "object" && typeof child.write === "function") {
        if (_hasStream(child))
          return true;
      }
    }
    return false;
  }
  function requestEventFromContext(ctx) {
    return ctx.request ? { type: "request:http", timestamp: Date.now(), source: "writer", data: ctx.request } : null;
  }
  function toWriterContext(requestOrCtx) {
    if (!requestOrCtx)
      return {};
    const value = requestOrCtx;
    if (typeof value === "object" && ("method" in value || "url" in value || "path" in value)) {
      return { request: requestOrCtx };
    }
    return requestOrCtx;
  }
  function activateCapturedRenderContext(captured, ctx) {
    const prevContext = getCurrentContext();
    const prevEvent = captured.context.event;
    const prevTransport = captured.context.transport;
    const prevResponse = captured.context.response;
    const prevPartialUrl = captured.context.partialUrl;
    captured.context.event = requestEventFromContext(ctx) ?? captured.event ?? null;
    captured.context.transport = captured.transport ?? (captured.context.event?.type === "request:http" ? "http" : captured.context.event?.type === "request:ws" ? "ws" : void 0);
    if (!captured.context.sidecar && ctx.sidecar)
      captured.context.sidecar = ctx.sidecar;
    if (ctx.partialUrl)
      captured.context.partialUrl = ctx.partialUrl;
    if (!captured.context.centerId && ctx.centerId)
      captured.context.centerId = ctx.centerId;
    if (!captured.context.renderMode && ctx.renderMode)
      captured.context.renderMode = ctx.renderMode;
    if (captured.context.isDirect === void 0 && ctx.isDirect !== void 0)
      captured.context.isDirect = ctx.isDirect;
    captured.context.response = ensureResponse(ctx);
    setCurrentContext(captured.context);
    return () => {
      captured.context.event = prevEvent;
      captured.context.transport = prevTransport;
      captured.context.response = prevResponse;
      captured.context.partialUrl = prevPartialUrl;
      setCurrentContext(prevContext);
    };
  }
  function executeWriter(writer, requestOrCtx) {
    if (writer === null || writer === void 0 || writer === false) {
      return { html: "" };
    }
    const ctx = toWriterContext(requestOrCtx);
    applyWriterRenderMode(ctx, writer);
    if (!ctx.response) {
      ctx.response = { ...writer._response || {}, headers: { ...writer._response?.headers || {} } };
    }
    const captured = getCurrentContext() ? null : findCapturedRenderContext(writer);
    const restore = captured ? activateCapturedRenderContext(captured, ctx) : null;
    try {
      return writer.execute(ctx);
    } finally {
      restore?.();
    }
  }
  var _hasStreamCache = /* @__PURE__ */ new WeakMap();
  function _hasStream(writer) {
    if (writer === null || writer === void 0 || writer === false)
      return false;
    const ks = writer._kindSym;
    if (ks === SYM_STREAMWRITER)
      return writer._async;
    if (ks === SYM_HTMLELE) {
      const el = writer;
      for (const child of el.children) {
        if (_hasStream(child))
          return true;
      }
      return false;
    }
    if (ks === SYM_SEQ) {
      const s = writer;
      for (const child of s.children) {
        if (_hasStream(child))
          return true;
      }
      return false;
    }
    if (ks === SYM_JSONOBJ) {
      const obj = writer;
      for (const child of obj.children) {
        if (_hasStream(child))
          return true;
      }
      return false;
    }
    if (ks === SYM_JSONARR) {
      const arr = writer;
      for (const child of arr.children) {
        if (_hasStream(child))
          return true;
      }
      return false;
    }
    if (ks === SYM_JSONPROP) {
      const prop = writer;
      return prop.valueWriter ? _hasStream(prop.valueWriter) : false;
    }
    if (ks === SYM_JSONITEM) {
      const item = writer;
      return item.valueWriter ? _hasStream(item.valueWriter) : false;
    }
    if (ks === SYM_SESSION)
      return _hasStream(writer.child);
    if (ks === SYM_PROVIDER)
      return _hasStream(writer.child);
    if (ks === SYM_EDGE)
      return _hasStream(writer.child);
    if (ks === SYM_DYNAMIC)
      return true;
    if (ks === SYM_CUSTOM) {
      const custom = writer;
      return custom._async || customChildrenHaveStream(custom.children);
    }
    if (ks === SYM_ISLAND) {
      const island2 = writer;
      for (const child of island2.children) {
        if (_hasStream(child))
          return true;
      }
      return false;
    }
    if (ks === SYM_ENSURE_RESPONSE) {
      const er = writer;
      for (const child of er.children) {
        if (_hasStream(child))
          return true;
      }
      return false;
    }
    return false;
  }
  function executeWriterAsync(writer, requestOrCtx) {
    if (writer === null || writer === void 0 || writer === false) {
      return { html: "" };
    }
    const ctx = toWriterContext(requestOrCtx);
    applyWriterRenderMode(ctx, writer);
    if (!ctx.response) {
      ctx.response = { ...writer._response || {}, headers: { ...writer._response?.headers || {} } };
    }
    const captured = getCurrentContext() ? null : findCapturedRenderContext(writer);
    const restore = captured ? activateCapturedRenderContext(captured, ctx) : null;
    const hookCtx = getCurrentContext();
    if (hookCtx?.sidecar && !ctx.sidecar) {
      ctx.sidecar = hookCtx.sidecar;
      ctx.partialUrl = hookCtx.partialUrl;
    }
    if (hookCtx?.centerId && !ctx.centerId)
      ctx.centerId = hookCtx.centerId;
    try {
      if (!_hasStreamCache.has(writer)) {
        _hasStreamCache.set(writer, _hasStream(writer));
      }
      if (!_hasStreamCache.get(writer) && typeof writer.execute === "function") {
        return writer.execute(ctx);
      }
      const result = resolveWriterAsync(writer, ctx);
      return result.finally(() => {
        if (hookCtx)
          flushEffects(hookCtx);
        restore?.();
      });
    } finally {
      if (!_hasStreamCache.get(writer) && typeof writer.execute === "function") {
        if (hookCtx)
          flushEffects(hookCtx);
        restore?.();
      }
    }
  }
  async function resolveWriterAsync(writer, ctx) {
    if (writer === null || writer === void 0 || writer === false)
      return { html: "" };
    const ks = writer._kindSym;
    if (ks === SYM_STREAMWRITER) {
      return writer.executeAsync(ctx);
    }
    if (ks === SYM_TEXTWRITER) {
      return writer.execute(ctx);
    }
    if (ks === SYM_STATIC) {
      return { html: writer.html };
    }
    if (ks === SYM_CUSTOM) {
      return writer.executeAsync(ctx);
    }
    if (ks === SYM_EDGE) {
      return writer.execute(ctx);
    }
    if (ks === SYM_HTMLELE) {
      const ele = writer;
      refreshElementEventAttrs(ele, ctx);
      const childResults = [];
      for (const child of ele.children) {
        childResults.push(await resolveWriterAsync(child, ctx));
      }
      const parts = [];
      const attrStr = renderAttrs(ele.attrs);
      const dhtml = ele.attrs?.dangerouslySetInnerHTML;
      if (dhtml && dhtml.__html) {
        parts.push(`<${ele.tag}${attrStr}>`, dhtml.__html, `</${ele.tag}>`);
      } else if (isSelfClosing(ele.tag)) {
        parts.push(`<${ele.tag}${attrStr} />`);
      } else {
        parts.push(`<${ele.tag}${attrStr}>`);
        for (const cr of childResults)
          parts.push(cr.html);
        parts.push(`</${ele.tag}>`);
      }
      return { html: parts.join("") };
    }
    if (ks === SYM_SEQ) {
      const seqNode = writer;
      const childResults = [];
      for (const child of seqNode.children) {
        childResults.push(await resolveWriterAsync(child, ctx));
      }
      return { html: childResults.map((r) => r.html).join("") };
    }
    if (ks === SYM_JSONOBJ) {
      return { html: await writeJsonObjectAsync(writer, ctx) };
    }
    if (ks === SYM_JSONARR) {
      return { html: await writeJsonArrayAsync(writer, ctx) };
    }
    if (ks === SYM_JSONPROP || ks === SYM_JSONITEM) {
      return { html: "" };
    }
    if (ks === SYM_SESSION) {
      const sess = writer;
      const parentCtx = getCurrentContext();
      const subCtx = getSubSessionContext(sess.effectiveSessionId, parentCtx?.event ?? null, parentCtx?.sessionId);
      subCtx.providers = [...parentCtx?.providers || []];
      subCtx.sidecar = parentCtx?.sidecar ?? ctx.sidecar;
      subCtx.centerId = parentCtx?.centerId ?? ctx.centerId;
      subCtx.sessionId = sess.effectiveSessionId;
      subCtx.renderMode = parentCtx?.renderMode ?? ctx.renderMode;
      subCtx.isDirect = parentCtx?.isDirect ?? ctx.isDirect;
      subCtx.transport = parentCtx?.transport;
      subCtx.partialUrl = parentCtx?.partialUrl ?? ctx.partialUrl;
      subCtx.response = parentCtx?.response ?? ensureResponse(ctx);
      const savedContext = getCurrentContext();
      setCurrentContext(subCtx);
      try {
        const result = await resolveWriterAsync(sess.child, ctx);
        flushEffects(subCtx);
        return result;
      } finally {
        setCurrentContext(savedContext);
      }
    }
    if (ks === SYM_PROVIDER) {
      const prov = writer;
      const parentCtx = getCurrentContext();
      const childCtx = parentCtx || {
        event: null,
        hookIndex: 0,
        stateSlots: [],
        effects: [],
        cleanups: [],
        memos: /* @__PURE__ */ new Map(),
        refs: /* @__PURE__ */ new Map(),
        providers: [],
        dirty: false
      };
      childCtx.providers = [...childCtx.providers || [], prov.info];
      const savedContext = getCurrentContext();
      setCurrentContext(childCtx);
      try {
        const result = await resolveWriterAsync(prov.child, ctx);
        return result;
      } finally {
        childCtx.providers = childCtx.providers.slice(0, -1);
        if (parentCtx)
          setCurrentContext(savedContext);
      }
    }
    if (ks === SYM_DYNAMIC) {
      return writer.executeAsync(ctx);
    }
    if (ks === SYM_ISLAND) {
      return writer.execute(ctx);
    }
    if (ks === SYM_ENSURE_RESPONSE) {
      const er = writer;
      const childResults = [];
      for (const child of er.children) {
        childResults.push(await resolveWriterAsync(child, ctx));
      }
      applyResponseInfo(ctx, er.response);
      return { html: childResults.map((r) => r.html).join("") };
    }
    if (ks === SYM_AUTOWIRE) {
      const aw = writer;
      const hookCtx = getCurrentContext();
      const providers = hookCtx?.providers || [];
      const matches = providers.filter((info) => {
        if (typeof aw.filter === "function")
          return aw.filter(info);
        const f = aw.filter;
        if (f.id && info.id !== f.id)
          return false;
        if (f.class && info.class !== f.class)
          return false;
        return true;
      });
      const injectedProps = {};
      if (matches.length === 1) {
        injectedProps.value = matches[0].value;
        injectedProps.provider = matches[0];
      } else if (matches.length > 1) {
        injectedProps.values = matches.map((m) => m.value);
        injectedProps.providers = matches;
      }
      const result = aw.child(injectedProps);
      const resolvedResult = result instanceof Promise ? await result : result;
      if (resolvedResult === null || resolvedResult === void 0 || resolvedResult === false)
        return { html: "" };
      return resolveWriterAsync(resolvedResult, ctx);
    }
    if (typeof writer === "object" && writer !== null) {
      if (typeof writer.execute === "function")
        return writer.execute(ctx);
      if (typeof writer.write === "function")
        return { html: writer.write(ctx) };
      return { html: String(writer) };
    }
    return { html: String(writer) };
  }
  function jsx(type, props, key) {
    const { children, ...rest } = props || {};
    if (children !== void 0 && children !== null) {
      rest.children = children;
    }
    const childNodes = flattenChildren(children);
    if (typeof type === "function") {
      const fn = type;
      const d = new DynamicWriter({ id: `fn_${fn.name || "anon"}`, load: () => fn }, rest);
      d.key = key;
      return d;
    }
    const tag = String(type);
    switch (tag) {
      case "seq": {
        const s = new SeqWriter(childNodes);
        s.key = key;
        return s;
      }
      case "text": {
        const content = rest.content || (childNodes.length === 1 && childNodes[0] instanceof TextWriter ? childNodes[0].content : "");
        const t = new TextWriter(content);
        t.key = key;
        return t;
      }
      case "stream": {
        const s = new StreamWriter(rest.source, rest.cachable, rest.async);
        s.key = key;
        return s;
      }
      case "custom": {
        const writeFn = rest.write;
        const c = new CustomWriter(typeof writeFn === "function" ? writeFn : () => "", childNodes, rest.async !== void 0 ? !!rest.async : true);
        c.key = key;
        return c;
      }
      case "dynamic": {
        const { source, props: dynamicProps, treeCache, cache, cacheable, cachable, ...inlineProps } = rest;
        const treeCacheOpt = treeCache ?? cache ?? cacheable ?? cachable;
        const d = new DynamicWriter(source, dynamicProps ?? inlineProps, { treeCache: treeCacheOpt === void 0 ? void 0 : !!treeCacheOpt });
        d.key = key;
        return d;
      }
      case "htmlele": {
        const h = new HtmlEleWriter(rest.tag || "div", rest.props || rest, childNodes);
        h.key = key;
        return h;
      }
      case "session": {
        const child = childNodes.length === 1 ? childNodes[0] : new SeqWriter(childNodes);
        const s = new SessionWriter(rest.id || "", child, rest.ref);
        s.key = key;
        return s;
      }
      case "provider": {
        const child = childNodes.length === 1 ? childNodes[0] : new SeqWriter(childNodes);
        const info = { id: rest.id, class: rest.class, value: rest.value };
        const p = new ProviderWriter(info, child);
        p.key = key;
        return p;
      }
      case "autowire": {
        const filterObj = {};
        if (rest.id)
          filterObj.id = rest.id;
        if (rest.class)
          filterObj.class = rest.class;
        const filterFn = rest.filter;
        const filter = filterFn || (Object.keys(filterObj).length > 0 ? filterObj : {});
        const childFn = rest.children;
        const a = new AutowireWriter(filter, childFn);
        a.key = key;
        return a;
      }
      case "edge": {
        const child = childNodes.length === 1 ? childNodes[0] : new SeqWriter(childNodes);
        const edgeKey = rest.key ?? key ?? "";
        const e = new EdgeWriter(child, edgeKey);
        return e;
      }
      case "island": {
        const refreshMode = rest.replace ? "replace" : "patch";
        const i = new IslandWriter(childNodes, rest.path, !!rest.shadow, rest.ttl ?? 0, !!rest.partial, refreshMode, rest.onmerge, rest.onreplace);
        i.key = key;
        return i;
      }
      case "jsonobj": {
        const o = new JsonObjectWriter(childNodes);
        o.key = key;
        return o;
      }
      case "prop":
      case "jsonprop": {
        const valueWriter = rest.value === void 0 && childNodes.length === 1 ? childNodes[0] : null;
        const p = new PropWriter(rest.name || "", rest.value, valueWriter);
        p.key = key;
        return p;
      }
      case "jsonarr": {
        const a = new JsonArrayWriter(childNodes);
        a.key = key;
        return a;
      }
      case "jsonitem": {
        const valueWriter = rest.value === void 0 && childNodes.length === 1 ? childNodes[0] : null;
        const it = new JsonItemWriter(rest.value, valueWriter);
        it.key = key;
        return it;
      }
      case "ensure-response": {
        const headers = { ...rest.headers || {} };
        const status = rest.status ?? rest.code;
        const contentType = rest.contentType ?? rest.type;
        const response = {};
        if (status !== void 0)
          response.status = Number(status);
        if (contentType !== void 0)
          response.contentType = String(contentType);
        if (Object.keys(headers).length > 0)
          response.headers = headers;
        const er = new EnsureResponseWriter(response, childNodes);
        er.key = key;
        return er;
      }
      default: {
        if (tag === "script" && rest.scope) {
          const { scope, dangerouslySetInnerHTML, ...scriptAttrs } = rest;
          const source = dangerouslySetInnerHTML?.__html ?? rawScriptText(childNodes);
          const h2 = new HtmlEleWriter("script", {
            ...scriptAttrs,
            dangerouslySetInnerHTML: { __html: scopedScriptSource(String(scope), source) }
          }, []);
          h2.key = key;
          return h2;
        }
        let attrs = rest;
        let sourceAttrs = null;
        let eventPartialUrl;
        const hasEventAttrs = Object.keys(rest).some((k) => k.charCodeAt(0) === 111 && k.charCodeAt(1) === 110);
        if (hasEventAttrs)
          sourceAttrs = { ...rest };
        const ctx = getCurrentContext();
        if (ctx?.sidecar) {
          const result = extractEventHandlers(rest, ctx.sidecar, ctx.partialUrl, ctx);
          if (result.handlerIds.length > 0) {
            attrs = result.attrs;
            eventPartialUrl = ctx.partialUrl;
          }
        } else if (hasEventAttrs) {
          for (const key2 in rest) {
            if (!Object.prototype.hasOwnProperty.call(rest, key2))
              continue;
            const value = rest[key2];
            if (key2.charCodeAt(0) === 111 && key2.charCodeAt(1) === 110) {
              if (value && typeof value === "object" && value.__clientFn === true) {
                delete attrs[key2];
              }
            }
          }
        }
        if (attrs?.ref !== void 0) {
          const { ref, ...withoutRef } = attrs;
          attrs = withoutRef;
          if (ref && typeof ref === "object" && ref.__clientFn === true && ctx?.sidecar) {
            if (typeof ref.withInferredDeps === "function") {
              ;
              ref.withInferredDeps(ctx.clientValueRefs?.map((entry) => entry.ref) || [], ctx.componentSource);
            }
            const existingClientId = ref.__clientId;
            const clientId = existingClientId ?? ctx.sidecar.registerClientFn(ref.browserBody, ref.depsJson, ref.isAsync, { serverCallable: ref.__serverCallable === true });
            if (!existingClientId)
              ref.__clientId = clientId;
            attrs["data-rc-ref"] = clientId;
          } else if (ref && typeof ref === "object" && ref.__clientValueRef === true) {
            attrs["data-rc-value-ref"] = JSON.stringify(typeof ref.toJSON === "function" ? ref.toJSON() : ref);
          }
        }
        const h = new HtmlEleWriter(tag, attrs, childNodes);
        h._sourceAttrs = sourceAttrs;
        h._eventPartialUrl = eventPartialUrl;
        h.key = key;
        return h;
      }
    }
  }
  function jsxFrag(_props, ...children) {
    return new SeqWriter(flattenChildren(children));
  }
  function flattenChildren(children) {
    if (children === void 0 || children === null || children === false)
      return [];
    const nodes = [];
    if (Array.isArray(children)) {
      for (const child of children) {
        if (child === null || child === void 0 || child === false)
          continue;
        if (typeof child === "string" || typeof child === "number") {
          nodes.push(new TextWriter(String(child)));
        } else if (child?._kindSym === SYM_SEQ) {
          nodes.push(...flattenChildren(child.children));
        } else if (typeof child === "object" && "write" in child) {
          nodes.push(child);
        } else if (Array.isArray(child)) {
          nodes.push(...flattenChildren(child));
        }
      }
    } else if (typeof children === "string" || typeof children === "number") {
      nodes.push(new TextWriter(String(children)));
    } else if (children?._kindSym === SYM_SEQ) {
      nodes.push(...flattenChildren(children.children));
    } else if (typeof children === "object" && "write" in children) {
      nodes.push(children);
    }
    return nodes;
  }
  var Fragment = Symbol("Fragment");
  var jsxs = jsx;

  // ../../server-reactor/dist/center.js
  var instanceCounter = 0;
  function createReactorCenter(id) {
    const centerId = id || `center_${++instanceCounter}`;
    const instances = /* @__PURE__ */ new Map();
    const center = {
      id: centerId,
      register(eventTypes, component, opts) {
        const instanceId = `${centerId}_reactor_${++instanceCounter}`;
        const renderMode = _resolveRenderMode(opts);
        const context = {
          event: null,
          stateSlots: [],
          hookIndex: 0,
          effects: [],
          cleanups: [],
          memos: /* @__PURE__ */ new Map(),
          refs: /* @__PURE__ */ new Map(),
          providers: [],
          dirty: false,
          renderMode,
          isDirect: renderMode === RenderMode.Direct,
          centerId,
          sessionId: instanceId,
          componentSource: component.toString(),
          sessionValues: /* @__PURE__ */ new Map(),
          sidecar: opts?.sidecar ?? getSidecarRegistry(centerId)
        };
        registerSessionContext(instanceId, context);
        const instance = {
          id: instanceId,
          component,
          context,
          writer: null,
          eventTypes,
          active: true,
          sync: opts?.sync ?? false,
          renderMode,
          _eventSymSet: new EventSymSet(eventTypes)
        };
        instances.set(instanceId, instance);
        return instance;
      },
      registerSync(eventTypes, component, opts) {
        return center.register(eventTypes, component, { ...opts, sync: true });
      },
      registerDirect(eventTypes, component, opts) {
        return center.register(eventTypes, component, { ...opts, renderMode: RenderMode.Direct, mode: RenderMode.Direct });
      },
      unregister(instance) {
        instance.active = false;
        for (const cleanup of instance.context.cleanups) {
          if (cleanup)
            cleanup();
        }
        instances.delete(instance.id);
      },
      dispatch(event) {
        const results = [];
        let hasAsync = false;
        const pendingPromises = [];
        const eventSym = sym(event.type);
        for (const instance of instances.values()) {
          if (!instance.active)
            continue;
          const symSet = instance._eventSymSet;
          if (!symSet.has(eventSym) && !symSet.hasWildcard())
            continue;
          instance.context.event = event;
          instance.context.response = { headers: {} };
          instance.context.clientValueRefs = [];
          instance.context.componentSource = instance.component.toString();
          const isHttpReq = eventSym === SYM_REQUEST_HTTP;
          const isWsReq = eventSym === SYM_REQUEST_WS;
          instance.context.transport = isWsReq ? "ws" : isHttpReq ? "http" : void 0;
          setCurrentContext(instance.context);
          let instanceAsync = false;
          try {
            let props = {};
            if (isHttpReq || isWsReq) {
              const req = event.data;
              props = _requestProps(req);
            }
            const maybePromise = instance.component(props);
            if (maybePromise instanceof Promise) {
              hasAsync = true;
              instanceAsync = true;
              pendingPromises.push(maybePromise.then(async (writer) => {
                flushEffects(instance.context);
                _finishDispatch(instance, writer, results);
              }));
              continue;
            }
            flushEffects(instance.context);
            _finishDispatch(instance, maybePromise, results);
          } catch (err) {
            console.error(`[server-reactor] Error in reactor ${instance.id}:`, err);
            results.push(null);
          } finally {
            if (!instanceAsync) {
              instance.context.event = null;
              instance.context.response = void 0;
              setCurrentContext(null);
            }
          }
        }
        if (!hasAsync)
          return results;
        return Promise.all(pendingPromises).then(() => {
          for (const inst of instances.values()) {
            inst.context.event = null;
            inst.context.response = void 0;
          }
          setCurrentContext(null);
          return results;
        });
      },
      dispatchSync(event) {
        const results = [];
        const eventSym = sym(event.type);
        for (const instance of instances.values()) {
          if (!instance.active)
            continue;
          const symSet = instance._eventSymSet;
          if (!symSet.has(eventSym) && !symSet.hasWildcard())
            continue;
          instance.context.event = event;
          instance.context.response = { headers: {} };
          instance.context.clientValueRefs = [];
          instance.context.componentSource = instance.component.toString();
          instance.context.transport = eventSym === SYM_REQUEST_WS ? "ws" : eventSym === SYM_REQUEST_HTTP ? "http" : void 0;
          setCurrentContext(instance.context);
          try {
            const isWsReqD = eventSym === SYM_REQUEST_WS;
            const props = eventSym === SYM_REQUEST_HTTP || isWsReqD ? _requestProps(event.data) : {};
            const writer = instance.component(props);
            if (writer && writer.kind === void 0 && typeof writer.then === "function") {
              throw new Error(`dispatchSync: instance ${instance.id} returned async result \u2014 use dispatch() instead`);
            }
            flushEffects(instance.context);
            _finishDispatch(instance, writer, results);
          } catch (err) {
            console.error(`[server-reactor] Error in reactor ${instance.id}:`, err);
            results.push(null);
          } finally {
            instance.context.event = null;
            instance.context.response = void 0;
            setCurrentContext(null);
          }
        }
        return results;
      },
      getInstance(id2) {
        return instances.get(id2);
      },
      shutdown() {
        for (const instance of instances.values()) {
          instance.active = false;
          for (const cleanup of instance.context.cleanups) {
            if (cleanup)
              cleanup();
          }
        }
        instances.clear();
      }
    };
    return center;
  }
  function _requestProps(req) {
    const props = Object.create(req);
    props.request = req;
    return props;
  }
  function _resolveRenderMode(opts) {
    const mode = opts?.mode ?? opts?.renderMode ?? RenderMode.Cached;
    return mode === RenderMode.Direct ? RenderMode.Direct : RenderMode.Cached;
  }
  function _finishDispatch(instance, resolved, results) {
    _attachResponse(resolved, instance.context.response);
    _attachRenderMode(resolved, instance.renderMode ?? RenderMode.Cached);
    if (resolved === null || resolved === void 0 || resolved === false) {
      instance.writer = null;
      results.push(null);
      return;
    }
    if (instance.renderMode === RenderMode.Direct) {
      instance.writer = null;
      results.push(resolved);
      return;
    }
    if (resolved && typeof resolved === "object" && resolved._isApi === true) {
      instance.writer = null;
      results.push(resolved);
      return;
    }
    const ctx = {};
    instance.context.dirty = false;
    if (instance.writer !== null) {
      const resolvedWriter = resolved;
      const oldWriter = instance.writer;
      const rootKs = resolvedWriter._kindSym;
      const oldRootKs = oldWriter._kindSym;
      if (rootKs === oldRootKs) {
        reconcileWriter(resolvedWriter, oldWriter);
        if (resolvedWriter._dirty) {
          rebuildDirtyCache(resolvedWriter, ctx);
        }
      } else {
        buildMergedCache(resolvedWriter, ctx);
      }
    } else {
      buildMergedCache(resolved, ctx);
    }
    instance.writer = resolved;
    results.push(resolved);
  }
  function _attachResponse(writer, response) {
    if (!writer || typeof writer !== "object" || !response)
      return;
    writer._response = {
      ...response,
      headers: { ...response.headers || {} }
    };
  }
  function _attachRenderMode(writer, renderMode) {
    if (!writer || typeof writer !== "object")
      return;
    writer._renderMode = renderMode;
    writer._isDirect = renderMode === RenderMode.Direct;
  }

  // ../../server-reactor/dist/reactor-core.js
  var ReactorCore = {
    createReactorCenter,
    deleteSubSession,
    useEvent,
    useRequest,
    setCurrentContext,
    flushEffects,
    runOnSession,
    useSession,
    useSessionTree,
    useResponse,
    useState,
    useReducer,
    createContext,
    useContext,
    useRef,
    useMutableState,
    useValue,
    useSessionValue,
    useTrigger,
    useRefresher,
    ofvalue,
    ofprop,
    useQueryValue,
    useQueryObject,
    useTriggerQueryValue,
    useTriggerQueryPatch,
    useClientValue,
    useClientState,
    useCookieValue,
    useTriggerCookieValue,
    useEffect,
    useLayoutEffect,
    useInsertionEffect,
    useImperativeHandle,
    useMemo,
    useCallback,
    useId,
    useDeferredValue,
    useTransition,
    useDebugValue,
    useSyncExternalStore,
    useChannelLease,
    useBidirectionalChannelLease,
    ChannelLeaseRegistry,
    getChannelLeaseRegistry,
    deleteChannelLeaseRegistry,
    useConditional,
    useInjected,
    useTransport,
    useSimpleRequest,
    useRendererInfo,
    island,
    useServerEventHandler,
    useServerFunction,
    useCrossSessionEventHandler,
    useParameterizedEventHandler,
    memo,
    jsx,
    jsxFrag,
    jsxs,
    Fragment,
    seq,
    textWriter,
    htmlEle,
    executeWriterAsync,
    executeToString,
    executeWriter,
    escapeHtml,
    renderAttrs,
    isCacheable,
    reconcileWriter,
    rebuildDirtyCache,
    SeqWriter,
    TextWriter,
    StreamWriter,
    HtmlEleWriter,
    SessionWriter,
    ProviderWriter,
    AutowireWriter,
    EdgeWriter,
    DynamicWriter,
    IslandWriter,
    StaticWriter,
    sym,
    symStr,
    globMatch
  };
  globalThis.ReactorCore = ReactorCore;
  var reactor_core_default = ReactorCore;
  return __toCommonJS(reactor_core_exports);
})();
