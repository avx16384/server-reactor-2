/**
 * reactor-mozjs-stdlib.pak.js — SpiderMonkey runtime bundle.
 * Auto-generated from src/ via core-ast-ts — do not edit manually.
 * Provides: Task, Convert, IO, BinaryWriter, timers, EventBus, Node.js compat
 */

// ── runtime/index ─────────────────────────────────────────────────────

/**
 * Runtime detection and low-level host bindings.
 *
 * Detects the execution environment:
 *   - spidermonkey: Running inside reactor-sm SpiderMonkey engine
 *   - node: Running in Node.js (for testing/bundling)
 *   - browser: Running in a browser (limited)
 *   - unknown: Fallback
 *
 * Provides normalized access to host async calls, timers, and module loading.
 */
let _runtime = null;
function detectRuntime() {
    var _a;
    if (_runtime)
        return _runtime;
    // SpiderMonkey reactor runtime provides these globals
    if (typeof __hostAsync === 'function') {
        _runtime = 'spidermonkey';
        return 'spidermonkey';
    }
    if (typeof process !== 'undefined' && ((_a = process.versions) === null || _a === void 0 ? void 0 : _a.node)) {
        _runtime = 'node';
        return 'node';
    }
    if (typeof window !== 'undefined' || typeof self !== 'undefined') {
        _runtime = 'browser';
        return 'browser';
    }
    _runtime = 'unknown';
    return 'unknown';
}
// ── Host async call abstraction ────────────────────────────────────────
/**
 * Call a host async operation. Returns a Promise that resolves when the host completes.
 *
 * In SpiderMonkey: calls __hostAsync(op, payload) which returns a native Promise.
 * In Node.js: falls back to a shim (for testing).
 */
function hostAsync(op, payload) {
    const rt = detectRuntime();
    if (rt === 'spidermonkey') {
        // __hostAsync is a native function that returns a JS Promise
        return __hostAsync(op, payload);
    }
    if (rt === 'node') {
        // Node.js shim — delegate to actual Node APIs
        return nodeAsyncShim(op, payload);
    }
    // Fallback: reject
    return Promise.reject(new Error(`hostAsync not available in ${rt} runtime`));
}
// ── Timer host calls ───────────────────────────────────────────────────
/**
 * Set a timeout via host. Returns timer ID.
 */
function hostSetTimeout(delayMs) {
    return hostAsync('setTimeout', String(delayMs));
}
/**
 * Set an interval via host. Returns timer ID.
 */
function hostSetInterval(delayMs) {
    return hostAsync('setInterval', String(delayMs));
}
/**
 * Clear a timer via host.
 */
function hostClearTimer(timerId) {
    return hostAsync('clearTimeout', String(timerId));
}
// ── Module loading ─────────────────────────────────────────────────────
/**
 * Load a module. In SpiderMonkey, uses __hostRequire.
 * In Node, uses dynamic import or require.
 */
function hostRequire(moduleId) {
    const rt = detectRuntime();
    if (rt === 'spidermonkey' && typeof __hostRequire === 'function') {
        return __hostRequire(moduleId);
    }
    if (rt === 'node') {
        try {
            return require(moduleId);
        }
        catch {
            // ESM fallback — return undefined, caller should use import()
            return undefined;
        }
    }
    return undefined;
}
// ── Node.js async shim ──────────────────────────────────────────────────
function nodeAsyncShim(op, payload) {
    switch (op) {
        case 'setTimeout': {
            const delay = parseInt(payload, 10);
            return new Promise((resolve) => {
                setTimeout(() => resolve('ok'), delay);
            });
        }
        case 'delay': {
            const delay = parseInt(payload, 10);
            return new Promise((resolve) => {
                setTimeout(() => resolve('ok'), delay);
            });
        }
        case 'setInterval': {
            const delay = parseInt(payload, 10);
            return new Promise((resolve) => {
                const id = setInterval(() => resolve(String(id)), delay);
            });
        }
        case 'clearTimeout':
        case 'clearInterval': {
            const id = parseInt(payload, 10);
            clearTimeout(id);
            return Promise.resolve('ok');
        }
        case 'readFile': {
            const { path } = JSON.parse(payload);
            const fs = require('fs');
            return new Promise((resolve, reject) => {
                fs.readFile(path, 'utf-8', (err, data) => {
                    if (err)
                        reject(err.message);
                    else
                        resolve(data);
                });
            });
        }
        case 'readFileBytes': {
            const { path } = JSON.parse(payload);
            const fs = require('fs');
            return fs.promises.readFile(path).then((data) => Buffer.from(data).toString('base64'));
        }
        case 'fileExists': {
            const { path } = JSON.parse(payload);
            const fs = require('fs');
            return Promise.resolve(fs.existsSync(path) && fs.statSync(path).isFile() ? 'true' : 'false');
        }
        case 'deleteFile': {
            const { path } = JSON.parse(payload);
            const fs = require('fs');
            return fs.promises.rm(path, { force: true }).then(() => 'ok');
        }
        case 'copyFile': {
            const { src, dest } = JSON.parse(payload);
            const fs = require('fs');
            return fs.promises.copyFile(src, dest).then(() => 'ok');
        }
        case 'moveFile': {
            const { src, dest } = JSON.parse(payload);
            const fs = require('fs');
            return fs.promises.rename(src, dest).then(() => 'ok');
        }
        case 'writeFile': {
            const { path, content } = JSON.parse(payload);
            const fs = require('fs');
            return new Promise((resolve, reject) => {
                fs.writeFile(path, content, 'utf-8', (err) => {
                    if (err)
                        reject(err.message);
                    else
                        resolve('ok');
                });
            });
        }
        case 'writeFileBytes': {
            const { path, base64 } = JSON.parse(payload);
            const fs = require('fs');
            return fs.promises.writeFile(path, Buffer.from(base64, 'base64')).then(() => 'ok');
        }
        case 'createDirectory': {
            const { path } = JSON.parse(payload);
            const fs = require('fs');
            return fs.promises.mkdir(path, { recursive: true }).then(() => 'ok');
        }
        case 'directoryExists': {
            const { path } = JSON.parse(payload);
            const fs = require('fs');
            return Promise.resolve(fs.existsSync(path) && fs.statSync(path).isDirectory() ? 'true' : 'false');
        }
        case 'statPath': {
            const { path } = JSON.parse(payload);
            const fs = require('fs');
            if (!fs.existsSync(path)) {
                return Promise.resolve(JSON.stringify({ exists: false, isFile: false, isDirectory: false, size: 0, modifiedMs: 0 }));
            }
            const stat = fs.statSync(path);
            return Promise.resolve(JSON.stringify({
                exists: true,
                isFile: stat.isFile(),
                isDirectory: stat.isDirectory(),
                size: stat.size,
                modifiedMs: stat.mtimeMs,
            }));
        }
        case 'pathCanonicalize': {
            const { path } = JSON.parse(payload);
            const fs = require('fs');
            return fs.promises.realpath(path);
        }
        case 'readDirectory': {
            const { path } = JSON.parse(payload);
            const fs = require('fs');
            return fs.promises.readdir(path).then((names) => JSON.stringify(names));
        }
        case 'deleteDirectory': {
            const { path, recursive } = JSON.parse(payload);
            const fs = require('fs');
            return fs.promises.rm(path, { recursive: !!recursive, force: true }).then(() => 'ok');
        }
        case 'getcwd': {
            return Promise.resolve(process.cwd());
        }
        case 'getenv': {
            const parsed = payload ? JSON.parse(payload) : {};
            const name = typeof parsed === 'string' ? parsed : parsed.name;
            return Promise.resolve(process.env[name] || '');
        }
        case 'processorCount': {
            const os = require('os');
            return Promise.resolve(String(os.cpus().length || 1));
        }
        case 'processId': {
            return Promise.resolve(String(process.pid));
        }
        case 'randomBytes': {
            const parsed = payload ? JSON.parse(payload) : {};
            const count = Number(typeof parsed === 'string' ? parsed : parsed.count) || 0;
            const crypto = require('crypto');
            return Promise.resolve(crypto.randomBytes(Math.min(Math.max(count, 0), 1024 * 1024)).toString('base64'));
        }
        case 'sha256': {
            const crypto = require('crypto');
            return Promise.resolve(crypto.createHash('sha256').update(cryptoPayloadBuffer(payload)).digest('hex'));
        }
        case 'sha512': {
            const crypto = require('crypto');
            return Promise.resolve(crypto.createHash('sha512').update(cryptoPayloadBuffer(payload)).digest('hex'));
        }
        case 'hmacSha256': {
            const { key, data, keyEncoding, dataEncoding } = JSON.parse(payload);
            const crypto = require('crypto');
            const keyBytes = keyEncoding === 'base64' ? Buffer.from(key, 'base64') : Buffer.from(key);
            const dataBytes = dataEncoding === 'base64' ? Buffer.from(data, 'base64') : Buffer.from(data);
            return Promise.resolve(crypto.createHmac('sha256', keyBytes).update(dataBytes).digest('hex'));
        }
        case 'fetch': {
            const { url } = JSON.parse(payload);
            return fetch(url).then(r => r.text()).catch(e => Promise.reject(e.message));
        }
        case 'postMessage': {
            // No-op in Node — inter-thread messaging is SpiderMonkey-specific
            return Promise.resolve('ok');
        }
        default:
            return Promise.reject(`Unknown async op: ${op}`);
    }
}
function cryptoPayloadBuffer(payload) {
    try {
        const parsed = JSON.parse(payload);
        if ((parsed === null || parsed === void 0 ? void 0 : parsed.encoding) === 'base64' && typeof parsed.data === 'string') {
            return Buffer.from(parsed.data, 'base64');
        }
    }
    catch {
        // Plain string payload.
    }
    return payload;
}
//# sourceMappingURL=index.js.map

