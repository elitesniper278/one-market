import fs from "node:fs";
const server=fs.readFileSync("src/server.ts","utf8");
const env=fs.readFileSync(".env.example","utf8");
const checks=[
  ["TRUST_PROXY_HOPS is read and validated",/process\.env\.TRUST_PROXY_HOPS/.test(server)&&/app\.set\(\s*["']trust proxy["']/.test(server)],
  ["proxy hop count is bounded",/trustProxyHops > 3/.test(server)],
  ["login account and IP throttles are both present",/om:login:account:/.test(server)&&/om:login:ip:/.test(server)],
  ["proxy configuration is documented",/TRUST_PROXY_HOPS=0/.test(env)]
];
let failed=false;for(const [name,ok] of checks){console.log(`${ok?"PASS":"FAIL"} ${name}`);if(!ok)failed=true;}if(failed)process.exit(1);
