"""Generate original tiny offline cartoon loops and still frames (Pillow)."""
from pathlib import Path
from math import sin, pi
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parents[1] / "public" / "fun-gifs"
OUT.mkdir(parents=True, exist_ok=True)
IDS = ["tabs", "toast", "loading", "plant", "socks", "pencil", "snack", "clock"]
BG = "#eae6fa"
INK = "#34345e"
PALETTE = ["#ffd077", "#ff9b88", "#91d7b6", "#a7a9ef", "#ffffff"]

def frame(kind, n):
    im = Image.new("RGB", (240, 152), BG)
    d = ImageDraw.Draw(im)
    y = round(4*sin(n*pi/6))
    def box(coords, color, radius=6):
        d.rounded_rectangle(coords, radius, fill=color, outline=INK, width=3)
    def line(points, color=INK, width=3):
        d.line(points, fill=color, width=width)
    def eyes(x, yy):
        for a in (x-11, x+11):
            d.ellipse((a-3, yy-3, a+3, yy+3), fill=INK)
        d.arc((x-7, yy+2, x+7, yy+13), 0, 180, fill=INK, width=2)
    d.ellipse((58, 126, 182, 137), fill="#cbc6e6")
    for x, yy in ((36,35),(200,25),(205,105),(29,110)):
        r = 3 + (n+x)%3
        line((x-r,yy,x+r,yy), "#b3a6dd",2)
        line((x,yy-r,x,yy+r), "#b3a6dd",2)
    if kind == "tabs":
        box((52,35,188,117), PALETTE[3])
        for k in range(1+n//3):
            box((64+k*20,45,91+k*20,60), PALETTE[k%4],3)
        box((62,61,178,107), PALETTE[4])
        eyes(120,83); box((42,117,198,125), PALETTE[3],3)
    elif kind == "toast":
        box((83,45+y,157,121+y), "#ca8957", 16)
        box((91,53+y,149,113+y), PALETTE[0], 12)
        eyes(120,81+y)
        for k in range(3):
            line((99+k*21,35-y,103+k*21,25-y), "#8abfff", 2)
    elif kind == "loading":
        box((45,70,195,95), PALETTE[4])
        box((50,75,186,90), PALETTE[2],4)
        d.arc((100,25,140,65), n*30, n*30+250, fill=INK, width=6)
        eyes(120,109)
    elif kind == "plant":
        box((88,89,152,125), "#f59880")
        line((120,90,120,43+y), "#427d68",5)
        d.ellipse((75,48+y,121,76+y), fill=PALETTE[2], outline=INK,width=2)
        d.ellipse((120,35+y,165,63+y), fill=PALETTE[2], outline=INK,width=2)
        eyes(120,103)
        d.ellipse((175,25+n*3,181,35+n*3),fill="#70a6e1")
    elif kind == "socks":
        for x, yy, c in ((74,0,PALETTE[1]),(135,-n*4,PALETTE[3])):
            box((x,41+yy,x+29,99+yy),c)
            box((x-19,84+yy,x+29,113+yy),c)
            eyes(x+10,65+yy)
    elif kind == "pencil":
        box((54,63,110,90), PALETTE[0],3)
        box((44,63,61,90), PALETTE[1],3)
        x=12+round(n*1.5)
        box((110+x,63+y,164+x,90+y), PALETTE[0],3)
        d.polygon([(164+x,63+y),(186+x,76+y),(164+x,90+y)],fill="#c59465",outline=INK)
        eyes(83,76)
        line((119,42,115,50,125,54,120,60),INK,2)
    elif kind == "snack":
        box((82,64,158,124),PALETTE[1],6)
        for x in (97,120,143): line((x,70,x,118),PALETTE[4],6)
        for k in range(8-(n//2)):
            x=91+(k%4)*19; yy=62-(k//4)*12
            d.ellipse((x-8,yy-8,x+8,yy+8),fill=PALETTE[0],outline=INK,width=2)
        eyes(120,93)
    else:
        d.ellipse((76,36,164,124),fill=PALETTE[4],outline=INK,width=4)
        line((120,80,120+int(28*sin(n*pi/6)),80-int(28*sin(n*pi/6+pi/2))),INK,4)
        line((120,80,102,70),INK,4)
        d.ellipse((116,76,124,84),fill=PALETTE[1])
        box((83,24+y,106,35+y), PALETTE[0],3)
        box((134,24-y,157,35-y), PALETTE[0],3)
    return im

for kind in IDS:
    frames = [frame(kind,n) for n in range(12)]
    frames[0].save(OUT / (kind + ".png"), optimize=True)
    frames[0].save(OUT / (kind + ".gif"), save_all=True, append_images=frames[1:], duration=110, loop=0, optimize=True, disposal=2)