// ── index ─────────────────────────────────────────────────────

/**
 * reactor-mozjs-stdlib — C#-like standard library for SpiderMonkey reactor runtime.
 *
 * Provides:
 *   - Task / TaskCompletionSource (async/await pattern, like C# System.Threading.Tasks)
 *   - Convert (type conversion utilities, like C# System.Convert)
 *   - IO (file/network I/O via host async, like C# System.IO)
 *   - BinaryWriter / BinaryReader (binary protocol helpers, like C# System.IO.BinaryWriter)
 *   - setTimeout / setInterval / clearTimeout / clearInterval (timer API)
 *   - EventBus / Observable (inter-thread communication)
 *   - Worker (cross-thread postMessage/onMessage)
 *
 * All async operations use hostAsync() → native Promise under the hood.
 * Works in SpiderMonkey (native __hostAsync) and Node.js (shim).
 */

// Re-export runtime utilities

// ── Timer API ──────────────────────────────────────────────────────────
let _nextTimerId = 1;
const _timers = {};
/**
 * Set a timeout. Returns timer ID for use with clearTimeout.
 */
function setTimeout(callback, delayMs) {
    const id = _nextTimerId++;
    _timers[id] = true;
    hostAsync('setTimeout', String(delayMs)).then(() => {
        if (_timers[id])
            callback();
        delete _timers[id];
    });
    return id;
}
/**
 * Set an interval. Returns timer ID for use with clearInterval.
 * The callback fires on each interval tick.
 */
function setInterval(callback, delayMs) {
    const id = _nextTimerId++;
    _timers[id] = true;
    function arm() {
        hostAsync('setInterval', String(delayMs)).then(() => {
            if (!_timers[id])
                return;
            callback();
            if (_timers[id])
                arm(); // re-arm for next tick
        });
    }
    arm();
    return id;
}
/**
 * Clear a timeout.
 */
function clearTimeout(id) {
    delete _timers[id];
    hostAsync('clearTimeout', String(id));
}
/**
 * Clear an interval.
 */
function clearInterval(id) {
    delete _timers[id];
    hostAsync('clearInterval', String(id));
}
// ── Task / TaskCompletionSource ─────────────────────────────────────────
/**
 * TaskCompletionSource — like C# TaskCompletionSource<T>.
 * Create one, hand out the Task (Promise), resolve/reject it later.
 */
class TaskCompletionSource {
    constructor() {
        this._state = 'pending';
        this._promise = new Promise((resolve, reject) => {
            this._resolve = resolve;
            this._reject = reject;
        });
    }
    get task() { return this._promise; }
    get state() { return this._state; }
    get result() { return this._result; }
    get error() { return this._error; }
    setResult(value) {
        if (this._state !== 'pending')
            return;
        this._state = 'resolved';
        this._result = value;
        this._resolve(value);
    }
    setError(error) {
        if (this._state !== 'pending')
            return;
        this._state = 'rejected';
        this._error = error;
        this._reject(error);
    }
}
/**
 * Task — static helpers like C# System.Threading.Tasks.Task
 */
const Task = {
    /** Return a completed task with the given value */
    completed(value) {
        const tcs = new TaskCompletionSource();
        tcs.setResult(value);
        return tcs.task;
    },
    /** Create a task from an existing Promise */
    fromPromise(promise) {
        return promise;
    },
    /** Delay for ms milliseconds (like C# Task.Delay) */
    delay(ms) {
        return hostAsync('delay', String(Math.max(0, Math.trunc(ms)))).then(() => undefined);
    },
    /** Run a function asynchronously (like C# Task.Run) */
    run(fn) {
        return new Promise((resolve, reject) => {
            try {
                const result = fn();
                if (result && typeof result.then === 'function') {
                    result.then(resolve, reject);
                }
                else {
                    resolve(result);
                }
            }
            catch (e) {
                reject(e);
            }
        });
    },
    /** Wait for all tasks to complete (like C# Task.WhenAll) */
    whenAll(tasks) {
        return Promise.all(tasks);
    },
    /** Wait for any task to complete (like C# Task.WhenAny) */
    whenAny(tasks) {
        return Promise.race(tasks);
    },
};
// ── Convert ────────────────────────────────────────────────────────────
/**
 * Convert — type conversion utilities like C# System.Convert
 */
