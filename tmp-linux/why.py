# Says why a step was held back. Throwaway copy only.
import sys
f=sys.argv[1]+'/app/controls/guard.js'; s=open(f,encoding='utf8').read()
def r(a,b):
    global s
    assert s.count(a)==1,a; s=s.replace(a,b)
r('const stale = () => {\n','const why = (...a) => { try { require("node:fs").appendFileSync(process.env.DUMP + "/why.log", a.map((x) => typeof x === "string" ? x : JSON.stringify(x)).join(" ") + "\\n"); } catch {} };\nconst line = () => Error().stack.split("\\n").slice(3, 5).map((l) => l.replace(/.*guard\\.js:/, "")).join(" < ");\nconst stale = () => {\n  why("stale at", line());\n')
r('const redrawn = (step, area = null, lively = false, pressed = false) => {\n','const redrawn = (step, area = null, lively = false, pressed = false) => {\n  why("redrawn at", line(), step, area);\n')
r('        if (area === false) stale();\n','        if (area === false) { why("other place", { seen, at }); stale(); }\n')
open(f,'w',encoding='utf8').write(s)
