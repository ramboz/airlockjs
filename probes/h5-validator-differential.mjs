// 071-48 D5: differential check of the bridge's mirrored stock-validation helpers against Alloy 2.21.1's real validateUserEventOptions.
// Offline; not part of the default vitest suite because it needs a local checkout of Alloy.
// Usage: ALLOY_SRC=~/Projects/misc/alloy/src node probes/h5-validator-differential.mjs   (exit 1 on any mismatch)
// Documented residual not covered: stock's string-coerced duplicate check ([null, "null"]).
import fs from "fs";
const src = fs.readFileSync("adapters/eds/alloy-bridge.js","utf8");
const a = src.indexOf("const isObj"), b = src.indexOf("function clonePersonalization");
const h = new Function(src.slice(a,b)+"; return {identityMapRejected, personalizationRejected, strList, STOCK_OPTION_KEYS};")();
const O = process.env.ALLOY_SRC || `${process.env.HOME}/Projects/misc/alloy/src`;
globalThis.window = {}; globalThis.document = {};
const { default: v } = await import(`${O}/components/DataCollector/validateUserEventOptions.js`);
const rej = (o)=>{try{v({options:o});return false}catch{return true}};
let bad=0; const chk=(tag,val,s,o)=>{if(s!==o){bad++;console.log(tag,JSON.stringify(val),"stock",s,"ours",o)}};
const ims=[null,"x",[],{E:"x"},{E:null},{E:[null]},{E:[[]]},{E:[{}]},{E:[{id:"1",primary:true,xid:"x",authenticatedState:"loggedOut",namespace:{code:"c"}}]},{E:[{id:1}]},{E:[{primary:"y"}]},{E:[{primary:"true"}]},{E:[{xid:5}]},{E:[{authenticatedState:"x"}]},{E:[{authenticatedState:null,id:null}]},{E:[{z:1}]},{E:[{namespace:null}]},{E:[{namespace:{z:1}}]},{E:[{namespace:{code:5}}]},{E:[{namespace:{code:"x",y:1}}]},{E:[{namespace:"x"}]},{E:undefined},{E:[]}];
for(const m of ims) chk("IM",m,rej({xdm:{identityMap:m}}),h.identityMapRejected(m));
const pz=[null,"x",[],{},{sendDisplayEvent:"y"},{sendDisplayEvent:null},{includeRenderedPropositions:1},{defaultPersonalizationEnabled:"y"},{decisionScopes:["a","a"]},{decisionScopes:"s"},{decisionScopes:[1]},{decisionScopes:[null]},{decisionScopes:null},{surfaces:[1]},{surfaces:["a","a"]},{surfaces:["a"]},{decisionContext:"x"},{decisionContext:[]},{decisionContext:null},{decisionContext:{a:1}},{x:1}];
for(const p of pz) chk("PZ",p,rej({personalization:p}),h.personalizationRejected(p));
for(const d of [null,[null],["a"],["a","a"],[1],"s",[null,null]]) chk("DS",d,rej({decisionScopes:d}),!h.strList(d)&&true);
console.log("mismatches", bad); process.exit(bad ? 1 : 0);
