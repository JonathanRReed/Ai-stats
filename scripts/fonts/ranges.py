"""Prints the unicode-range of each full face: the characters the file holds, minus those in its small file.
A browser cannot tell that a file lacks a character until it has fetched it, so a wider range would cost a download
for nothing. Copy the output into src/components/Layout.astro and public/fonts/fonts.css; scripts/font-ranges.test.ts
checks that the two agree. Usage: ranges.py SMALL_RANGE FILE..."""
import sys
from fontTools.ttLib import TTFont


def parse(text):
    chars = set()
    for part in text.split(','):
        first, _, last = part.removeprefix('U+').partition('-')
        chars.update(range(int(first, 16), int(last or first, 16) + 1))
    return chars


def ranges(chars):
    runs = []
    for char in sorted(chars):
        if runs and runs[-1][1] == char - 1:
            runs[-1][1] = char
        else:
            runs.append([char, char])
    return ','.join(f'U+{a:04X}' if a == b else f'U+{a:04X}-{b:04X}' for a, b in runs)


small = parse(sys.argv[1])
for path in sys.argv[2:]:
    held = set(TTFont(path, lazy=True).getBestCmap()) - small
    print(path, ranges(char for char in held if char >= 0x20), sep='\n')
