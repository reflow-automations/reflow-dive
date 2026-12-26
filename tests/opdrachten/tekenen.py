"""
The paper and the pen for the made-up screens: one call draws a thing and puts it in the list
of names, with the same place. So what Claude sees and what it is told always agree.
"""

import io
from functools import lru_cache

from PIL import Image, ImageDraw, ImageFont

SCREEN = (1920, 1080)
# What aim.mjs asks for: at most 1440 by 840, so 1440 by 810 for this screen.
PICTURE = (1440, 810)

INK, GREY, LINE, WHITE, BLUE = '#1b1b1b', '#6b6f76', '#dfe1e5', '#ffffff', '#0f6cbd'
FONTS = {'': 'segoeui', 'semi': 'seguisb', 'bold': 'segoeuib', 'light': 'segoeuil', 'icon': 'segmdl2', 'mono': 'consola'}
ICONS = {
    'send': 0xE724, 'delete': 0xE74D, 'reply': 0xE97A, 'reply all': 0xE8C2, 'forward': 0xE89C, 'archive': 0xE7B8,
    'search': 0xE721, 'add': 0xE710, 'close': 0xE8BB, 'minimise': 0xE921, 'maximise': 0xE922, 'settings': 0xE713,
    'folder': 0xE8B7, 'file': 0xE8A5, 'photo': 0xEB9F, 'mail': 0xE715, 'bluetooth': 0xE702, 'sound': 0xE767, 'wifi': 0xE701,
    'back': 0xE72B, 'next': 0xE72A, 'reload': 0xE72C, 'star': 0xE734, 'cart': 0xE7BF, 'person': 0xE77B, 'people': 0xE716,
    'smile': 0xE76E, 'clip': 0xE723, 'phone': 0xE717, 'video': 0xE714, 'more': 0xE712, 'copy': 0xE8C8, 'cut': 0xE8C6,
    'paste': 0xE77F, 'rename': 0xE8AC, 'zoom': 0xE71E, 'turn': 0xE7AD, 'mic': 0xE720, 'display': 0xE7F4, 'brush': 0xE771,
    'apps': 0xE71D, 'update': 0xE777, 'clock': 0xE823, 'battery': 0xE83F, 'bell': 0xEA8F, 'share': 0xE72D, 'edit': 0xE70F,
    'chat': 0xE8BD, 'code': 0xE943, 'down': 0xE70D, 'up': 0xE70E, 'right': 0xE76C, 'home': 0xE80F, 'play': 0xE768, 'film': 0xE8B2,
}


@lru_cache(maxsize=200)
def font(size, weight=''):
    return ImageFont.truetype(f'C:/Windows/Fonts/{FONTS[weight]}.ttf', size)