const Convert = {
    toInt32: (v) => v | 0,
    toUInt32: (v) => v >>> 0,
    toInt64: (v) => Math.trunc(Number(v)),
    toDouble: (v) => Number(v),
    toBoolean: (v) => Boolean(v),
    toString: (v) => String(v),
    toBase64: (str) => {
        const bytes = [];
        for (let i = 0; i < str.length; i++) {
            const c = str.charCodeAt(i);
            bytes.push((c >> 8) & 0xFF, c & 0xFF);
        }
        return _base64Encode(bytes);
    },
    fromBase64: (b64) => {
        const bytes = _base64Decode(b64);
        let str = '';
        for (let i = 0; i < bytes.length; i += 2) {
            str += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
        }
        return str;
    },
    toHex: (n) => (n >>> 0).toString(16).toUpperCase(),
    fromHex: (h) => parseInt(h, 16),
    changeType: (v, typeName) => {
        switch (typeName) {
            case 'int32': return Convert.toInt32(v);
            case 'double': return Convert.toDouble(v);
            case 'boolean': return Convert.toBoolean(v);
            case 'string': return Convert.toString(v);
            default: return v;
        }
    },
};
// ── Base64 helpers ─────────────────────────────────────────────────────
const _b64Chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function _base64Encode(bytes) {
    let r = '';
    for (let i = 0; i < bytes.length; i += 3) {
        const b0 = bytes[i], b1 = bytes[i + 1] || 0, b2 = bytes[i + 2] || 0;
        r += _b64Chars[(b0 >> 2) & 0x3F];
        r += _b64Chars[((b0 << 4) | (b1 >> 4)) & 0x3F];
        r += (i + 1 < bytes.length) ? _b64Chars[((b1 << 2) | (b2 >> 6)) & 0x3F] : '=';
        r += (i + 2 < bytes.length) ? _b64Chars[b2 & 0x3F] : '=';
    }
    return r;
}
function _base64Decode(s) {
    const lookup = {};
    for (let i = 0; i < 64; i++)
        lookup[_b64Chars[i]] = i;
    const bytes = [];
    for (let j = 0; j < s.length; j += 4) {
        const a = lookup[s[j]] || 0, b = lookup[s[j + 1]] || 0;
        const c = s[j + 2] === '=' ? 0 : (lookup[s[j + 2]] || 0);
        const d = s[j + 3] === '=' ? 0 : (lookup[s[j + 3]] || 0);
        bytes.push((a << 2) | (b >> 4));
        if (s[j + 2] !== '=')
            bytes.push(((b << 4) | (c >> 2)) & 0xFF);
        if (s[j + 3] !== '=')
            bytes.push(((c << 6) | d) & 0xFF);
    }
    return bytes;
}
function parseFileSystemInfo(json) {
    const info = JSON.parse(json || '{}');
    return {
        exists: !!info.exists,
        isFile: !!info.isFile,
        isDirectory: !!info.isDirectory,
        size: Number(info.size) || 0,
        modifiedMs: Number(info.modifiedMs) || 0,
        error: typeof info.error === 'string' ? info.error : undefined,
    };
}
function bytesToBase64(bytes) {
    return _base64Encode(Array.from(bytes));
}
function base64ToBytes(base64) {
    return new Uint8Array(_base64Decode(base64));
}
/**
 * IO — file/network I/O like C# System.IO
 */
const IO = {
    /** Fetch a URL and return the response body */
    fetch: (url) => {
        return hostAsync('fetch', JSON.stringify({ url }));
    },
    /** Read entire file as text (like C# File.ReadAllText) */
    readAllText: (path) => {
        return hostAsync('readFile', JSON.stringify({ path, encoding: 'utf-8' }));
    },
    /** Write text to file (like C# File.WriteAllText) */
    writeAllText: (path, content) => {
        return hostAsync('writeFile', JSON.stringify({ path, content, encoding: 'utf-8' }));
    },
    File: {
        exists(path) {
            return hostAsync('fileExists', JSON.stringify({ path })).then(v => v === 'true');
        },
        getInfo(path) {
            return hostAsync('statPath', JSON.stringify({ path })).then(parseFileSystemInfo);
        },
        readAllText(path) {
            return IO.readAllText(path);
        },
        readAllBytes(path) {
            return hostAsync('readFileBytes', JSON.stringify({ path })).then(base64ToBytes);
        },
        writeAllText(path, content) {
            return IO.writeAllText(path, content);
        },
        writeAllBytes(path, data) {
            return hostAsync('writeFileBytes', JSON.stringify({ path, base64: bytesToBase64(data) }));
        },
        delete(path) {
            return hostAsync('deleteFile', JSON.stringify({ path }));
        },
        copy(src, dest) {
            return hostAsync('copyFile', JSON.stringify({ src, dest }));
        },
        move(src, dest) {
            return hostAsync('moveFile', JSON.stringify({ src, dest }));
        },
    },
    Directory: {
        exists(path) {
            return hostAsync('directoryExists', JSON.stringify({ path })).then(v => v === 'true');
        },
        getInfo(path) {
            return hostAsync('statPath', JSON.stringify({ path })).then(parseFileSystemInfo);
        },
        createDirectory(path) {
            return hostAsync('createDirectory', JSON.stringify({ path }));
        },
        delete(path, recursive = false) {
            return hostAsync('deleteDirectory', JSON.stringify({ path, recursive: String(recursive) }));
        },
        getFiles(path) {
            return hostAsync('readDirectory', JSON.stringify({ path })).then(json => JSON.parse(json));
        },
        getDirectories(path) {
            return IO.Directory.getFiles(path);
        },
    },
    Path: {
        combine(...parts) {
            return parts.filter(Boolean).join('/').replace(/\/+/g, '/');
        },
        getFileName(path) {
            const idx = path.lastIndexOf('/');
            return idx >= 0 ? path.slice(idx + 1) : path;
        },
        getDirectoryName(path) {
            const idx = path.lastIndexOf('/');
            if (idx < 0)
                return '';
            if (idx === 0)
                return '/';
            return path.slice(0, idx);
        },
        getExtension(path) {
            const name = IO.Path.getFileName(path);
            const idx = name.lastIndexOf('.');
            return idx >= 0 ? name.slice(idx) : '';
        },
        changeExtension(path, ext) {
            const normalized = ext && !ext.startsWith('.') ? `.${ext}` : ext;
            const current = IO.Path.getExtension(path);
            return current ? path.slice(0, -current.length) + normalized : path + normalized;
        },
        getFullPath(path) {
            return hostAsync('pathCanonicalize', JSON.stringify({ path }));
        },
    },
    HttpClient: {
        getString(url) {
            return IO.fetch(url);
        },
        postJson(url, data) {
            return hostAsync('fetch', JSON.stringify({ url, method: 'POST', body: JSON.stringify(data) }));
        },
    },
};
const File = IO.File;
const Directory = IO.Directory;
const Path = IO.Path;
const HttpClient = IO.HttpClient;
// ── BinaryWriter ────────────────────────────────────────────────────────
/**
 * BinaryWriter — write binary data in little-endian format.
 * Like C# System.IO.BinaryWriter.
 */
