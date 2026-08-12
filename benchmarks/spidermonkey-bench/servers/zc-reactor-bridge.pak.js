var ZcReactorBridge = (() => {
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

  // src/zc-reactor-bridge.ts
  var zc_reactor_bridge_exports = {};
  __export(zc_reactor_bridge_exports, {
    default: () => zc_reactor_bridge_default,
    dispatchComponent: () => dispatchComponent,
    dispatchComponentAsync: () => dispatchComponentAsync,
    dispatchReactor: () => dispatchReactor,
    reactorBatchDispatch: () => reactorBatchDispatch,
    registerHtmlRoute: () => registerHtmlRoute,
    registerRoute: () => registerRoute,
    routes: () => routes
  });
  var RC = globalThis.ReactorCore?.default ?? globalThis.ReactorCore;
  if (!RC) throw new Error("reactor-core must be loaded before zc-reactor-bridge");
  var { setCurrentContext, flushEffects, executeToString, executeWriterAsync } = RC;
  var hostReadRequest = globalThis.readRequest ?? globalThis.__hostReadReq;
  var hostWriteResponse = globalThis.writeResponse ?? globalThis.__hostWriteResp;
  var hostGetReqBuf = globalThis.getReqBuf ?? globalThis.__hostGetReqBuf;
  var hostGetRespBuf = globalThis.getRespBuf ?? globalThis.__hostGetRespBuf;
  if (!hostReadRequest) throw new Error("SpiderMonkey host readRequest bridge is missing");
  if (!hostWriteResponse) throw new Error("SpiderMonkey host writeResponse bridge is missing");
  if (!hostGetReqBuf) throw new Error("SpiderMonkey host getReqBuf bridge is missing");
  if (!hostGetRespBuf) throw new Error("SpiderMonkey host getRespBuf bridge is missing");
  globalThis.readRequest = hostReadRequest;
  globalThis.writeResponse = hostWriteResponse;
  globalThis.getReqBuf = hostGetReqBuf;
  globalThis.getRespBuf = hostGetRespBuf;
  var routes = [];
  function registerRoute(path, component, isHtml = false) {
    routes.push({ path, component, isHtml });
    __hostRegisterRoute(path, component.name || "anon");
  }
  function registerHtmlRoute(path, component) {
    registerRoute(path, component, true);
  }
  function writeOutput(output, isHtml) {
    let contentType = isHtml ? "text/html; charset=utf-8" : "application/json";
    let body;
    if (typeof output === "object" && output.json !== void 0) {
      body = JSON.stringify(output.json);
      contentType = "application/json";
    } else {
      body = String(output);
    }
    hostWriteResponse({ status: 200, contentType, body, headers: {} });
  }
  function dispatchComponent(component, isHtml, request = hostReadRequest()) {
    const ctx = {
      event: { type: "request:http", timestamp: Date.now(), source: "zc", data: request },
      hookIndex: 0,
      stateSlots: [],
      effects: [],
      cleanups: [],
      memos: /* @__PURE__ */ new Map(),
      refs: /* @__PURE__ */ new Map(),
      providers: [],
      dirty: false
    };
    setCurrentContext(ctx);
    try {
      const writer = component({ request });
      const output = writer && typeof writer === "object" && writer.json !== void 0 ? writer : executeToString(writer);
      flushEffects(ctx);
      writeOutput(output, isHtml);
    } finally {
      setCurrentContext(null);
    }
  }
  async function dispatchComponentAsync(component, isHtml, request = hostReadRequest()) {
    const ctx = {
      event: { type: "request:http", timestamp: Date.now(), source: "zc", data: request },
      hookIndex: 0,
      stateSlots: [],
      effects: [],
      cleanups: [],
      memos: /* @__PURE__ */ new Map(),
      refs: /* @__PURE__ */ new Map(),
      providers: [],
      dirty: false
    };
    setCurrentContext(ctx);
    try {
      const writer = await component({ request });
      const output = writer && typeof writer === "object" && writer.json !== void 0 ? writer : executeToString(writer);
      flushEffects(ctx);
      writeOutput(output, isHtml);
    } finally {
      setCurrentContext(null);
    }
  }
  function dispatchReactor(request, isHtml) {
    const route = routes.find((r) => r.path === request.path || matchPath(r.path, request.path, request));
    if (!route) {
      hostWriteResponse({ status: 404, contentType: "application/json", body: JSON.stringify({ error: "Not found" }), headers: {} });
      return;
    }
    dispatchComponent(route.component, isHtml, request);
  }
  function matchPath(pattern, path, request) {
    if (pattern === path) return true;
    const patParts = pattern.split("/").filter(Boolean);
    const pathParts = path.split("/").filter(Boolean);
    if (patParts.length !== pathParts.length) return false;
    const params = {};
    for (let i = 0; i < patParts.length; i++) {
      if (patParts[i].startsWith(":")) {
        params[patParts[i].slice(1)] = pathParts[i];
      } else if (patParts[i] !== pathParts[i]) {
        return false;
      }
    }
    request.params = params;
    return true;
  }
  var _batchReqDv = null;
  var _batchReqView8 = null;
  var _batchRespDv = null;
  function reactorBatchDispatch() {
    const reqBuf = hostGetReqBuf();
    const respBuf = hostGetRespBuf();
    if (!_batchReqDv || _batchReqDv.buffer !== reqBuf) {
      _batchReqDv = new DataView(reqBuf);
      _batchReqView8 = new Uint8Array(reqBuf);
    }
    if (!_batchRespDv || _batchRespDv.buffer !== respBuf) {
      _batchRespDv = new DataView(respBuf);
    }
    const reqDv = _batchReqDv;
    const respDv = _batchRespDv;
    const count = reqDv.getUint32(0, true);
    const totalBytes = reqDv.getUint32(4, true);
    const entryMeta = [];
    let reqP = 8;
    for (let i = 0; i < count; i++) {
      if (reqP + 4 > 8 + totalBytes) break;
      const entryLen = reqDv.getUint32(reqP, true);
      const entryStart = reqP + 4;
      const fnLen = reqDv.getUint8(entryStart);
      let fnName = "";
      const fnOff = entryStart + 1;
      for (let j = 0; j < fnLen; j++) fnName += String.fromCharCode(_batchReqView8[fnOff + j]);
      const reqDataOff = fnOff + fnLen;
      entryMeta.push({ fnName, reqDataOff });
      reqP = entryStart + entryLen;
    }
    let rp = 8;
    let processed = 0;
    for (let i = 0; i < entryMeta.length; i++) {
      const meta = entryMeta[i];
      const reqObj = __hostReadReqAt(meta.reqDataOff);
      const ctx = {
        event: { type: "request:http", timestamp: Date.now(), source: "zc-batch", data: reqObj },
        hookIndex: 0,
        stateSlots: [],
        effects: [],
        cleanups: [],
        memos: /* @__PURE__ */ new Map(),
        refs: /* @__PURE__ */ new Map(),
        providers: [],
        dirty: false
      };
      setCurrentContext(ctx);
      try {
        const route = routes.find((r) => r.path === reqObj.path || matchPath(r.path, reqObj.path, reqObj));
        if (route) {
          const writer = route.component({ request: reqObj });
          const output = writer && typeof writer === "object" && writer.json !== void 0 ? writer : executeToString(writer);
          flushEffects(ctx);
          let contentType = route.isHtml ? "text/html; charset=utf-8" : "application/json";
          let body;
          if (typeof output === "object" && output.json !== void 0) {
            body = JSON.stringify(output.json);
            contentType = "application/json";
          } else {
            body = String(output);
          }
          const currentRp = rp + 4;
          const written = __hostWriteRespAt(currentRp, {
            status: 200,
            contentType,
            body,
            headers: {}
          });
          respDv.setUint32(rp, written, true);
          rp += 4 + written;
          processed++;
        }
      } finally {
        setCurrentContext(null);
      }
    }
    respDv.setUint32(0, processed, true);
    respDv.setUint32(4, rp - 8, true);
    __hostSetRespLen(rp);
  }
  var bridge = {
    registerRoute,
    registerHtmlRoute,
    dispatchComponent,
    dispatchComponentAsync,
    dispatchReactor,
    reactorBatchDispatch,
    routes
  };
  globalThis.ZcReactorBridge = bridge;
  console.log("zc-reactor-bridge loaded \u2014 ReactorCore + SAB zero-copy dispatch");
  var zc_reactor_bridge_default = bridge;
  return __toCommonJS(zc_reactor_bridge_exports);
})();
