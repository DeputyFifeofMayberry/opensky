# Compares where GTK 4 says its coloured controls are with where they are on the screen.
import dbus, sys
from Xlib import display, Xatom, X
A='org.a11y.atspi.Accessible'; C='org.a11y.atspi.Component'; P='org.freedesktop.DBus.Properties'; bus=dbus.bus.BusConnection(dbus.SessionBus().call_blocking('org.a11y.Bus','/org/a11y/bus','org.a11y.Bus','GetAddress','',()))
def call(o,m,sig='',*a,i=A): return bus.call_blocking(*o,i,m,sig,a,timeout=2)
x=display.Display(); root=x.screen().root; W,H=x.screen().width_in_pixels,x.screen().height_in_pixels
def xp(w,n,k,c=4):
    p=w.get_property(x.intern_atom(n),k,0,c); return list(p.value) if p else None
wid=xp(root,'_NET_ACTIVE_WINDOW',Xatom.WINDOW,1)[0]; w=x.create_resource_object('window',wid); g=w.get_geometry(); at=root.translate_coords(w,0,0); f=xp(w,'_GTK_FRAME_EXTENTS',Xatom.CARDINAL)
raw=root.get_image(0,0,W,H,X.ZPixmap,0xffffffff).data; n=len(raw)//(W*H)
def box(bgr):
    xs=[];ys=[]
    for yy in range(0,H):
        row=raw[yy*W*n:(yy+1)*W*n]; k=0; hit=[]
        for xx in range(0,W):
            if row[xx*n:xx*n+3]==bgr: hit.append(xx)
        if hit: ys.append(yy); xs+= [hit[0],hit[-1]]
    return [min(xs),min(ys),max(xs)-min(xs)+1,max(ys)-min(ys)+1] if xs else None
print('TRUTH x11 origin',at.x,at.y,'size',g.width,g.height,'gtk frame',f)
def walk(o,d=0):
    for c in call(o,'GetChildren'):
        r=int(call(c,'GetRole'))
        if d<9:
            yield c,r; yield from walk(c,d+1)
for app in call(('org.a11y.atspi.Registry','/org/a11y/atspi/accessible/root'),'GetChildren'):
    try: kit=[str(call(app,'Get','ss','org.a11y.atspi.Application',k,i=P)) for k in ('ToolkitName','Version')]
    except Exception: continue
    if kit[0]!='GTK': continue
    for win in call(app,'GetChildren'):
        print('TRUTH toolkit',kit,'window extents',[[int(v) for v in call(win,'GetExtents','u',t,i=C)] for t in (0,1)])
        for c,r in walk(win):
            name=str(call(c,'Get','ss',A,'Name',i=P)); col={'Count':b'\0\0\xff','Other':b'\0\xff\0'}.get(name) if r==43 else b'\xff\0\0' if r in (61,79) else None
            if not col: continue
            e=[int(v) for v in call(c,'GetExtents','u',1,i=C)]; found=[]
            for px,py,t in ((e[0]+e[2]//2,e[1]+e[3]//2,1),(e[0]+e[2]//2,e[1]+e[3]//2,0)):
                o=win; trail=[]
                for _ in range(6):
                    try: k=call(o,'GetAccessibleAtPoint','iiu',px,py,t,i=C)
                    except Exception as er: trail.append(str(er)[:60]); break
                    if k[1].endswith('/null') or k==o: trail.append('null' if k[1].endswith('/null') else 'itself'); break
                    trail.append((int(call(k,'GetRole')),'TARGET' if k==c else '')); o=k
                up=[]; o=trail and o
                while o!=win and len(up)<12:
                    try: o=call(o,'Get','ss',A,'Parent',i=P)
                    except Exception as er: up.append(str(er)[:60]); break
                    up.append('TARGET' if o==c else int(call(o,'GetRole')))
                found.append((trail,'up',up))
            print('TRUTH',r,name,'said',e,'real',box(col),'difference',[a-b for a,b in zip(box(col) or [0]*4,e)],'hit window, screen',found)