class BinaryWriter {
    constructor() {
        this._buf = [];
    }
    writeByte(v) { this._buf.push(v & 0xFF); }
    writeInt8(v) { this._buf.push(v & 0xFF); }
    writeUInt8(v) { this._buf.push(v & 0xFF); }
    writeInt16LE(v) {
        this._buf.push(v & 0xFF, (v >> 8) & 0xFF);
    }
    writeUInt16LE(v) {
        this._buf.push(v & 0xFF, (v >> 8) & 0xFF);
    }
    writeInt32LE(v) {
        this._buf.push(v & 0xFF, (v >> 8) & 0xFF, (v >> 16) & 0xFF, (v >> 24) & 0xFF);
    }
    writeUInt32LE(v) {
        this._buf.push(v & 0xFF, (v >> 8) & 0xFF, (v >> 16) & 0xFF, (v >>> 24) & 0xFF);
    }
    writeFloat64LE(v) {
        const buf = new ArrayBuffer(8);
        new Float64Array(buf)[0] = v;
        const bytes = new Uint8Array(buf);
        for (let i = 0; i < 8; i++)
            this._buf.push(bytes[i]);
    }
    writeString(str) {
        const encoded = [];
        for (let i = 0; i < str.length; i++) {
            const c = str.charCodeAt(i);
            if (c < 0x80)
                encoded.push(c);
            else if (c < 0x800)
                encoded.push(0xC0 | (c >> 6), 0x80 | (c & 0x3F));
            else
                encoded.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 0x3F), 0x80 | (c & 0x3F));
        }
        this.writeUInt32LE(encoded.length);
        for (const b of encoded)
            this._buf.push(b);
    }
    writeBytes(arr) {
        for (let i = 0; i < arr.length; i++)
            this._buf.push(arr[i] & 0xFF);
    }
    toArray() { return this._buf.slice(); }
    toUint8Array() { return new Uint8Array(this._buf); }
    getBuffer() {
        const ab = new ArrayBuffer(this._buf.length);
        const view = new Uint8Array(ab);
        for (let i = 0; i < this._buf.length; i++)
            view[i] = this._buf[i];
        return ab;
    }
}
// ── BinaryReader ────────────────────────────────────────────────────────
/**
 * BinaryReader — read binary data in little-endian format.
 * Like C# System.IO.BinaryReader.
 */
class BinaryReader {
    constructor(buf) {
        if (buf instanceof ArrayBuffer)
            this._view = new Uint8Array(buf);
        else if (buf instanceof Uint8Array)
            this._view = buf;
        else
            this._view = new Uint8Array(buf);
        this._pos = 0;
    }
    get position() { return this._pos; }
    set position(p) { this._pos = p; }
    get remaining() { return this._view.length - this._pos; }
    readByte() { return this._view[this._pos++]; }
    readInt8() { const v = this._view[this._pos++]; return v > 127 ? v - 256 : v; }
    readUInt8() { return this._view[this._pos++]; }
    readInt16LE() {
        const v = this._view[this._pos] | (this._view[this._pos + 1] << 8);
        this._pos += 2;
        return v > 32767 ? v - 65536 : v;
    }
    readUInt16LE() {
        const v = this._view[this._pos] | (this._view[this._pos + 1] << 8);
        this._pos += 2;
        return v >>> 0;
    }
    readInt32LE() {
        const v = this._view[this._pos] | (this._view[this._pos + 1] << 8) |
            (this._view[this._pos + 2] << 16) | (this._view[this._pos + 3] << 24);
        this._pos += 4;
        return v;
    }
    readUInt32LE() {
        const v = this._view[this._pos] | (this._view[this._pos + 1] << 8) |
            (this._view[this._pos + 2] << 16) | (this._view[this._pos + 3] << 24);
        this._pos += 4;
        return v >>> 0;
    }
    readFloat64LE() {
        const ab = new ArrayBuffer(8);
        const u8 = new Uint8Array(ab);
        for (let i = 0; i < 8; i++)
            u8[i] = this._view[this._pos + i];
        this._pos += 8;
        return new Float64Array(ab)[0];
    }
    readString() {
        const len = this.readUInt32LE();
        const bytes = [];
        for (let i = 0; i < len; i++)
            bytes.push(this._view[this._pos++]);
        return _decodeUTF8(bytes);
    }
    readBytes(count) {
        const result = [];
        for (let i = 0; i < count; i++)
            result.push(this._view[this._pos++]);
        return result;
    }
}
function _decodeUTF8(bytes) {
    let str = '';
    for (let i = 0; i < bytes.length;) {
        const b = bytes[i++];
        if (b < 0x80)
            str += String.fromCharCode(b);
        else if (b < 0xE0)
            str += String.fromCharCode(((b & 0x1F) << 6) | (bytes[i++] & 0x3F));
        else
            str += String.fromCharCode(((b & 0x0F) << 12) | ((bytes[i++] & 0x3F) << 6) | (bytes[i++] & 0x3F));
    }
    return str;
}
// ── EventBus (inter-thread) ─────────────────────────────────────────────
const _eventHandlers = {};
/**
 * EventBus — publish/subscribe across worker threads.
 */
