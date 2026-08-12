export const SIDECAR_RUNTIME_JS = `
function __rc_q(u,p){
  if(!p)return u;
  return u+(u.indexOf('?')===-1?'?':'&')+p
}
function __rc_node(p){
  return document.querySelector('[data-partial="'+p+'"],[data-island="'+p+'"]')
}
function __rc_scope(){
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
  if(__rc_state.lastPartial&&__rc_node(__rc_state.lastPartial))return __rc_state.lastPartial;
  // Fallback: scan DOM for partials when mapping is empty (initial page load).
  // If only one partial exists on the page, use it. If multiple, try to match
  // by query-key prefix (e.g. "users_page" → partial containing "users").
  var nodes=document.querySelectorAll('[data-partial]');
  if(nodes.length===1)return nodes[0].getAttribute('data-partial');
  if(nodes.length>1){
    for(var j=0;j<keys.length;j++){
      var prefix=keys[j].split('_')[0];
      for(var n=0;n<nodes.length;n++){
        var pp=nodes[n].getAttribute('data-partial')||'';
        if(pp.indexOf(prefix)>=0)return pp
      }
    }
  }
  return null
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
  var t=window.event&&window.event.currentTarget,td,th,pt,started=Date.now(),wasLoadingText=false;
  if(t&&t.setAttribute){
    td=t.disabled;
    th=t.innerHTML;
    t.setAttribute('data-reactor-loading','true');
    t.setAttribute('aria-busy','true');
    if((t.tagName==='BUTTON'||t.getAttribute('role')==='button')&&t.textContent){
      t.textContent=t.getAttribute('data-reactor-loading-text')||'Loading...';
      wasLoadingText=true
    }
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
        // Only restore innerHTML when we actually replaced the element's text
        // with "Loading..." — otherwise (e.g. form submit where the event
        // target is the island root <form>) the restore would revert the
        // freshly merged island content.
        if(wasLoadingText&&th!==undefined)t.innerHTML=th;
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
__rc.patch=function(patch,partial){
  var url=new URL(location.href);
  for(var k in patch){
    var v=patch[k];
    if(v===null||v===undefined)url.searchParams.delete(k);
    else url.searchParams.set(k,String(v))
  }
  var ns=url.search;
  var keys=__rc_changed(__rc_state.lastSearch,ns);
  __rc_state.lastSearch=ns;
  history.pushState(null,'',url.href);
  var p=partial||__rc_pick(keys);
  if(!p)return;
  var h={'X-Reactor-Partial':p,'X-Reactor-Route':location.pathname};
  var cv=__rc_client_values();
  if(cv)h['X-Reactor-Client-Values']=cv;
  fetch(__rc_q(p,ns.slice(1)),{headers:h})
    .then(function(r){return r.text()})
    .then(function(html){__rc_apply_html(__rc_node(p),{__html:html,__mode:__rc_state.modes[p]||__rc_state.lastMode||'patch'})})
    .catch(function(e){console.error('__rc.patch error:',e)})
};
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
`
