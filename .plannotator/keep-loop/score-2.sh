#!/bin/zsh
# Round 2 scorer: runs replay, saves the JSON as /tmp/r-$1.json, prints the three numbers and the
# texts that changed against /tmp/r-$2.json (default: the last kept round, /tmp/r-best.json).
out=/tmp/r-$1.json
node benchmarks/src/replay.ts --with benchmarks/keep/set-1 --human 100 --details --data-cache /tmp/bt-data > $out || exit 1
node -e '
const [a,b]=[require(process.argv[1]),require(process.argv[2])];
const sets=Object.entries(a.sets).map(([k,v])=>`${k.split("/").pop()} ${v.total.wrongCaught}/${v.total.wrong} fa ${v.total.rightFlagged}/${v.total.right}`).join("  ");
console.log(`caught ${a.total.wrongCaught}/${a.total.wrong}  flagged ${a.total.rightFlagged}/${a.total.right}  human ${a.human.flaggedCount}/${a.human.pairs}   [${sets}]`);
const key=d=>`${d.set}|${d.engine}|${d.language}|${d.id}`;
const diff=(name,x,y)=>{const ys=new Set(y.map(key));const n=x.filter(d=>!ys.has(key(d)));if(n.length)console.log(name,n.length,n.slice(0,25).map(d=>`${d.language} ${d.id} ${d.why??""}`).join("\n   "))};
diff("+missed",a.missed,b.missed);diff("-missed",b.missed,a.missed);
diff("+flagged",a.flagged,b.flagged);diff("-flagged",b.flagged,a.flagged);
diff("+human",a.human.flagged,b.human.flagged);diff("-human",b.human.flagged,a.human.flagged);
' $out ${2:-/tmp/r-best.json}
