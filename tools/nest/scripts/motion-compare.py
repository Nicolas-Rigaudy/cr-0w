"""Side by side frames of a reference clip and a candidate clip at the same times (req_036).
Row pairs: reference on top, candidate below, each frame labelled with its time in ms. Use it before
any motion ask: "like W1" is judged here, frame against frame, not from memory.
Clips: .webm/.mp4 (ffmpeg) or animated .webp/.gif. Crop: x,y,w,h in source pixels.
Usage: python3 scripts/motion-compare.py OUT.png --ref CLIP [--ref-crop x,y,w,h] [--ref-t0 MS]
       --cand CLIP [--cand-crop ...] [--cand-t0 MS] [--step 100] [--until 2400] [--width 360]
"""
import argparse
import os
import subprocess
import tempfile

from PIL import Image, ImageDraw


def frames(path):
    """[(t_ms, Image)] for the clip."""
    if path.endswith(('.webm', '.mp4', '.mov')):
        with tempfile.TemporaryDirectory() as d:
            subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-vf', 'fps=50', f'{d}/f%05d.png'], check=True)
            names = sorted(os.listdir(d))
            return [(i * 20, Image.open(f'{d}/{n}').convert('RGB')) for i, n in enumerate(names)]
    im, out, t = Image.open(path), [], 0
    for i in range(im.n_frames):
        im.seek(i); out.append((t, im.convert('RGB').copy())); t += im.info.get('duration') or 33
    return out

def at(fs, t):
    best = fs[0][1]
    for ft, f in fs:
        if ft <= t: best = f
        else: break
    return best

def prep(img, crop, w):
    if crop: x, y, cw, ch = map(int, crop.split(',')); img = img.crop((x, y, x + cw, y + ch))
    return img.resize((w, round(img.height * w / img.width)))

p = argparse.ArgumentParser()
p.add_argument('out'); p.add_argument('--ref', required=True); p.add_argument('--cand', required=True)
p.add_argument('--ref-crop'); p.add_argument('--cand-crop')
p.add_argument('--ref-t0', type=int, default=0); p.add_argument('--cand-t0', type=int, default=0)
p.add_argument('--step', type=int, default=100); p.add_argument('--until', type=int, default=2400)
p.add_argument('--width', type=int, default=360); p.add_argument('--cols', type=int, default=6)
a = p.parse_args()
R, C = frames(a.ref), frames(a.cand)
ts = list(range(0, a.until + 1, a.step))
cells = [(t, prep(at(R, a.ref_t0 + t), a.ref_crop, a.width), prep(at(C, a.cand_t0 + t), a.cand_crop, a.width)) for t in ts]
rh, ch = cells[0][1].height, cells[0][2].height
rows = -(-len(cells) // a.cols)
sheet = Image.new('RGB', (a.width * a.cols, rows * (rh + ch + 6)), (60, 60, 0))
for i, (t, r, c) in enumerate(cells):
    x, y = (i % a.cols) * a.width, (i // a.cols) * (rh + ch + 6)
    sheet.paste(r, (x, y)); sheet.paste(c, (x, y + rh))
    d = ImageDraw.Draw(sheet)
    d.text((x + 4, y + 2), f'REF {t}', fill=(255, 220, 0)); d.text((x + 4, y + rh + 2), f'NEW {t}', fill=(0, 255, 200))
sheet.save(a.out); print(a.out, sheet.size)