const EventBus = {
    on(topic, handler) {
        if (!_eventHandlers[topic])
            _eventHandlers[topic] = [];
        _eventHandlers[topic].push(handler);
    },
    off(topic, handler) {
        if (!_eventHandlers[topic])
            return;
        if (handler) {
            _eventHandlers[topic] = _eventHandlers[topic].filter(h => h !== handler);
        }
        else {
            delete _eventHandlers[topic];
        }
    },
    emit(topic, data) {
        hostAsync('postMessage', JSON.stringify({
            target: 0, topic,
            data: typeof data === 'string' ? data : JSON.stringify(data),
        }));
    },
    emitTo(workerId, topic, data) {
        hostAsync('postMessage', JSON.stringify({
            target: workerId, topic,
            data: typeof data === 'string' ? data : JSON.stringify(data),
        }));
    },
};
/** Internal: called by Rust when inter-thread message arrives */
function __onMessage(msg) {
    const handlers = _eventHandlers[msg.topic];
    if (handlers) {
        let data = msg.data;
        try {
            data = JSON.parse(msg.data);
        }
        catch { /* use raw string */ }
        for (const handler of handlers) {
            try {
                handler({ fromWorker: msg.fromWorker, topic: msg.topic, data });
            }
            catch (e) {
                console.error('EventBus handler error:', e);
            }
        }
    }
}
// ── Observable ──────────────────────────────────────────────────────────
class Observable {
    constructor(subscribeFn) {
        this._observers = [];
        this._subscribe = subscribeFn;
    }
    subscribe(onNext, onError, onComplete) {
        const observer = { onNext, onError: onError || (() => { }), onComplete: onComplete || (() => { }) };
        this._observers.push(observer);
        if (this._subscribe) {
            this._subscribe({
                next: (v) => observer.onNext(v),
                error: (e) => observer.onError(e),
                complete: () => observer.onComplete(),
            });
        }
        return { unsubscribe: () => {
                const idx = this._observers.indexOf(observer);
                if (idx >= 0)
                    this._observers.splice(idx, 1);
            } };
    }
    map(fn) {
        const self = this;
        return new Observable((observer) => {
            self.subscribe((v) => observer.next(fn(v)), (e) => observer.error(e), () => observer.complete());
        });
    }
    filter(fn) {
        const self = this;
        return new Observable((observer) => {
            self.subscribe((v) => { if (fn(v))
                observer.next(v); }, (e) => observer.error(e), () => observer.complete());
        });
    }
    static fromEvent(topic) {
        return new Observable((observer) => {
            EventBus.on(topic, (msg) => observer.next(msg.data));
        });
    }
    static interval(ms) {
        return new Observable((observer) => {
            setInterval(() => observer.next(Date.now()), ms);
        });
    }
}
// ── Worker (cross-thread) ───────────────────────────────────────────────
/**
 * Worker — cross-thread communication utilities.
 */
const Worker = {
    /** Get this worker's ID */
    getId: () => {
        return typeof __workerId !== 'undefined' ? __workerId : 0;
    },
    /** Send a message to another worker */
    postMessage: (targetWorkerId, data) => {
        return hostAsync('postMessage', JSON.stringify({
            target: targetWorkerId,
            topic: 'worker.message',
            data: typeof data === 'string' ? data : JSON.stringify(data),
        }));
    },
    /** Broadcast a message to all workers */
    broadcast: (data) => {
        return Worker.postMessage(0, data);
    },
};
// ── System (C# System namespace) ───────────────────────────────────────

// ── Collections (C# System.Collections.Generic) ───────────────────────

// ── Crypto (C# System.Security.Cryptography) ──────────────────────────

// ── MathEx (C# System.Math + LINQ numeric) ────────────────────────────

//# sourceMappingURL=index.js.map

// ── compat/index ─────────────────────────────────────────────────────

/**
 * Node.js compatibility layer for reactor-mozjs-stdlib.
 *
 * Provides familiar Node.js APIs (fs, path, Buffer, stream, events, util)
 * implemented on top of the C#-like reactor stdlib (IO, hostAsync, etc.).
 *
 * Usage:
 *   import { fs, path, Buffer } from 'reactor-mozjs-stdlib/compat';
 *   // or in SpiderMonkey: const { fs } = require('reactor-mozjs-stdlib/compat');
 *
 * This is NOT a full Node.js implementation — it covers the most common APIs
 * needed by npm packages that we want to run inside the SpiderMonkey runtime.
 */