class Screen:
    """One screen. `state` is what has changed on it: typed text, what is chosen, what was sent."""

    def __init__(self, state=None):
        self.state = state or {}
        self.image = Image.new('RGB', SCREEN, '#24517a')
        self.pen = ImageDraw.Draw(self.image)
        self.items, self.things = [], []
        # The app, the title of its window, the field with the cursor and what shortcuts do.
        self.app, self.title, self.cursor, self.keys = '', '', None, {}

    # -- drawing only ---------------------------------------------------------------

    def box(self, x, y, w, h, fill=None, radius=0, line=None):
        self.pen.rounded_rectangle((x, y, x + w, y + h), radius, fill=fill, outline=line)

    def width(self, words, size=16, weight=''):
        return self.pen.textlength(words, font=font(size, weight))

    def text(self, x, y, words, size=16, color=INK, weight='', most=None, middle=False):
        """One line. `most` cuts it with dots, `middle` centres it on x."""
        if most and self.width(words, size, weight) > most:
            while words and self.width(words + '…', size, weight) > most:
                words = words[:-1]
            words = words.rstrip() + '…'
        if middle:
            x -= self.width(words, size, weight) / 2
        self.pen.text((x, y), words, fill=color, font=font(size, weight))

    def lines(self, words, most, size=16, weight=''):
        found = []
        for part in words.split('\n'):
            line = ''
            for word in part.split(' '):
                longer = f'{line} {word}' if line else word
                if line and self.width(longer, size, weight) > most:
                    found.append(line)
                    line = word
                else:
                    line = longer
            found.append(line)
        return found

    def paragraph(self, x, y, words, most, size=16, color=INK, weight='', space=1.5):
        """More lines. Gives the y under the last one."""
        for line in self.lines(words, most, size, weight):
            self.pen.text((x, y), line, fill=color, font=font(size, weight))
            y += round(size * space)
        return y

    def icon(self, x, y, name, size=18, color=INK):
        """An icon with its middle at x, y."""
        self.pen.text((x, y), chr(ICONS[name]), fill=color, font=font(size, 'icon'), anchor='mm')

    def face(self, x, y, name, size=48):
        """The round picture of somebody: a colour and the first letters."""
        color = ['#c2627a', '#4d8f8b', '#8a6fb8', '#c7843e', '#4f7fc1', '#6b9a4b', '#b4574a'][sum(map(ord, name)) % 7]
        self.pen.ellipse((x - size / 2, y - size / 2, x + size / 2, y + size / 2), fill=color)
        letters = ''.join(word[0] for word in name.split()[:2]).upper()
        self.pen.text((x, y), letters, fill=WHITE, font=font(round(size * 0.36), 'semi'), anchor='mm')

    # -- things with a name ------------------------------------------------------------

    def name(self, kind, name, x, y, w, h, **more):
        """
        Puts something in the list. Next to its place it can hold what happens when it is
        pressed: `goes` to another screen, or `does` something (see handen.mjs).
        """
        item = {'kind': kind, 'name': name, 'x': x + w / 2, 'y': y + h / 2, 'width': w, 'height': h, **more}
        toggled = self.state.get('toggled', {}).get(name)
        if toggled:
            item['state'] = toggled
        self.items.append(item)
        return item

    def button(self, name, x, y, w, h, show=None, icon=None, fill=None, color=INK, size=16, line=None, radius=6, kind='button', **more):
        if fill or line:
            self.box(x, y, w, h, fill, radius, line)
        if icon and show:
            whole = self.width(show, size) + 28
            left = x + (w - whole) / 2
            self.icon(left + 9, y + h / 2 + 1, icon, 17, color)
            self.text(left + 28, y + h / 2 - size * 0.68, show, size, color)
        elif icon:
            self.icon(x + w / 2, y + h / 2, icon, 18, color)
        else:
            self.text(x + w / 2, y + h / 2 - size * 0.68, show or name, size, color, middle=True)
        return self.name(kind, name, x, y, w, h, **more)

    def field(self, name, x, y, w, h, hint='', text='', enter=None, size=16, many=False, fill=WHITE, line=LINE, radius=6, weight='', **more):
        """A place to type. `enter` says what Enter does in it: send, line, go, or nothing."""
        self.box(x, y, w, h, fill, radius, line)
        now = self.state.get('texts', {}).get(name, text)
        cursor = self.state.get('focus', self.cursor) == name
        inside = w - 28
        lines = self.lines(now, inside, size, weight) if many else [now]
        tall = round(size * 1.5)
        # The end of the text is where the user types, so that stays in view.
        lines = lines[-max(1, (h - 12) // tall):] if many else lines
        top = y + 10 if many and h > tall * 2 else y + (h - tall) / 2
        if not now and hint:
            self.text(x + 14, top, hint, size, GREY, weight, inside)
        for i, part in enumerate(lines):
            if self.state.get('chosen') and cursor and part:
                self.box(x + 13, top + i * tall, min(inside, self.width(part, size, weight)) + 2, tall, '#a9d1ff')
            self.text(x + 14, top + i * tall, part, size, INK, weight, None if many else inside)
        if cursor:
            left = x + 15 + min(inside, self.width(lines[-1], size, weight))
            self.pen.line((left, top + (len(lines) - 1) * tall + 2, left, top + len(lines) * tall - 3), fill=INK, width=2)
        return self.name('field', name, x, y, w, h, text=text, enter=enter, **more)

    def thing(self, name, x, y, w, h):
        """Something in a picture without a name in the list. Only the judge knows where it is."""
        self.things.append({'name': name, 'x': x + w / 2, 'y': y + h / 2, 'width': w, 'height': h})

    # -- what each window has -------------------------------------------------------------

    def window(self, title, app, x=0, y=0, w=1920, h=1032, bar='#f3f3f3', ink=INK, body=WHITE, show=True):
        """A window with its bar, its title and its three buttons."""
        self.app, self.title = app, title
        if (x, y) != (0, 0):
            self.box(x - 2, y + 4, w + 4, h + 4, '#1b3f60', 10)
        self.box(x, y, w, h, body, 0 if (x, y) == (0, 0) else 8)
        self.box(x, y, w, 40, bar, 0 if (x, y) == (0, 0) else 8)
        if show:
            self.text(x + 16, y + 9, title, 15, ink, most=w - 260)
        for i, (name, icon) in enumerate([('Minimaliseren', 'minimise'), ('Maximaliseren', 'maximise'), ('Sluiten', 'close')]):
            self.icon(x + w - 118 + i * 46, y + 20, icon, 12, ink)
            self.name('button', name, x + w - 141 + i * 46, y, 46, 40, **({'goes': 'bureaublad'} if name != 'Maximaliseren' else {}))

    def taskbar(self):
        """The bar of Windows at the bottom. It is another program, so nothing in it is listed."""
        self.box(0, 1032, 1920, 48, '#e8eef5')
        for i, color in enumerate(['#0f6cbd', '#f2b632', '#3f8f4f', '#d9603b', '#5b5fc7', '#2f9fb5', '#444a55']):
            self.box(780 + i * 52, 1042, 28, 28, color, 7)
        for i, name in enumerate(['wifi', 'sound', 'battery']):
            self.icon(1716 + i * 26, 1056, name, 15)
        self.text(1812, 1036, '20:14', 13)
        self.text(1812, 1054, '26-12-2026', 13)

    # -- the result --------------------------------------------------------------------------

    def picture(self):
        file = io.BytesIO()
        self.image.resize(PICTURE, Image.LANCZOS).save(file, 'PNG', compress_level=4)
        return file.getvalue()

    def close_up(self, x, y, width, height):
        """A part of the screen from nearby with a red cross in the middle, as names.cs makes it."""
        scale = min(3.0, 1100 / max(width, height))
        large = self.image.crop((x, y, x + width, y + height)).resize((int(width * scale), int(height * scale)), Image.BICUBIC)
        pen = ImageDraw.Draw(large)
        cx, cy = large.width / 2, large.height / 2
        for color, thick in [('white', 7), ('red', 3)]:
            for a, b in [((-26, 0), (-6, 0)), ((6, 0), (26, 0)), ((0, -26), (0, -6)), ((0, 6), (0, 26))]:
                pen.line((cx + a[0], cy + a[1], cx + b[0], cy + b[1]), fill=color, width=thick)
        file = io.BytesIO()
        large.save(file, 'PNG', compress_level=4)
        return file.getvalue(), large.width, large.height

    def told(self):
        """What the reader of names would say, from top to bottom and from left to right."""
        return {
            'app': self.app, 'title': self.title, 'cursor': self.cursor, 'keys': self.keys,
            'items': sorted(self.items, key=lambda item: (item['y'], item['x'])), 'things': self.things,
        }
