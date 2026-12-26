# Buttons that do different things when pressed. Throwaway machine only.
import sys, time, gi
gi.require_version('Gtk', '3.0'); from gi.repository import Gtk
log = sys.argv[1]
def say(s): open(log, 'a').write(s + '\n')
w = Gtk.Window(title='Press lab'); w.set_default_size(700, 500); box = Gtk.VBox(spacing=10); w.add(box); label = Gtk.Label(label='0')
def add(name, act):
    b = Gtk.Button(label=name); b.connect('clicked', lambda *_: (say(name), act())); box.pack_start(b, True, True, 0)
def ask():
    d = Gtk.MessageDialog(transient_for=w, modal=True, buttons=Gtk.ButtonsType.OK_CANCEL, text='A question'); d.run(); d.destroy()
def browse():
    d = Gtk.FileChooserDialog(title='Open', transient_for=w, action=Gtk.FileChooserAction.OPEN); d.add_buttons('Cancel', 0, 'Open', 1); d.run(); d.destroy()
n = [0]
def count(): n[0] += 1; label.set_text(str(n[0]))
add('Count', count); add('Ask', ask); add('Browse', browse); add('Slow', lambda: time.sleep(2)); box.pack_start(label, True, True, 0)
w.connect('destroy', Gtk.main_quit); w.show_all(); w.present(); Gtk.main()