// ── Buffer ──────────────────────────────────────────────────────────────
class Buffer {
    constructor(sizeOrData) {
        if (typeof sizeOrData === 'number') {
            this._buf = new Uint8Array(sizeOrData);
        }
        else if (sizeOrData instanceof ArrayBuffer) {
            this._buf = new Uint8Array(sizeOrData);
        }
        else {
            this._buf = new Uint8Array(sizeOrData.length);
            for (let i = 0; i < sizeOrData.length; i++)
                this._buf[i] = sizeOrData[i] & 0xFF;
        }
    }
    get length() { return this._buf.length; }
    get byteLength() { return this._buf.byteLength; }
    get buffer() { return this._buf.buffer; }
    get byteOffset() { return this._buf.byteOffset; }
    static alloc(size) {
        return new Buffer(size);
    }
    static from(data, encoding) {
        if (typeof data === 'string') {
            const enc = encoding || 'utf-8';
            if (enc === 'utf-8' || enc === 'utf8') {
                const bytes = [];
                for (let i = 0; i < data.length; i++) {
                    const c = data.charCodeAt(i);
                    if (c < 0x80)
                        bytes.push(c);
                    else if (c < 0x800)
                        bytes.push(0xC0 | (c >> 6), 0x80 | (c & 0x3F));
                    else
                        bytes.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 0x3F), 0x80 | (c & 0x3F));
                }
                return Buffer.from(bytes);
            }
            if (enc === 'base64') {
                return Buffer.from(_base64Decode(data));
            }
            if (enc === 'hex') {
                const bytes = [];
                for (let i = 0; i < data.length; i += 2) {
                    bytes.push(parseInt(data.substring(i, i + 2), 16));
                }
                return Buffer.from(bytes);
            }
            // Latin1 / ascii fallback
            const bytes = [];
            for (let i = 0; i < data.length; i++)
                bytes.push(data.charCodeAt(i) & 0xFF);
            return Buffer.from(bytes);
        }
        if (data instanceof ArrayBuffer)
            return new Buffer(data);
        if (data instanceof Uint8Array) {
            const buf = new Buffer(data.length);
            for (let i = 0; i < data.length; i++)
                buf[i] = data[i];
            return buf;
        }
        // number[]
        return new Buffer(data);
    }
    static concat(list, totalLength) {
        const len = totalLength !== null && totalLength !== void 0 ? totalLength : list.reduce((s, b) => s + b.length, 0);
        const buf = Buffer.alloc(len);
        let offset = 0;
        for (const b of list) {
            buf.copyFrom(b, offset);
            offset += b.length;
        }
        return buf;
    }
    static isBuffer(obj) {
        return obj instanceof Buffer;
    }
    copyFrom(src, offset) {
        for (let i = 0; i < src.length; i++) {
            this._buf[offset + i] = src[i];
        }
    }
    slice(start, end) {
        const s = start !== null && start !== void 0 ? start : 0;
        const e = end !== null && end !== void 0 ? end : this.length;
        const result = Buffer.alloc(e - s);
        for (let i = s; i < e; i++)
            result[i - s] = this._buf[i];
        return result;
    }
    toString(encoding, start, end) {
        const s = start !== null && start !== void 0 ? start : 0;
        const e = end !== null && end !== void 0 ? end : this.length;
        const bytes = [];
        for (let i = s; i < e; i++)
            bytes.push(this._buf[i]);
        const enc = encoding || 'utf-8';
        if (enc === 'utf-8' || enc === 'utf8') {
            return _compatDecodeUTF8(bytes);
        }
        if (enc === 'base64') {
            return _base64Encode(bytes);
        }
        if (enc === 'hex') {
            return bytes.map(b => b.toString(16).padStart(2, '0')).join('');
        }
        // Latin1 / ascii fallback
        let str = '';
        for (const b of bytes)
            str += String.fromCharCode(b);
        return str;
    }
    toJSON() {
        return { type: 'Buffer', data: Array.from(this._buf) };
    }
    equals(other) {
        if (this.length !== other.length)
            return false;
        for (let i = 0; i < this.length; i++) {
            if (this._buf[i] !== other._buf[i])
                return false;
        }
        return true;
    }
    compare(other) {
        const len = Math.min(this.length, other.length);
        for (let i = 0; i < len; i++) {
            if (this._buf[i] !== other._buf[i])
                return this._buf[i] - other._buf[i];
        }
        return this.length - other.length;
    }
    readUInt32LE(offset = 0) {
        return this._buf[offset] | (this._buf[offset + 1] << 8) |
            (this._buf[offset + 2] << 16) | ((this._buf[offset + 3] << 24) >>> 0);
    }
    writeUInt32LE(value, offset = 0) {
        this._buf[offset] = value & 0xFF;
        this._buf[offset + 1] = (value >> 8) & 0xFF;
        this._buf[offset + 2] = (value >> 16) & 0xFF;
        this._buf[offset + 3] = (value >>> 24) & 0xFF;
        return offset + 4;
    }
    toUint8Array() {
        return new Uint8Array(this._buf);
    }
}
// ── path ────────────────────────────────────────────────────────────────
const path = {
    sep: '/',
    delimiter: ':',
    join(...parts) {
        let result = parts.filter(Boolean).join('/');
        // Normalize double slashes
        result = result.replace(/\/+/g, '/');
        // Remove trailing slash unless it's root
        if (result.length > 1 && result.endsWith('/'))
            result = result.slice(0, -1);
        return result;
    },
    resolve(...parts) {
        let result = parts.join('/');
        result = result.replace(/\/+/g, '/');
        // Resolve .. and .
        const segments = result.split('/').filter(Boolean);
        const resolved = [];
        for (const seg of segments) {
            if (seg === '..')
                resolved.pop();
            else if (seg !== '.')
                resolved.push(seg);
        }
        return '/' + resolved.join('/');
    },
    normalize(p) {
        return path.resolve(p);
    },
    dirname(p) {
        const idx = p.lastIndexOf('/');
        if (idx === -1)
            return '.';
        if (idx === 0)
            return '/';
        return p.substring(0, idx);
    },
    basename(p, ext) {
        const idx = p.lastIndexOf('/');
        let name = idx === -1 ? p : p.substring(idx + 1);
        if (ext && name.endsWith(ext))
            name = name.substring(0, name.length - ext.length);
        return name;
    },
    extname(p) {
        const idx = p.lastIndexOf('.');
        if (idx === -1 || p.lastIndexOf('/') > idx)
            return '';
        return p.substring(idx);
    },
    isAbsolute(p) {
        return p.startsWith('/');
    },
    relative(from, to) {
        const fromParts = path.resolve(from).split('/').filter(Boolean);
        const toParts = path.resolve(to).split('/').filter(Boolean);
        let i = 0;
        while (i < fromParts.length && i < toParts.length && fromParts[i] === toParts[i])
            i++;
        const upCount = fromParts.length - i;
        const relParts = Array(upCount).fill('..').concat(toParts.slice(i));
        return relParts.join('/') || '.';
    },
};
// ── fs ──────────────────────────────────────────────────────────────────
/**
 * Node.js fs compatibility layer.
 * Async methods use hostAsync('readFile'/'writeFile') under the hood.
 * Sync methods are provided for code that expects them (may block in SpiderMonkey).
 */
