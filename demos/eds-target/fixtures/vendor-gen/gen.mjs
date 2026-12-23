// Spec 072-08 f-4g: synthetic stand-ins for vendor tag scripts. The real scripts are not committed or fetched (copyright, and no live traffic);
// each stand-in is the wire-contract core in fixtures/vendor-src plus generated "feature modules" that give it a realistic size and shape:
// parse and compile weight from many distinct functions, an init that builds tables and closures, parses the query string and cookies,
// reads storage, scans the DOM and registers listeners, and a few listeners that do small work on click and scroll. There are no busy loops:
// the eager work is the init of the first `eager` modules. `units` is bisected to a gzip target (build-vendors.mjs --calibrate); `eager` is a chosen
// ratio and is NOT calibrated to any published main-thread time. The same generator also writes the custom-code actions of the container's filler rules.

/** Deterministic PRNG (mulberry32). */
export const rng = (seed) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const SYL = ["ka", "lo", "mi", "ren", "tu", "sa", "vo", "ni", "dar", "pe", "xi", "bol", "ar", "ex", "ul", "qu", "ti", "go", "fa", "zen", "or", "im", "lu", "ce"];
// Identifiers and strings are a mix of syllables and random base-36 runs, so the generated code compresses like real minified vendor
// code (about 3.5:1 gzip) rather than like repeated boilerplate.
const word = (r, n = 2 + Math.floor(r() * 2)) => SYL[Math.floor(r() * SYL.length)] + Array.from({ length: n - 1 }, () => (r() < 0.5 ? SYL[Math.floor(r() * SYL.length)] : r().toString(36).slice(2, 5))).join("");
const pick = (r, a) => a[Math.floor(r() * a.length)];

// Each archetype returns the source of one module: a factory returning { init, hit }. `id` makes every name unique.
const ARCHETYPES = [
  // A parser: a lookup table of keys to canonical names and a query / cookie parser built on regexes.
  (r, id) => {
    const keys = Array.from({ length: 14 }, (_, i) => word(r) + i);
    const table = keys.map((k) => `${JSON.stringify(k)}:${JSON.stringify(word(r, 3))}`).join(",");
    return `function m${id}(){var T={${table}},RX=/[;&,]\\s*/,N=/^[a-z0-9_.-]+$/i;
function parse(s){var o={};String(s).split(RX).forEach(function(p){var i=p.indexOf("=");if(i<1)return;var k=p.slice(0,i);if(T[k]&&N.test(k))try{o[T[k]]=decodeURIComponent(p.slice(i+1))}catch(e){o[T[k]]=p.slice(i+1)}});return o}
return{init:function(){return parse(location.search.slice(1)+"&"+document.cookie)},hit:function(e){return T[(e&&e.type)||""]}}}`;
  },
  // A normaliser: a chain of closures that rename and coerce the fields of an event payload.
  (r, id) => {
    const fields = Array.from({ length: 10 }, () => word(r));
    const steps = fields.map((f, i) => `function(p){if(p.${f}!==undefined)p.${word(r)}${i}=${pick(r, ["String(p." + f + ")", "Number(p." + f + ")||0", "!!p." + f, "String(p." + f + ").toLowerCase()"])};return p}`).join(",");
    return `function m${id}(){var S=[${steps}];
function run(p){for(var i=0;i<S.length;i++)p=S[i](p);return p}
return{init:function(){var p={};${fields.map((f, i) => `p.${f}=${i};`).join("")}return JSON.stringify(run(p))},hit:function(e){return run({type:e&&e.type})}}}`;
  },
  // A storage reader with a small hash (FNV-1a over a bounded string).
  (r, id) => {
    const keys = Array.from({ length: 6 }, () => "_" + word(r));
    return `function m${id}(){var K=${JSON.stringify(keys)};
function fnv(s){var h=2166136261;for(var i=0;i<s.length&&i<256;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)>>>0}return h.toString(36)}
function read(k){try{return localStorage.getItem(k)||sessionStorage.getItem(k)}catch(e){return null}}
return{init:function(){var o={};K.forEach(function(k){var v=read(k);o[k]=v?fnv(v):null});return o},hit:function(){return fnv(location.href)}}}`;
  },
  // A DOM scanner: collects a signature of the links, forms and media on the page.
  (r, id) => {
    const attr = word(r);
    return `function m${id}(){var Q="a[href],form,video,img[${attr}],button";
function scan(){var out=[];var nodes=document.querySelectorAll(Q);for(var i=0;i<nodes.length&&i<200;i++){var n=nodes[i];out.push(n.tagName+":"+(n.id||"")+":"+(n.getAttribute("href")||"").length)}return out}
return{init:function(){return scan().length},hit:function(e){return e&&e.target&&e.target.closest?!!e.target.closest(Q):false}}}`;
  },
  // A lookup-table utility (CRC style) built at init.
  (r, id) => {
    const poly = (0xedb88320 ^ Math.floor(r() * 1024)) >>> 0;
    return `function m${id}(){var T=null;
function tab(){var t=[];for(var n=0;n<256;n++){var c=n;for(var k=0;k<8;k++)c=c&1?${poly}^(c>>>1):c>>>1;t.push(c>>>0)}return t}
function crc(s){T=T||tab();var c=-1;for(var i=0;i<s.length&&i<512;i++)c=T[(c^s.charCodeAt(i))&255]^(c>>>8);return(c^-1)>>>0}
return{init:function(){return crc(location.href+document.title)},hit:function(e){return crc(String(e&&e.type))}}}`;
  },
  // A listener registrar: a throttled scroll / visibility handler and a click filter.
  (r, id) => {
    const ms = 80 + Math.floor(r() * 120);
    return `function m${id}(){var last=0,count=0;
function on(){var n=Date.now();if(n-last<${ms})return;last=n;count++}
return{init:function(){addEventListener("scroll",on,{passive:true});document.addEventListener("visibilitychange",on);return count},hit:function(){on();return count}}}`;
  },
];

/**
 * Source of `units` feature modules. The first `eager` are initialised when the script runs; every module's `hit` runs on a click or scroll.
 * @returns {string} unminified JavaScript (an IIFE body, to be appended to a vendor core).
 */
export function ballast({ seed, units, eager, tag = "b", listeners = true }) {
  const r = rng(seed);
  const mods = [];
  for (let i = 0; i < units; i += 1) {
    const src = ARCHETYPES[Math.floor(r() * ARCHETYPES.length)](r, `${tag}${i}`);
    // A table of random constants per module (hashes, salts, version tables), which real vendor code carries and which does not compress.
    const consts = Array.from({ length: 40 }, () => Math.floor(r() * 4294967296).toString(16)).map((h) => `"${h}"`).join(",");
    mods.push(src.replace(/^(function m\w+\(\)\{)/, `$1var D=[${consts}];`));
  }
  const names = mods.map((_, i) => `m${tag}${i}`);
  return `(function(){${mods.join("\n")}
var all=[${names.map((n) => `${n}()`).join(",")}];
for(var i=0;i<${Math.min(eager, units)}&&i<all.length;i++){try{all[i].init()}catch(e){}}
var hit=function(e){for(var j=0;j<all.length;j++){try{all[j].hit(e)}catch(x){}}};
${listeners ? `document.addEventListener("click",hit,{capture:true,passive:true});addEventListener("scroll",hit,{passive:true});` : ""}
})();`;
}

/** A vendor script: the wire-contract core followed by generated modules. */
export const vendorSource = ({ core, seed, units, eager }) => `${core}\n${ballast({ seed, units, eager })}`;
