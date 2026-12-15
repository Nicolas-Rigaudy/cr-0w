#!/usr/bin/env python3
"""Join animated clips (webp/gif) into one animated webp, played in order.

A verdict ask (Keep / Not yet) must carry ONE clip: with two image attachments the
Inbox shows them as option boards A and B, and the second clip reads as a rival design.
Usage: python3 scripts/clip-join.py OUT.webp CLIP [CLIP ...] [--gap 600]
"""
import argparse

from PIL import Image, ImageSequence

ap = argparse.ArgumentParser()
ap.add_argument('out')
ap.add_argument('clips', nargs='+')
ap.add_argument('--gap', type=int, default=600, help='ms to hold the last frame of each clip')
a = ap.parse_args()
frames, durs = [], []
for path in a.clips:
    im = Image.open(path)
    for f in ImageSequence.Iterator(im):
        frames.append(f.convert('RGB').copy())
        durs.append(f.info.get('duration') or im.info.get('duration') or 33)
    durs[-1] += a.gap
size = frames[0].size
frames = [f if f.size == size else f.resize(size) for f in frames]
frames[0].save(a.out, save_all=True, append_images=frames[1:], duration=durs, loop=0, lossless=True, method=4)
print(a.out, len(frames), 'frames', sum(durs), 'ms')
