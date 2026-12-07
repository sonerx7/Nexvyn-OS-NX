# Hello Python 3: a Nexvyn OS app on CPython 3.12 ("runtime": "python3" in app.json). The whole language and the
# standard library are there (generator expressions, dataclasses, statistics, open()...); the SDK is the same as in
# every Nexvyn OS app (docs/PY_APPS.md, section "CPython"). Its modules are built in, or come from `nexvyn`.
#  - Python tab: facts about the interpreter and a few standard modules
#  - Dice tab: collections.Counter and statistics on random rolls, drawn as a bar chart with gfx
#  - Notes tab: a text file written and read with open() in the app's data folder (fs.path)
import collections
import dataclasses
import datetime
import hashlib
import os
import random
import statistics
import sys

from nexvyn import fs, gfx, store, ui

NOTES = fs.path("notes.txt")  # data:/notes.txt: the app's own folder, where open() is always allowed


@dataclasses.dataclass
class Rolls:
    values: list = dataclasses.field(default_factory=list)

    def roll(self, n):
        self.values += (random.randint(1, 6) for _ in range(n))

    @property
    def counts(self):
        return collections.Counter(self.values)

    def summary(self):
        if len(self.values) < 2:
            return None
        return statistics.mean(self.values), statistics.stdev(self.values), statistics.mode(self.values)


class HelloPy3:
    def load(self, arg):
        self.tab = store.get("tab", 0)
        self.rolls = Rolls()
        self.draft = ""
        self.notes = self.read_notes()
        self.facts = [
            ("Python", sys.version.split()[0]),
            ("sys.platform", sys.platform),
            (TR("modules"), str(len(sys.modules))),
            ("sha256('Nexvyn')", hashlib.sha256(b"Nexvyn").hexdigest()[:20] + "..."),
            (TR("squares"), str(sum(x * x for x in range(1, 11)))),
            (TR("today"), datetime.date.today().isoformat()),
        ]
        print("hellopy3 started on", sys.version)

    def draw(self, w, h):
        gfx.clear(theme.bg)
        t = ui.segmented("tabs", ["Python", TR("tab_dice"), TR("tab_notes")], self.tab, w / 2 - 180, 14, 360, 30)
        if t != self.tab:
            self.tab = t
            store.set("tab", t)
        [self.draw_python, self.draw_dice, self.draw_notes][self.tab](w, h)

    def menu(self):
        return [{"title": TR("app_name"), "items": [{"label": TR("roll"), "id": 1}, {"label": TR("reset"), "id": 2}]}]

    def onmenu(self, item_id):
        self.tab = 1
        if item_id == 1:
            self.rolls.roll(100)
        else:
            self.rolls = Rolls()

    # ------------------------------------------------------------------ tabs
    def draw_python(self, w, h):
        gfx.color(theme.text)
        gfx.text(TR("python_title"), 24, 62, 20, "bold")
        used, limit = sys.memory()
        rows = self.facts + [(TR("memory"), f"{used / 2**20:.1f} / {limit / 2**20:.0f} MB")]
        for i, (k, v) in enumerate(rows):
            y = 104 + i * 36
            gfx.color(theme.text2)
            gfx.text(k, 24, y, 14)
            gfx.color(theme.text)
            gfx.text(v, 0, y, 14, "mono", "right", w - 24)
        gfx.color(theme.text3)
        gfx.wrap(TR("python_body"), 24, h - 70, w - 48, 13)

    def draw_dice(self, w, h):
        gfx.color(theme.text)
        gfx.text(TR("dice_title", len(self.rolls.values)), 24, 62, 20, "bold")
        if ui.button(TR("roll"), w - 168, 56, 144, 32, "primary", "casino"):
            self.rolls.roll(100)
        counts = self.rolls.counts
        top = max(counts.values(), default=1)
        bw, base = (w - 48) / 6, h - 110
        for face in range(1, 7):
            x = 24 + (face - 1) * bw
            bar = (base - 130) * counts[face] / top
            gfx.rect(x + 8, base - bar, bw - 16, bar, 6, theme.accent)
            gfx.color(theme.text2)
            gfx.text(str(face), x, base + 8, 14, "bold", "center", bw)
            gfx.text(str(counts[face]), x, base - bar - 20, 12, "sans", "center", bw)
        s = self.rolls.summary()
        gfx.color(theme.text3)
        text = TR("dice_stats", f"{s[0]:.2f}", f"{s[1]:.2f}", s[2]) if s else TR("dice_empty")
        gfx.text(text, 0, h - 60, 14, "sans", "center", w)

    def draw_notes(self, w, h):
        gfx.color(theme.text)
        gfx.text(TR("notes_title"), 24, 62, 20, "bold")
        self.draft = ui.textfield("draft", self.draft, 24, 98, w - 160, 32, TR("notes_hint"))
        add = ui.button(TR("add"), w - 128, 98, 104, 32, "primary", "add", bool(self.draft.strip()))
        if (add or ui.submitted("draft")) and self.draft.strip():
            os.makedirs(os.path.dirname(NOTES), exist_ok=True)
            with open(NOTES, "a", encoding="utf-8") as f:
                f.write(f"{datetime.datetime.now():%H:%M}  {self.draft.strip()}\n")
            self.draft = ""
            self.notes = self.read_notes()
        for i, line in enumerate(reversed(self.notes[-8:])):
            gfx.color(theme.text if i == 0 else theme.text2)
            gfx.text(line, 24, 150 + i * 30, 14)
        gfx.color(theme.text3)
        gfx.text(NOTES, 0, h - 40, 12, "mono", "center", w)

    def read_notes(self):
        try:
            with open(NOTES, encoding="utf-8") as f:
                return f.read().splitlines()
        except FileNotFoundError:
            return []


app = HelloPy3
