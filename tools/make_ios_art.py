"""Draws the iOS app icon (1024px, opaque) and launch-screen images for Stack Sort in code."""
from PIL import Image, ImageDraw
import pathlib
root = pathlib.Path(__file__).resolve().parent.parent
BG = (10, 16, 32)
COLS = [(230,159,0),(86,180,233),(0,158,115),(240,228,66),(0,114,178),(213,94,0),(204,121,167)]
def icon(size):
    im = Image.new('RGB', (size, size), BG); d = ImageDraw.Draw(im)
    # subtle vertical gradient
    for y in range(size):
        k = y / size; d.line([(0,y),(size,y)], fill=(int(10+18*k), int(16+22*k), int(32+40*k)))
    s = size/1024
    stacks = [[0,1,2],[3,0,4,1],[5,2,3]]  # three columns of blocks, middle one tallest
    bw, bh, gap = 220*s, 140*s, 18*s
    x0 = (size - 3*bw - 2*40*s)/2
    base = 850*s
    for ci, st in enumerate(stacks):
        x = x0 + ci*(bw+40*s)
        for bi, c in enumerate(st):
            y = base - (bi+1)*bh - bi*gap
            col = COLS[c]
            d.rounded_rectangle([x, y, x+bw, y+bh], radius=28*s, fill=col)
            hi = tuple(min(255, v+45) for v in col)
            d.rounded_rectangle([x+14*s, y+12*s, x+bw-14*s, y+40*s], radius=14*s, fill=hi)
    # falling block above the middle column
    x = x0 + (bw+40*s); y = 70*s
    d.rounded_rectangle([x, y, x+bw, y+bh], radius=28*s, fill=COLS[6])
    d.rounded_rectangle([x+14*s, y+12*s, x+bw-14*s, y+40*s], radius=14*s, fill=(235,170,205))
    return im
a = root/'ios/App/App/Assets.xcassets'
ic = icon(1024); assert ic.mode == 'RGB'
ic.save(a/'AppIcon.appiconset/AppIcon-512@2x.png')
sp = Image.new('RGB', (2732, 2732), BG); sp.paste(icon(560), ((2732-560)//2, (2732-560)//2))
for n in ['splash-2732x2732.png','splash-2732x2732-1.png','splash-2732x2732-2.png']:
    sp.save(a/'Splash.imageset'/n)
ic.save(root/'tools/icon-preview.png')
print('ok')
