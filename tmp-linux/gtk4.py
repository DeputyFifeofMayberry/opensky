# A GTK 4 window with coloured buttons. Writes what was pressed.
import sys, gi
gi.require_version('Gtk','4.0'); from gi.repository import Gtk, Gdk, GLib
log=open(sys.argv[1],'a',buffering=1); mode=sys.argv[2]
def go(app):
    css=Gtk.CssProvider(); data='''button.a{background:#ff0000;color:#ff0000} button.b{background:#00ff00;color:#00ff00} entry.c{background:#0000ff;color:#0000ff}
 button.a,button.b,entry.c{border:none;border-radius:0;box-shadow:none;outline:none;background-image:none;transition:none;text-shadow:none}'''
    try: css.load_from_data(data.encode())
    except TypeError: css.load_from_data(data,-1)
    Gtk.StyleContext.add_provider_for_display(Gdk.Display.get_default(),css,900)
    w=Gtk.ApplicationWindow(application=app,title='Lab',default_width=420,default_height=300)
    if mode=='csd': w.set_titlebar(Gtk.HeaderBar())
    box=Gtk.Box(orientation=1,spacing=20,margin_top=30,margin_start=40,margin_end=40,margin_bottom=30)
    for name,k in (('Count','a'),('Other','b')):
        b=Gtk.Button(label=name); b.add_css_class(k); b.connect('clicked',lambda _,n=name: log.write(n+'\n')); box.append(b)
    e=Gtk.Entry(); e.add_css_class('c'); box.append(e); w.set_child(box); w.present(); e.grab_focus()
a=Gtk.Application(application_id='org.example.lab4'); a.connect('activate',go); a.run([])
