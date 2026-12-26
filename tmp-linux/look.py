# What the accessibility bus says about each app's windows, with roles, states and actions.
import dbus, sys
A='org.a11y.atspi.Accessible'; bus=dbus.bus.BusConnection(dbus.SessionBus().call_blocking('org.a11y.Bus','/org/a11y/bus','org.a11y.Bus','GetAddress','',()))
def call(o,m,sig='',*a,i=A): return bus.call_blocking(*o,i,m,sig,a,timeout=2)
def prop(o,n,i=A): return call(o,'Get','ss',i,n,i='org.freedesktop.DBus.Properties')
def walk(o,d,left):
    if d>14 or left[0]<=0: return
    left[0]-=1
    try: lo,hi=call(o,'GetState'); role=call(o,'GetRole'); name=prop(o,'Name')
    except Exception as e: print('  '*d,'ERR',e); return
    act=''
    try: act=[str(call(o,'GetName','i',k,i='org.a11y.atspi.Action')) for k in range(int(prop(o,'NActions','org.a11y.atspi.Action')))]
    except Exception: pass
    if role in (23, 16, 69) or (role in (43, 88) and name and int(lo) & (1<<25)): print('LOOK','  '*d,int(role),repr(str(name)),hex(int(lo)|int(hi)<<32),act)
    for c in call(o,'GetChildren'): walk(c,d+1,left)
for app in call(('org.a11y.atspi.Registry','/org/a11y/atspi/accessible/root'),'GetChildren'): walk(app,0,[int(sys.argv[1]) if len(sys.argv)>1 else 40])
