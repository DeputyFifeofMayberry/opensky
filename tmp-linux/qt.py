import sys, time
from PyQt5.QtWidgets import *
log = sys.argv[1]
def say(s): open(log, 'a').write(s + '\n')
app = QApplication(sys.argv); w = QMainWindow(); w.setWindowTitle('Press lab'); w.resize(700, 500); inner = QWidget(); w.setCentralWidget(inner); box = QVBoxLayout(inner); label = QLabel('0'); n = [0]
def add(name, act):
    b = QPushButton(name); b.setMinimumHeight(70); b.clicked.connect(lambda *_: (say(name), act())); box.addWidget(b)
def count(): n[0] += 1; label.setText(str(n[0]))
add('Count', count); add('Ask', lambda: QMessageBox.question(w, 'A question', 'Go on?')); add('Browse', lambda: QFileDialog.getOpenFileName(w)); add('Slow', lambda: time.sleep(2)); box.addWidget(label)
w.show(); w.activateWindow(); app.exec_()