const fs = {
    // ── Async methods (callback-style, like Node.js fs) ──────────────────
    readFile(path, optionsOrEncoding, callback) {
        let encoding;
        let cb;
        if (typeof optionsOrEncoding === 'function') {
            cb = optionsOrEncoding;
        }
        else {
            encoding = typeof optionsOrEncoding === 'string' ? optionsOrEncoding : optionsOrEncoding === null || optionsOrEncoding === void 0 ? void 0 : optionsOrEncoding.encoding;
            cb = callback || (() => { });
        }
        IO.readAllText(path).then((content) => {
            if (encoding)
                cb(null, content);
            else
                cb(null, Buffer.from(content));
        }, (err) => cb(new Error(String(err)), null));
    },
    writeFile(path, data, optionsOrEncoding, callback) {
        const cb = typeof optionsOrEncoding === 'function' ? optionsOrEncoding : callback || (() => { });
        const content = typeof data === 'string' ? data : (data instanceof Uint8Array ? _compatDecodeUTF8(Array.from(data)) : String(data));
        IO.writeAllText(path, content).then(() => cb(null), (err) => cb(new Error(String(err))));
    },
    // ── Promise-based methods (fs.promises style) ──────────────────────────
    promises: {
        readFile(path, options) {
            return IO.readAllText(path).then(content => {
                if (options === null || options === void 0 ? void 0 : options.encoding)
                    return content;
                return Buffer.from(content);
            });
        },
        writeFile(path, data, options) {
            const content = typeof data === 'string' ? data : (data instanceof Uint8Array ? _compatDecodeUTF8(Array.from(data)) : String(data));
            return IO.writeAllText(path, content).then(() => { });
        },
        mkdir(_path, _options) {
            // mkdir not supported in reactor runtime — no-op
            return Promise.resolve();
        },
        readdir(_path) {
            // readdir not supported — return empty
            return Promise.resolve([]);
        },
        stat(_path) {
            // stat not supported — return stub
            return Promise.resolve({ isFile: () => true, isDirectory: () => false, size: 0 });
        },
        unlink(_path) {
            // unlink not supported — no-op
            return Promise.resolve();
        },
        rename(_oldPath, _newPath) {
            // rename not supported — no-op
            return Promise.resolve();
        },
        copyFile(_src, _dest) {
            // copyFile: read then write
            return IO.readAllText(_src).then(content => IO.writeAllText(_dest, content).then(() => { }));
        },
        access(_path) {
            return IO.readAllText(_path).then(() => { });
        },
    },
    // ── Sync methods (blocking — only works in SpiderMonkey with __hostAsync sync) ──
    readFileSync(_path, _encoding) {
        // In SpiderMonkey, we can't do sync file reads from JS.
        // This throws — use async APIs instead.
        throw new Error('fs.readFileSync not supported in reactor runtime — use fs.promises.readFile or IO.readAllText');
    },
    writeFileSync(_path, _data) {
        throw new Error('fs.writeFileSync not supported in reactor runtime — use fs.promises.writeFile or IO.writeAllText');
    },
    existsSync(_path) {
        // Best-effort: return true (we can't check synchronously)
        return false;
    },
};
// ── events ──────────────────────────────────────────────────────────────
class EventEmitter {
    constructor() {
        this._events = {};
    }
    on(event, listener) {
        if (!this._events[event])
            this._events[event] = [];
        this._events[event].push(listener);
        return this;
    }
    off(event, listener) {
        if (!this._events[event])
            return this;
        this._events[event] = this._events[event].filter(l => l !== listener);
        return this;
    }
    emit(event, ...args) {
        const listeners = this._events[event];
        if (!(listeners === null || listeners === void 0 ? void 0 : listeners.length))
            return false;
        for (const l of listeners)
            l(...args);
        return true;
    }
    once(event, listener) {
        const wrapper = (...args) => {
            this.off(event, wrapper);
            listener(...args);
        };
        return this.on(event, wrapper);
    }
    removeAllListeners(event) {
        if (event)
            delete this._events[event];
        else
            this._events = {};
        return this;
    }
    listenerCount(event) {
        var _a, _b;
        return (_b = (_a = this._events[event]) === null || _a === void 0 ? void 0 : _a.length) !== null && _b !== void 0 ? _b : 0;
    }
}
// ── stream ──────────────────────────────────────────────────────────────
var stream;
(function (stream) {
    class Readable extends EventEmitter {
        constructor() {
            super(...arguments);
            this._data = null;
            this._ended = false;
        }
        static from(data) {
            const r = new Readable();
            r._data = typeof data === 'string' ? data : data.toString();
            return r;
        }
        read() {
            if (this._ended)
                return null;
            this._ended = true;
            return this._data;
        }
        pipe(dest) {
            const data = this.read();
            if (data !== null)
                dest.write(data);
            dest.end();
            return dest;
        }
    }
    stream.Readable = Readable;
    class Writable extends EventEmitter {
        constructor() {
            super(...arguments);
            this._chunks = [];
        }
        write(chunk) {
            this._chunks.push(chunk);
            return true;
        }
        end() {
            this.emit('finish');
        }
        getResult() {
            return this._chunks.join('');
        }
    }
    stream.Writable = Writable;
    class Transform extends EventEmitter {
        constructor(transformFn) {
            super();
            this._data = null;
            this._transformFn = transformFn;
        }
        static from(data, transformFn) {
            const t = new Transform(transformFn);
            t._data = transformFn(data);
            return t;
        }
        read() { return this._data; }
    }
    stream.Transform = Transform;
})(stream || (stream = {}));
// ── util ────────────────────────────────────────────────────────────────
const util = {
    callbackify(fn) {
        return function (...args) {
            const cb = args.pop();
            fn.apply(this, args).then((val) => cb(null, val), (err) => cb(err));
        };
    },
    promisify(fn) {
        return (...args) => new Promise((resolve, reject) => {
            fn(...args, (err, result) => {
                if (err)
                    reject(err);
                else
                    resolve(result);
            });
        });
    },
    inspect(obj) {
        return JSON.stringify(obj, null, 2);
    },
    inherits(ctor, superCtor) {
        ctor.super_ = superCtor;
        ctor.prototype = Object.create(superCtor.prototype, {
            constructor: { value: ctor, enumerable: false, writable: true, configurable: true },
        });
    },
    isDeepStrictEqual(a, b) {
        return JSON.stringify(a) === JSON.stringify(b);
    },
};
// ── process (minimal stub) ──────────────────────────────────────────────
const process = {
    env: {},
    argv: [],
    version: 'v18.0.0-reactor',
    versions: { node: '18.0.0-reactor' },
    platform: 'linux',
    arch: 'x64',
    pid: 1,
    cwd: () => '/',
    exit: (_code) => { },
    nextTick: (fn, ...args) => {
        Promise.resolve().then(() => fn(...args));
    },
    on: (_event, _listener) => { },
    stdout: new stream.Writable(),
    stderr: new stream.Writable(),
    stdin: new stream.Readable(),
};
// ── Internal helpers ────────────────────────────────────────────────────
const _compatB64Chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function _base64Encode(bytes) {
    let r = '';
    for (let i = 0; i < bytes.length; i += 3) {
        const b0 = bytes[i], b1 = bytes[i + 1] || 0, b2 = bytes[i + 2] || 0;
        r += _compatB64Chars[(b0 >> 2) & 0x3F];
        r += _compatB64Chars[((b0 << 4) | (b1 >> 4)) & 0x3F];
        r += (i + 1 < bytes.length) ? _compatB64Chars[((b1 << 2) | (b2 >> 6)) & 0x3F] : '=';
        r += (i + 2 < bytes.length) ? _compatB64Chars[b2 & 0x3F] : '=';
    }
    return r;
}
function _base64Decode(s) {
    const lookup = {};
    for (let i = 0; i < 64; i++)
        lookup[_compatB64Chars[i]] = i;
    const bytes = [];
    for (let j = 0; j < s.length; j += 4) {
        const a = lookup[s[j]] || 0, b = lookup[s[j + 1]] || 0;
        const c = s[j + 2] === '=' ? 0 : (lookup[s[j + 2]] || 0);
        const d = s[j + 3] === '=' ? 0 : (lookup[s[j + 3]] || 0);
        bytes.push((a << 2) | (b >> 4));
        if (s[j + 2] !== '=')
            bytes.push(((b << 4) | (c >> 2)) & 0xFF);
        if (s[j + 3] !== '=')
            bytes.push(((c << 6) | d) & 0xFF);
    }
    return bytes;
}
function _compatDecodeUTF8(bytes) {
    let str = '';
    for (let i = 0; i < bytes.length;) {
        const b = bytes[i++];
        if (b < 0x80)
            str += String.fromCharCode(b);
        else if (b < 0xE0)
            str += String.fromCharCode(((b & 0x1F) << 6) | (bytes[i++] & 0x3F));
        else
            str += String.fromCharCode(((b & 0x0F) << 12) | ((bytes[i++] & 0x3F) << 6) | (bytes[i++] & 0x3F));
    }
    return str;
}
//# sourceMappingURL=index.js.map

// ── compat/module ─────────────────────────────────────────────────────

/**
 * Module system compatibility layer.
 *
 * Provides:
 *   - CommonJS require() polyfill for SpiderMonkey
 *   - ESM import detection
 *   - Built-in module registry (fs, path, buffer, stream, events, util, process)
 *   - Module caching
 *
 * In SpiderMonkey, __hostRequire loads .pak.js files from disk.
 * This layer intercepts require() calls for built-in Node.js modules
 * and maps them to our compat implementations.
 *
 * For npm packages that use require('fs'), require('path'), etc.,
 * the compat layer provides drop-in replacements built on our C#-like IO API.
 */

