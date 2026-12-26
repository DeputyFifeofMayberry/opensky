# Where X11 and the accessibility bus say that the active window and its buttons are.
import dbus, sys, time
from Xlib import display, Xatom
A='org.a11y.atspi.Accessible'; C='org.a11y.atspi.Component'; bus=dbus.bus.BusConnection(dbus.SessionBus().call_blocking('org.a11y.Bus','/org/a11y/bus','org.a11y.Bus','GetAddress','',()))
def call(o,m,sig='',*a,i=A): return bus.call_blocking(*o,i,m,sig,a,timeout=2)
def name(o): return str(call(o,'Get','ss',A,'Name',i='org.freedesktop.DBus.Properties'))
x=display.Display(); root=x.screen().root
def xp(w,n,k,c=4):
    p=w.get_property(x.intern_atom(n),k,0,c); return list(p.value) if p else None
wid=xp(root,'_NET_ACTIVE_WINDOW',Xatom.WINDOW,1)[0]; w=x.create_resource_object('window',wid); pid=xp(w,'_NET_WM_PID',Xatom.CARDINAL,1)[0]
g=w.get_geometry(); o=w.translate_coords(root,0,0); at=root.translate_coords(w,0,0)
print('WHERE x11 id',wid,'size',g.width,g.height,'origin',at.x,at.y,'or',o.x,o.y,'gtk frame',xp(w,'_GTK_FRAME_EXTENTS',Xatom.CARDINAL),'net frame',xp(w,'_NET_FRAME_EXTENTS',Xatom.CARDINAL),'state',[x.get_atom_name(a) for a in xp(w,'_NET_WM_STATE',Xatom.ATOM,9) or []])
def walk(o,d=0,out=None):
    out=[] if out is None else out
    if d>16 or len(out)>7: return out
    for c in call(o,'GetChildren'):
        try:
            st=int(call(c,'GetState')[0]); r=int(call(c,'GetRole'))
            if r==43 and name(c) and st&(1<<25) and st&(1<<30): out.append(c)
            walk(c,d+1,out)
        except Exception as e: pass
    return out
for app in call(('org.a11y.atspi.Registry','/org/a11y/atspi/accessible/root'),'GetChildren'):
    try: p=int(bus.call_blocking('org.freedesktop.DBus','/org/freedesktop/DBus','org.freedesktop.DBus','GetConnectionUnixProcessID','s',(app[0],)))
    except Exception: continue
    if p!=pid: continue
    try: kit=[str(call(app,'Get','ss','org.a11y.atspi.Application',k,i='org.freedesktop.DBus.Properties')) for k in ('ToolkitName','Version')]
    except Exception as e: kit=str(e)[:80]
    print('WHERE app',name(app),'toolkit',kit)
    for win in call(app,'GetChildren'):
        print('WHERE  window role',int(call(win,'GetRole')),'state',hex(int(call(win,'GetState')[0])),'extents',[[int(v) for v in call(win,'GetExtents','u',t,i=C)] for t in (0,1)])
        for b in walk(win):
            e=[[int(v) for v in call(b,'GetExtents','u',t,i=C)] for t in (0,1)]
            hits=[]
            for t in (0,1):
                bx,by,bw,bh=e[t]; obj=win
                for _ in range(32):
                    try: c=call(obj,'GetAccessibleAtPoint','iiu',bx+bw//2,by+bh//2,t,i=C)
                    except Exception as er: hits.append(str(er)[:50]); break
                    if c[1]=='/org/a11y/atspi/null' or c==obj: hits.append('no'); break
                    if c==b: hits.append('yes'); break
                    obj=c
            print('WHERE    button',name(b),'screen',e[0],'window',e[1],'found by screen, window',hits)
