# Why Opensky's own checks leave out a control of the active window. argv: linux.js
import sys,re,io,json,os
src=open(sys.argv[1],encoding='utf8').read(); src=src[src.index('String.raw`')+11:src.index('`;\n')]
src=src[:src.rindex('print(json.dumps')]
exec(src)
def main2():
    global x,root,screen,bus
    x=display.Display(); screen=x.screen(); root=screen.root; owner=focused(); print('DEBUG owner',owner)
    if not owner: return
    bus=dbus.bus.BusConnection(dbus.SessionBus().call_blocking('org.a11y.Bus','/org/a11y/bus','org.a11y.Bus','GetAddress','',()))
    win=active_window(owner[1]); print('DEBUG window',win and str(win[1]))
    if not win: return
    frame=locate(win,owner[0]); print('DEBUG frame',[int(v) for v in frame],'grid',grid)
    todo=[(win,0)]; n=0; seen=0
    while todo and seen<300:
        o,d=todo.pop(0); seen+=1
        try: role=int(call(o,'GetRole')); low,high=call(o,'GetState'); raw=int(low)|int(high)<<32
        except Exception as e: print('DEBUG error',str(e)[:80]); continue
        if role in ROLES and raw&VISIBLE==VISIBLE and n<9:
            n+=1; nm=str(prop(o,'Name')); e=[int(v) for v in extents(o)]; c=None
            try: c=describe(o,role,state(o),frame,owner[0])
            except Exception as er: c=str(er)[:80]
            kind,left,top,scale=grid; cx=(e[0]+e[2]//2-left)//scale; cy=(e[1]+e[3]//2-top)//scale; trail=[]; q=win
            for _ in range(8):
                try: k=call(q,'GetAccessibleAtPoint','iiu',cx,cy,kind,interface=COMPONENT)
                except Exception as er: trail.append(str(er)[:70]); break
                if k==q or k[1].endswith('/null'): trail.append('itself' if k==q else 'null'); break
                trail.append([int(call(k,'GetRole')),'state '+hex(state(k)),'TARGET' if k==o else '']); q=k
            up=[]
            while q!=win and len(up)<14:
                up.append('TARGET' if q==o else int(call(q,'GetRole')))
                try: q=prop(q,'Parent')
                except Exception as er: up.append(str(er)[:70]); break
            print('DEBUG',role,repr(nm),'depth',d,'state',hex(raw),'at',e,'covered' if not unobstructed(owner[0],e[0]+e[2]//2,e[1]+e[3]//2) else 'free','| described',bool(c) if not isinstance(c,str) else c,'| hit',trail,'up',up)
        try: todo+=[(c,d+1) for c in children(o)]
        except Exception as er: print('DEBUG children',str(er)[:80])
    print('DEBUG looked at',seen)
    try: print('DEBUG keyboard',keyboard(win))
    except Exception as er: print('DEBUG keyboard error',type(er).__name__,str(er)[:120])
main2()
