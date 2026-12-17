import fs from "node:fs";
import path from "node:path";
import * as lucide from "lucide-react";

const names = new Set(Object.keys(lucide));
function walk(d) {
  let out = [];
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f);
    if (fs.statSync(p).isDirectory()) out = out.concat(walk(p));
    else if (/\.(tsx?|mjs)$/.test(f)) out.push(p);
  }
  return out;
}
const files = walk("src").concat(walk("mcp"));
const missing = {};
for (const f of files) {
  const s = fs.readFileSync(f, "utf8");
  const re = /import\s*\{([^}]+)\}\s*from\s*["']lucide-react["']/g;
  let m;
  while ((m = re.exec(s))) {
    for (let n of m[1].split(",")) {
      n = n.trim().split(/\s+as\s+/)[0].replace(/^type\s+/, "").trim();
      if (n && !names.has(n)) (missing[n] = missing[n] || []).push(f);
    }
  }
}
console.log("missing icons:", JSON.stringify(missing, null, 1));
console.log("github-like exports:", [...names].filter((n) => /hub/i.test(n)).slice(0, 10).join(", ") || "(none)");
console.log("git exports:", [...names].filter((n) => /^Git[A-Z]/.test(n)).slice(0, 20).join(", "));