// ── Built-in module registry ────────────────────────────────────────────
const _builtins = {
    'fs': fs,
    'fs/promises': fs.promises,
    'path': path,
    'buffer': { Buffer },
    'stream': stream,
    'events': { EventEmitter },
    'util': util,
    'process': process,
    'node:fs': fs,
    'node:fs/promises': fs.promises,
    'node:path': path,
    'node:buffer': { Buffer },
    'node:stream': stream,
    'node:events': { EventEmitter },
    'node:util': util,
    'node:process': process,
    'url': {
        URL: typeof URL !== 'undefined' ? URL : class URL {
            constructor(u) { }
        },
        URLSearchParams: typeof URLSearchParams !== 'undefined' ? URLSearchParams : class {
        },
    },
    'querystring': {
        parse: (qs) => {
            const params = {};
            for (const pair of qs.split('&')) {
                const [k, v] = pair.split('=');
                if (k)
                    params[decodeURIComponent(k)] = decodeURIComponent(v || '');
            }
            return params;
        },
        stringify: (obj) => {
            return Object.entries(obj).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join('&');
        },
    },
    'crypto': {
        randomBytes: (size) => {
            const arr = new Uint8Array(size);
            // In SpiderMonkey, no crypto.getRandomValues — use simple PRNG
            for (let i = 0; i < size; i++)
                arr[i] = (Math.random() * 256) | 0;
            return Buffer.from(arr);
        },
        createHash: (_algorithm) => ({
            update: (_data) => ({ digest: (_encoding) => '' }),
        }),
    },
    'os': {
        platform: () => 'linux',
        arch: () => 'x64',
        hostname: () => 'reactor',
        tmpdir: () => '/tmp',
        homedir: () => '/',
        cpus: () => [{ model: 'reactor', speed: 0 }],
        totalmem: () => 0,
        freemem: () => 0,
    },
    'timers': {
        setTimeout: globalThis.setTimeout,
        setInterval: globalThis.setInterval,
        clearTimeout: globalThis.clearTimeout,
        clearInterval: globalThis.clearInterval,
    },
    'assert': {
        ok: (val, msg) => { if (!val)
            throw new Error(msg || 'Assertion failed'); },
        equal: (a, b, msg) => { if (a !== b)
            throw new Error(msg || `${a} !== ${b}`); },
        deepEqual: (a, b, msg) => { if (JSON.stringify(a) !== JSON.stringify(b))
            throw new Error(msg || 'Not deep equal'); },
        throws: (fn, msg) => { try {
            fn();
            throw new Error(msg || 'Expected throw');
        }
        catch (e) { /* ok */ } },
    },
    'string_decoder': {
        StringDecoder: class StringDecoder {
            constructor(encoding = 'utf-8') { this.encoding = encoding; }
            write(buf) { return buf.toString(this.encoding); }
            end() { return ''; }
        },
    },
};
// ── Module cache ────────────────────────────────────────────────────────
const _moduleCache = {};
// ── require() polyfill ──────────────────────────────────────────────────
/**
 * Enhanced require() that checks built-in modules first,
 * then falls back to __hostRequire for .pak.js modules.
 */
function _compatRequire(moduleId) {
    // Check cache
    if (_moduleCache[moduleId])
        return _moduleCache[moduleId];
    // Check built-in modules
    if (_builtins[moduleId]) {
        _moduleCache[moduleId] = _builtins[moduleId];
        return _builtins[moduleId];
    }
    // Try __hostRequire (SpiderMonkey module loading)
    if (typeof __hostRequire === 'function') {
        const result = __hostRequire(moduleId);
        if (result !== undefined && result !== null) {
            _moduleCache[moduleId] = result;
            return result;
        }
    }
    throw new Error(`Cannot find module '${moduleId}'`);
}
// ── ESM import detection ────────────────────────────────────────────────
/**
 * Detect if the current module system is ESM or CJS.
 */
function isESM() {
    // In SpiderMonkey, we're always in script mode (not strict ESM)
    // but we treat it as ESM-capable since we support export syntax
    return typeof __hostAsync === 'function';
}
/**
 * Dynamic import() shim.
 * In SpiderMonkey, this loads a module via __hostRequire and returns
 * a Promise resolving to the module's exports.
 */
function importModule(moduleId) {
    try {
        const mod = _compatRequire(moduleId);
        return Promise.resolve(mod);
    }
    catch (e) {
        return Promise.reject(e);
    }
}
// ── Module registration ─────────────────────────────────────────────────
/**
 * Register a custom module that can be require()'d.
 */
function registerModule(id, exports) {
    _builtins[id] = exports;
    _moduleCache[id] = exports;
}
/**
 * Get all registered built-in module names.
 */
function getBuiltinModuleNames() {
    return Object.keys(_builtins);
}
// ── exports object (CJS compat) ──────────────────────────────────────────
/**
 * Create a CJS-style module.exports object from an ESM module.
 */
function createCJSModule(esmExports) {
    const moduleObj = { exports: {} };
    // Copy named exports
    for (const [key, value] of Object.entries(esmExports)) {
        if (key !== 'default') {
            moduleObj.exports[key] = value;
        }
    }
    // If there's a default export, assign it
    if (esmExports.default !== undefined) {
        if (typeof esmExports.default === 'object' && esmExports.default !== null) {
            Object.assign(moduleObj.exports, esmExports.default);
        }
        else {
            moduleObj.exports.default = esmExports.default;
        }
    }
    return moduleObj;
}
//# sourceMappingURL=module.js.map

// ── Wire up require() for built-in modules ─────────────────────────────

// After export stripping, function names are:
//   _compatRequire (was exported as _require)
//   registerModule (was exported as _registerModule)
var require = _compatRequire;
var _registerModule = registerModule;

_registerModule('fs', fs);
_registerModule('fs/promises', fs.promises);
_registerModule('path', path);
_registerModule('buffer', { Buffer: Buffer });
_registerModule('stream', stream);
_registerModule('events', { EventEmitter: EventEmitter });
_registerModule('util', util);
_registerModule('process', process);

_registerModule('node:fs', fs);
_registerModule('node:fs/promises', fs.promises);
_registerModule('node:path', path);
_registerModule('node:buffer', { Buffer: Buffer });
_registerModule('node:stream', stream);
_registerModule('node:events', { EventEmitter: EventEmitter });
_registerModule('node:util', util);
_registerModule('node:process', process);

if (typeof globalThis !== 'undefined') {
  globalThis.ReactorStdlib = {
    Task: Task, TaskCompletionSource: TaskCompletionSource,
    Convert: Convert, IO: IO,
    BinaryWriter: BinaryWriter, BinaryReader: BinaryReader,
    EventBus: EventBus, Observable: Observable, Worker: Worker,
  };
  globalThis.Buffer = Buffer;
  globalThis.process = process;
  globalThis.require = require;
}

console.log('reactor-mozjs-stdlib loaded');
