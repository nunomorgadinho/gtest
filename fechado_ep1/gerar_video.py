#!/usr/bin/env python3
"""FECHADO, Episodio 1: O Primeiro Dia.

Gera o video animado (com legendas gravadas na imagem), o ficheiro .srt
e o guiao em Markdown. As falas tem pausas para gravar as vozes por cima.

Uso: python3 gerar_video.py   (precisa de numpy, Pillow e ffmpeg)
"""
import math
import os
import random
import subprocess
import wave

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H, FPS = 1280, 720, 24
SR = 44100
OUT = os.path.dirname(os.path.abspath(__file__))
NOME_VOZES = "________"  # escreve aqui o teu nome para os creditos

F_B = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
F_R = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
F_S = "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf"
_fc = {}


def font(p, s):
    if (p, s) not in _fc:
        _fc[(p, s)] = ImageFont.truetype(p, s)
    return _fc[(p, s)]


SKIN = (236, 188, 150)
HAIR = (58, 40, 30)
SHIRT = (70, 110, 170)
PANTS = (50, 55, 72)
COLORS = {
    "NARRADOR": (150, 200, 255),
    "RUI": (255, 220, 90),
    "RÁDIO": (140, 255, 160),
    "TELEMÓVEL": (210, 210, 210),
    "SOM": (255, 160, 80),
    "VOZ": (255, 120, 120),
}


def clamp(x, a=0.0, b=1.0):
    return max(a, min(b, x))


def ease(x):
    x = clamp(x)
    return x * x * (3 - 2 * x)


def seg(t, a, b):
    return ease((t - a) / (b - a))


def lerp(a, b, x):
    return a + (b - a) * x


# ---------------------------------------------------------------- personagem
def person(d, x, y, s=1.0, mouth=0.0, blink=False, arm_l=0.15, arm_r=0.15,
           shirt=SHIRT, eyes_only=False):
    hip = y - 110 * s
    sh = hip - 130 * s
    hc = sh - 52 * s
    hr = 42 * s
    if eyes_only:
        for ex in (-15, 15):
            d.ellipse([x + ex * s - 4, hc - 6, x + ex * s + 4, hc + 4], fill=(240, 240, 240))
        return
    for dx, fx in ((-20, -24), (20, 24)):
        d.line([(x + dx * s, hip), (x + fx * s, y - 8 * s)], fill=PANTS, width=int(28 * s))
        d.ellipse([x + fx * s - 20 * s, y - 16 * s, x + fx * s + 20 * s, y + 2 * s], fill=(35, 30, 30))
    L = 112 * s
    for side, a in ((-1, arm_l), (1, arm_r)):
        sx, sy = x + side * 44 * s, sh + 14 * s
        ex, ey = sx + side * math.sin(a) * L, sy + math.cos(a) * L
        d.line([(sx, sy), (ex, ey)], fill=shirt, width=int(22 * s))
        d.ellipse([ex - 12 * s, ey - 12 * s, ex + 12 * s, ey + 12 * s], fill=SKIN)
    d.rounded_rectangle([x - 48 * s, sh, x + 48 * s, hip + 12 * s], radius=int(22 * s), fill=shirt)
    d.rectangle([x - 11 * s, sh - 16 * s, x + 11 * s, sh + 4 * s], fill=SKIN)
    d.ellipse([x - hr, hc - hr, x + hr, hc + hr], fill=SKIN)
    d.chord([x - hr - 3, hc - hr - 6, x + hr + 3, hc + hr * 0.6], 180, 360, fill=HAIR)
    d.ellipse([x - hr - 4, hc - 6 * s, x - hr + 8 * s, hc + 12 * s], fill=SKIN)
    d.ellipse([x + hr - 8 * s, hc - 6 * s, x + hr + 4, hc + 12 * s], fill=SKIN)
    for ex in (-15, 15):
        cx = x + ex * s
        if blink:
            d.line([(cx - 6 * s, hc), (cx + 6 * s, hc)], fill=(40, 30, 30), width=max(2, int(3 * s)))
        else:
            d.ellipse([cx - 5 * s, hc - 7 * s, cx + 5 * s, hc + 6 * s], fill=(35, 28, 28))
        d.line([(cx - 9 * s, hc - 15 * s), (cx + 8 * s, hc - 16 * s)], fill=HAIR, width=max(2, int(4 * s)))
    my = hc + 20 * s
    if mouth > 0.08:
        hgt = (3 + 13 * mouth) * s
        d.ellipse([x - 9 * s, my - hgt / 2, x + 9 * s, my + hgt / 2], fill=(120, 40, 45))
    else:
        d.arc([x - 10 * s, my - 8 * s, x + 10 * s, my + 4 * s], 20, 160, fill=(120, 50, 50), width=max(2, int(3 * s)))


def talk_mouth(T):
    return (0.5 + 0.5 * math.sin(T * 17)) * (0.65 + 0.35 * math.sin(T * 5.3))


def blinking(T):
    return (T % 3.7) < 0.13


# -------------------------------------------------------------- utilitarios
_bg = {}


def cached(name, fn):
    if name not in _bg:
        _bg[name] = fn()
    return _bg[name]


def vgrad(w, h, top, bot):
    a = np.linspace(0, 1, h)[:, None, None]
    arr = (np.array(top)[None, None, :] * (1 - a) + np.array(bot)[None, None, :] * a)
    arr = np.repeat(arr, w, axis=1).astype(np.uint8)
    return Image.fromarray(arr, "RGB")


def room(wall, floor, floor_y=560):
    im = vgrad(W, H, wall, tuple(int(c * 0.82) for c in wall))
    d = ImageDraw.Draw(im)
    d.rectangle([0, floor_y, W, H], fill=floor)
    for i in range(0, W, 140):
        d.line([(i, floor_y), (i - 80, H)], fill=tuple(int(c * 0.85) for c in floor), width=2)
    d.rectangle([0, floor_y - 14, W, floor_y], fill=tuple(int(c * 0.9) for c in wall))
    return im


def fog_region(w, h, t, seed, base=(165, 170, 176), n=26, alpha=55):
    im = Image.new("RGB", (w, h), base)
    d = ImageDraw.Draw(im, "RGBA")
    rnd = random.Random(seed)
    for _ in range(n):
        bw, bh = rnd.uniform(0.3, 0.8) * w, rnd.uniform(0.15, 0.45) * h
        sp = rnd.uniform(6, 22) * (1 if rnd.random() < 0.7 else -1)
        x = ((rnd.uniform(0, w + bw) + sp * t) % (w + bw)) - bw
        y = rnd.uniform(-bh / 2, h - bh / 2)
        g = rnd.randint(200, 245)
        d.ellipse([x, y, x + bw, y + bh], fill=(g, g, g + 4, alpha))
    return im.filter(ImageFilter.GaussianBlur(10))


_masks = {}


def glow_mask(r):
    if r not in _masks:
        yy, xx = np.mgrid[0:2 * H, 0:2 * W]
        dist = np.hypot(xx - W, yy - H)
        v = 218 * np.clip((dist - r * 0.25) / (r * 0.75), 0, 1) ** 1.15
        _masks[r] = Image.fromarray(v.astype(np.uint8), "L")
    return _masks[r]


BLACK = Image.new("RGB", (W, H), (0, 0, 0))


def darken_with_light(img, cx, cy, r):
    m = glow_mask(r).crop((W - int(cx), H - int(cy), 2 * W - int(cx), 2 * H - int(cy)))
    return Image.composite(BLACK, img, m)


def darken_full(img, level):
    return Image.blend(img, BLACK, level)


def badge(d, text):
    f = font(F_B, 22)
    w = d.textlength(text, font=f)
    d.rounded_rectangle([24, 22, 24 + w + 28, 60], radius=10, fill=(0, 0, 0, 150))
    d.text((38, 28), text, font=f, fill=(255, 255, 255))


def candle(d, x, y, T):
    d.rectangle([x - 9, y - 40, x + 9, y], fill=(245, 240, 225))
    d.rectangle([x - 22, y, x + 22, y + 8], fill=(150, 120, 80))
    fl = 1 + 0.15 * math.sin(T * 23) + 0.1 * math.sin(T * 9)
    d.ellipse([x - 7, y - 40 - 26 * fl, x + 7, y - 38], fill=(255, 200, 80))
    d.ellipse([x - 3, y - 40 - 14 * fl, x + 3, y - 39], fill=(255, 250, 220))


# ------------------------------------------------------------------- cenas
def s_title(img, d, t, c):
    def bg():
        im = vgrad(W, H, (10, 14, 35), (40, 45, 70))
        dd = ImageDraw.Draw(im)
        rnd = random.Random(3)
        for _ in range(90):
            x, y = rnd.randint(0, W), rnd.randint(0, 380)
            dd.point((x, y), fill=(200, 200, 230))
        dd.polygon([(440, 420), (640, 270), (840, 420)], fill=(12, 12, 18))
        dd.rectangle([470, 420, 810, 640], fill=(16, 16, 24))
        dd.rectangle([0, 640, W, H], fill=(14, 16, 22))
        dd.rectangle([600, 520, 680, 640], fill=(8, 8, 12))
        return im
    img.paste(cached("title", bg))
    d.rectangle([700, 460, 770, 515], fill=(255, 205, 110) if (t % 5) > 0.15 else (80, 60, 30))
    fog = fog_region(W, 220, t, 7, base=(30, 34, 50), n=18, alpha=40)
    m = Image.linear_gradient("L").resize((W, 220))
    img.paste(fog, (0, 500), m)
    a = int(255 * seg(t, 0.8, 2.6))
    f = font(F_S, 130)
    tw = d.textlength("FECHADO", font=f)
    d.text(((W - tw) / 2, 90), "FECHADO", font=f, fill=(235, 235, 240, a))
    f2 = font(F_R, 34)
    s = "Episódio 1: O Primeiro Dia"
    d.text(((W - d.textlength(s, font=f2)) / 2, 245), s, font=f2, fill=(255, 210, 120, int(255 * seg(t, 3, 4.5))))


def s_bedroom(img, d, t, c):
    def bg():
        im = room((214, 200, 175), (150, 110, 80))
        dd = ImageDraw.Draw(im)
        dd.rectangle([110, 110, 430, 410], fill=(250, 240, 210))
        for i in range(8):
            x = 110 + i * 40
            dd.rectangle([x, 100, x + 40, 420], fill=(222, 170, 160) if i % 2 else (210, 158, 150))
        dd.rectangle([95, 92, 445, 104], fill=(110, 80, 60))
        dd.rectangle([560, 440, 660, 560], fill=(140, 95, 60))
        dd.rectangle([575, 470, 645, 480], fill=(110, 70, 45))
        dd.rectangle([700, 380, 720, 560], fill=(120, 80, 50))
        dd.rectangle([700, 450, 1200, 540], fill=(130, 88, 55))
        dd.rectangle([720, 425, 1190, 455], fill=(245, 245, 240))
        dd.rounded_rectangle([1070, 395, 1180, 440], radius=16, fill=(255, 255, 255))
        return im
    img.paste(cached("bed", bg))
    lying = t < 11.5
    d.rounded_rectangle([582, 395, 642, 440], radius=8, fill=(40, 40, 45))
    on = t > 10 or int(t * 3) % 2 == 0
    d.text((590, 407), "08:00", font=font(F_B, 15), fill=(255, 60, 60) if on else (90, 30, 30))
    if t < 10 and int(t * 4) % 2 == 0:
        for k in (-1, 1):
            d.line([(612 + k * 40, 390), (612 + k * 52, 378)], fill=(60, 60, 60), width=3)
            d.line([(612 + k * 44, 405), (612 + k * 60, 402)], fill=(60, 60, 60), width=3)
    if lying:
        hx, hy = 1115, 408
        d.ellipse([hx - 36, hy - 36, hx + 36, hy + 36], fill=SKIN)
        d.chord([hx - 39, hy - 42, hx + 39, hy + 22], 180, 360, fill=HAIR)
        if t > 9 and not blinking(c["T"]):
            d.ellipse([hx - 18, hy - 6, hx - 8, hy + 5], fill=(35, 28, 28))
            d.ellipse([hx + 8, hy - 6, hx + 18, hy + 5], fill=(35, 28, 28))
        else:
            d.line([(hx - 19, hy), (hx - 7, hy)], fill=(40, 30, 30), width=3)
            d.line([(hx + 7, hy), (hx + 19, hy)], fill=(40, 30, 30), width=3)
        breathe = 4 * math.sin(t * 1.6)
        d.rounded_rectangle([720, 418 - breathe, 1080, 470], radius=30, fill=(90, 130, 110))
    else:
        d.rounded_rectangle([1000, 440, 1190, 470], radius=20, fill=(90, 130, 110))
        x = lerp(880, 800, seg(t, 12, 15))
        person(d, x, 655, 1.0, talk_mouth(c["T"]) if c["talk"] else 0, blinking(c["T"]),
               arm_l=0.15 + (0.9 * seg(t, 11.5, 12.5) * (1 - seg(t, 14, 15))), shirt=(120, 150, 190))
    badge(d, "DIA 1 · 08:00")


def s_kitchen(img, d, t, c):
    def bg():
        im = room((200, 220, 210), (120, 120, 125), floor_y=600)
        dd = ImageDraw.Draw(im)
        for y in range(330, 470, 28):
            for x in range(0, W, 28):
                dd.rectangle([x, y, x + 26, y + 26], fill=(225, 235, 232))
        for x in range(60, 1240, 220):
            dd.rectangle([x, 80, x + 200, 260], fill=(170, 130, 95))
            dd.rectangle([x + 90, 160, x + 110, 172], fill=(90, 70, 50))
        dd.rectangle([0, 470, W, 490], fill=(90, 90, 95))
        dd.rectangle([0, 490, W, 600], fill=(170, 130, 95))
        for x in range(0, W, 160):
            dd.line([(x, 490), (x, 600)], fill=(130, 100, 70), width=3)
        dd.rectangle([180, 360, 290, 470], fill=(40, 40, 45))
        dd.rectangle([205, 420, 265, 455], fill=(20, 20, 22))
        dd.rounded_rectangle([420, 395, 570, 470], radius=12, fill=(150, 60, 50))
        for i in range(5):
            dd.ellipse([435 + i * 12, 415, 443 + i * 12, 423], fill=(70, 30, 25))
        dd.ellipse([520, 410, 552, 442], fill=(230, 220, 190))
        dd.line([(470, 395), (440, 355)], fill=(60, 60, 60), width=3)
        return im
    img.paste(cached("kitchen", bg))
    if t > 3:
        mx, my = 640, 440
        d.rectangle([mx, my, mx + 34, my + 30], fill=(250, 250, 250))
        d.arc([mx + 26, my + 5, mx + 46, my + 25], 270, 90, fill=(250, 250, 250), width=4)
        if t > 5:
            for k in range(3):
                pts = [(mx + 8 + k * 9 + 4 * math.sin(t * 3 + j + k), my - 6 - j * 7) for j in range(5)]
                d.line(pts, fill=(255, 255, 255, 140), width=2)
    if 13 <= t < 16.5 or 0 < (t - 9) < 0.6:
        for k in range(3):
            r = 30 + ((t * 60 + k * 25) % 75)
            d.arc([495 - r, 432 - r, 495 + r, 432 + r], 300, 60, fill=(80, 80, 80, int(200 * (1 - (r - 30) / 75))), width=3)
    person(d, 820, 680, 1.0, talk_mouth(c["T"]) if c["talk"] else 0, blinking(c["T"]),
           arm_l=0.15 + 0.6 * (8 < t < 12), shirt=(120, 150, 190))
    badge(d, "DIA 1 · 08:12")


def door(d, ox, oy, knob_dy=0):
    d.rectangle([505 + ox, 125 + oy, 775 + ox, 560 + oy], fill=(90, 60, 40))
    d.rectangle([520 + ox, 140 + oy, 760 + ox, 560 + oy], fill=(130, 85, 55))
    for (a, b, cc, e) in ((545, 165, 735, 330), (545, 360, 735, 540)):
        d.rectangle([a + ox, b + oy, cc + ox, e + oy], outline=(100, 65, 40), width=6)
    d.ellipse([722 + ox, 345 + oy + knob_dy, 744 + ox, 367 + oy + knob_dy], fill=(215, 180, 80))
    d.rectangle([727 + ox, 380 + oy, 739 + ox, 395 + oy], fill=(60, 50, 40))


def hallway_bg():
    im = room((190, 175, 160), (110, 80, 60))
    dd = ImageDraw.Draw(im)
    dd.rectangle([140, 150, 160, 560], fill=(80, 60, 45))
    dd.ellipse([110, 150, 190, 175], fill=(80, 60, 45))
    dd.rounded_rectangle([118, 180, 182, 330], radius=20, fill=(140, 70, 60))
    dd.rectangle([520, 545, 760, 560], fill=(150, 130, 110))
    dd.rectangle([960, 150, 1160, 290], fill=(225, 215, 195))
    dd.rectangle([970, 160, 1150, 280], fill=(140, 170, 150))
    dd.polygon([(980, 270), (1040, 200), (1090, 250), (1120, 220), (1145, 270)], fill=(90, 120, 100))
    return im


def s_door(img, d, t, c):
    img.paste(cached("hall", hallway_bg))
    tug = 0
    if 8 < t < 11:
        tug = 6 * math.sin(t * 10)
    elif 13 < t < 17:
        tug = 16 * math.sin(t * 14)
    elif 19 < t < 23:
        tug = 4 * math.sin(t * 8)
    door(d, 0, 0, knob_dy=3 * math.sin(t * 20) if 19 < t < 23 else 0)
    x = lerp(980, 830, seg(t, 5, 8)) + tug
    if t > 30:
        x = lerp(830, 900, seg(t, 30, 32))
    arm = 1.25 if 8 < t < 30 else 0.15
    person(d, x, 665, 1.0, talk_mouth(c["T"]) if c["talk"] else 0, blinking(c["T"]),
           arm_l=arm, shirt=(70, 110, 170))
    if 8 < t < 11 or 13 < t < 17:
        d.text((x - 12, 230), "!", font=font(F_B, 60), fill=(220, 40, 40))
    badge(d, "DIA 1 · 08:31")


def s_window(img, d, t, c):
    def bg():
        im = room((175, 185, 198), (95, 90, 100))
        dd = ImageDraw.Draw(im)
        dd.rectangle([270, 70, 930, 510], fill=(235, 235, 235))
        dd.rectangle([250, 500, 950, 525], fill=(220, 220, 220))
        return im
    img.paste(cached("window", bg))
    fog = fog_region(620, 400, t, 11)
    img.paste(fog, (290, 90))
    if 26 < t < 34:
        p = (t - 26) / 8
        sx = lerp(330, 860, p)
        dd = ImageDraw.Draw(img, "RGBA")
        a = int(70 * math.sin(p * math.pi))
        dd.ellipse([sx - 22, 250, sx + 22, 295], fill=(50, 50, 55, a))
        dd.rounded_rectangle([sx - 32, 290, sx + 32, 470], radius=25, fill=(50, 50, 55, a))
    d.rectangle([594, 90, 606, 490], fill=(235, 235, 235))
    d.rectangle([290, 284, 910, 296], fill=(235, 235, 235))
    if t > 13:
        fa = int(120 * seg(t, 13, 17))
        for (cx, cy) in ((290, 90), (910, 90), (290, 490), (910, 490)):
            for r in (40, 60, 80):
                d.arc([cx - r, cy - r, cx + r, cy + r], 0, 360, fill=(255, 255, 255, fa), width=2)
    shout = 20 < t < 24
    bounce = 6 * abs(math.sin(t * 9)) if shout else 0
    person(d, 1060, 665 - bounce, 1.0, talk_mouth(c["T"]) * (1.3 if shout else 1) if c["talk"] else 0,
           blinking(c["T"]), arm_l=2.6 if shout else (1.3 if 13 < t < 18 else 0.15),
           arm_r=2.6 if shout else 0.15)
    badge(d, "DIA 1 · 08:35")


def s_phone(img, d, t, c):
    img.paste(cached("phonebg", lambda: vgrad(W, H, (60, 70, 95), (25, 28, 40)).filter(ImageFilter.GaussianBlur(4))))
    shake = 3 * math.sin(t * 30) if 23 < t < 28 else 0
    ox = shake
    d.ellipse([400 + ox, 520, 900 + ox, 900], fill=SKIN)
    d.rounded_rectangle([490 + ox, 90, 790 + ox, 690], radius=36, fill=(20, 20, 24))
    sx0, sy0, sx1, sy1 = 508 + ox, 130, 772 + ox, 650
    flick = 23 < t and int(t * 7) % 5 == 0
    d.rectangle([sx0, sy0, sx1, sy1], fill=(10, 10, 12) if flick else (238, 240, 245))
    fs, fm, fb = font(F_R, 16), font(F_R, 22), font(F_B, 28)
    if not flick:
        d.text((sx0 + 12, sy0 + 8), "08:41", font=fs, fill=(30, 30, 30))
        d.text((sx1 - 92, sy0 + 8), "Sem rede", font=fs, fill=(200, 40, 40))
        if t < 8:
            d.text((sx0 + 20, sy0 + 50), "Contactos", font=fb, fill=(20, 20, 20))
            for i, n in enumerate(["Mãe", "Trabalho", "Joana", "Pedro", "Vizinho (2.º Esq.)"]):
                y = sy0 + 110 + i * 62
                if i == 0 and t > 4:
                    d.rectangle([sx0, y - 10, sx1, y + 44], fill=(205, 225, 250))
                d.ellipse([sx0 + 18, y, sx0 + 52, y + 34], fill=(120, 150, 200))
                d.text((sx0 + 66, y + 4), n, font=fm, fill=(20, 20, 20))
        elif t < 14:
            cx, cy = (sx0 + sx1) / 2, 330
            for i in range(4):
                d.rectangle([cx - 50 + i * 26, cy + 30 - i * 20, cx - 32 + i * 26, cy + 40], outline=(150, 150, 150), width=3)
            d.line([(cx - 60, cy - 40), (cx + 60, cy + 60)], fill=(210, 40, 40), width=8)
            for txt, y, f in (("Sem rede", 420, fb), ("Wi-Fi: indisponível", 465, fm)):
                d.text((cx - d.textlength(txt, font=f) / 2, y), txt, font=f, fill=(40, 40, 40))
        elif t < 18:
            cx = (sx0 + sx1) / 2
            dots = "." * (1 + int(t * 3) % 3)
            for txt, y, f in (("112", 230, font(F_B, 60)), ("A ligar" + dots, 320, fm)):
                d.text((cx - d.textlength(txt, font=f) / 2, y), txt, font=f, fill=(30, 30, 30))
            d.ellipse([cx - 40, 520, cx + 40, 600], fill=(210, 50, 50))
        else:
            cx = (sx0 + sx1) / 2
            col = (210, 40, 40) if t < 23 else (150, 90, 90)
            d.ellipse([cx - 55, 220, cx + 55, 330], outline=col, width=8)
            d.line([(cx - 30, 245), (cx + 30, 305)], fill=col, width=8)
            d.line([(cx + 30, 245), (cx - 30, 305)], fill=col, width=8)
            for txt, y in (("Chamada", 370), ("falhada", 405)):
                d.text((cx - d.textlength(txt, font=fb) / 2, y), txt, font=fb, fill=col)
    d.ellipse([700 + ox, 470, 800 + ox, 560], fill=SKIN)
    badge(d, "DIA 1 · 08:41")


def s_radio(img, d, t, c):
    img.paste(cached("radiobg", lambda: room((120, 135, 130), (70, 70, 75))))
    d.rounded_rectangle([170, 260, 690, 560], radius=30, fill=(120, 75, 45))
    d.rounded_rectangle([190, 280, 670, 540], radius=22, fill=(140, 90, 55))
    for yy in range(310, 520, 22):
        for xx in range(215, 430, 22):
            d.ellipse([xx, yy, xx + 10, yy + 10], fill=(70, 45, 30))
    d.rounded_rectangle([460, 310, 650, 380], radius=8, fill=(240, 225, 180))
    for k in range(9):
        d.line([(475 + k * 20, 315), (475 + k * 20, 330)], fill=(80, 60, 40), width=2)
    nx = 490 + 120 * (0.5 + 0.5 * math.sin(t * 0.6))
    d.line([(nx, 312), (nx, 378)], fill=(200, 30, 30), width=3)
    d.ellipse([480, 410, 540, 470], fill=(60, 40, 25))
    d.ellipse([570, 410, 630, 470], fill=(60, 40, 25))
    lamp = (255, 40, 40) if int(t * 2) % 2 == 0 and t < 26 else (90, 30, 30)
    d.ellipse([600, 230, 630, 260], fill=lamp)
    d.line([(250, 260), (200, 160)], fill=(60, 60, 60), width=4)
    if 2 < t < 26:
        for k in range(4):
            r = 40 + ((t * 70 + k * 30) % 120)
            d.arc([430 - r, 410 - r, 430 + r, 410 + r], 320, 40, fill=(140, 255, 160, int(220 * (1 - (r - 40) / 120))), width=4)
        if int(t * 2) % 2 == 0:
            d.text((185, 200), "AVISO DE EMERGÊNCIA", font=font(F_B, 28), fill=(255, 70, 70))
    lean = seg(t, 5, 8)
    person(d, lerp(1060, 940, lean), 670, 1.0, talk_mouth(c["T"]) if c["talk"] else 0,
           blinking(c["T"]), arm_l=0.15 + 0.5 * lean)
    badge(d, "DIA 1 · 09:03")


INV = [
    (13.0, "6 latas de atum", (150, 140, 470, 250)),
    (14.6, "2 pacotes de massa", (150, 290, 360, 390)),
    (18.0, "½ pacote de arroz", (370, 290, 520, 390)),
    (19.3, "Bolachas", (530, 290, 690, 390)),
    (20.6, "1 frasco de pickles", (150, 440, 270, 530)),
    (29.0, "4 garrafas de água", (300, 425, 680, 530)),
]


def s_pantry(img, d, t, c):
    def bg():
        im = room((200, 190, 170), (120, 95, 70), floor_y=620)
        dd = ImageDraw.Draw(im)
        dd.rectangle([120, 110, 710, 620], fill=(110, 75, 50))
        dd.rectangle([135, 125, 695, 605], fill=(160, 125, 90))
        for y in (255, 395, 535):
            dd.rectangle([125, y, 705, y + 14], fill=(110, 75, 50))
        for i in range(6):
            x = 160 + i * 50
            dd.rectangle([x, 175, x + 40, 255], fill=(170, 175, 185))
            dd.rectangle([x, 195, x + 40, 235], fill=(40, 90, 160))
        for i in range(2):
            x = 165 + i * 95
            dd.rectangle([x, 300, x + 80, 395], fill=(230, 180, 40))
            dd.rectangle([x + 10, 320, x + 70, 350], fill=(200, 50, 40))
        dd.polygon([(385, 395), (395, 330), (505, 330), (510, 395)], fill=(240, 235, 225))
        dd.rectangle([545, 345, 675, 395], fill=(160, 90, 50))
        dd.rectangle([170, 455, 250, 535], fill=(140, 180, 90))
        dd.rectangle([180, 445, 240, 458], fill=(200, 200, 60))
        for i in range(4):
            x = 320 + i * 90
            dd.rounded_rectangle([x, 440, x + 50, 535], radius=14, fill=(170, 210, 240))
            dd.rectangle([x + 15, 425, x + 35, 442], fill=(40, 100, 200))
        dd.rectangle([800, 90, 1190, 660], fill=(110, 80, 50))
        dd.rectangle([815, 115, 1175, 645], fill=(250, 248, 240))
        dd.rounded_rectangle([945, 80, 1045, 120], radius=8, fill=(160, 160, 165))
        dd.text((840, 140), "INVENTÁRIO: DIA 1", font=font(F_B, 26), fill=(30, 30, 30))
        dd.line([(840, 178), (1150, 178)], fill=(30, 30, 30), width=2)
        return im
    img.paste(cached("pantry", bg))
    fh = font(F_R, 24)
    for i, (ts, txt, box) in enumerate(INV):
        if t >= ts:
            y = 205 + i * 58
            d.rectangle([840, y, 864, y + 24], outline=(40, 40, 40), width=2)
            if t >= ts + 0.4:
                d.line([(843, y + 12), (851, y + 21), (866, y - 3)], fill=(30, 140, 60), width=4)
            d.text((880, y - 2), txt, font=fh, fill=(30, 30, 60))
            if t < ts + 2.2:
                pulse = int(4 + 3 * math.sin(t * 10))
                d.rectangle(box, outline=(255, 210, 0), width=pulse)
    if t > 36:
        f = font(F_B, 30)
        d.text((850, 575), "Total: ~7 dias", font=f, fill=(200, 30, 30))
        w = d.textlength("Total: ~7 dias", font=f)
        d.line([(850, 615), (850 + w * seg(t, 36, 37.5), 615)], fill=(200, 30, 30), width=4)
    badge(d, "DIA 1 · 11:20")


def s_bath(img, d, t, c):
    def bg():
        im = Image.new("RGB", (W, H), (225, 235, 240))
        dd = ImageDraw.Draw(im)
        for y in range(0, 600, 60):
            dd.line([(0, y), (W, y)], fill=(195, 210, 220), width=2)
        for x in range(0, W, 60):
            dd.line([(x, 0), (x, 600)], fill=(195, 210, 220), width=2)
        dd.rectangle([0, 600, W, H], fill=(150, 160, 170))
        dd.rectangle([300, 270, 320, 345], fill=(170, 170, 175))
        dd.rectangle([280, 330, 360, 350], fill=(190, 190, 195))
        return im
    img.paste(cached("bath", bg))
    lvl = seg(t, 1, 22)
    d.rounded_rectangle([240, 390, 860, 620], radius=40, fill=(250, 250, 252))
    d.rounded_rectangle([265, 410, 835, 600], radius=30, fill=(215, 225, 232))
    top = lerp(598, 425, lvl)
    if lvl > 0.01:
        d.rounded_rectangle([268, top, 832, 598], radius=26, fill=(110, 170, 220))
        d.line([(275, top + 2 + 2 * math.sin(t * 4)), (825, top + 2 - 2 * math.sin(t * 4))], fill=(170, 210, 240), width=3)
    flowing = t < 19 or (19 <= t < 22 and int(t * 6) % 2 == 0)
    if flowing:
        d.rectangle([343, 350, 355, top], fill=(130, 190, 235))
    person(d, 1030, 670, 1.0, talk_mouth(c["T"]) if c["talk"] else 0, blinking(c["T"]),
           arm_l=0.15 + 0.7 * (15 < t < 20))
    badge(d, "DIA 1 · 14:05")


def living_bg():
    im = room((150, 140, 130), (90, 70, 60))
    dd = ImageDraw.Draw(im)
    dd.rectangle([120, 90, 420, 330], fill=(230, 230, 230))
    dd.rectangle([135, 105, 405, 315], fill=(95, 100, 110))
    dd.line([(270, 105), (270, 315)], fill=(230, 230, 230), width=8)
    dd.rounded_rectangle([120, 420, 600, 580], radius=30, fill=(110, 60, 70))
    dd.rounded_rectangle([140, 380, 580, 470], radius=26, fill=(130, 75, 85))
    dd.rectangle([720, 260, 732, 600], fill=(60, 60, 60))
    dd.ellipse([690, 590, 762, 606], fill=(50, 50, 50))
    dd.polygon([(680, 260), (772, 260), (750, 200), (702, 200)], fill=(230, 210, 160))
    dd.rectangle([800, 500, 940, 515], fill=(110, 75, 50))
    dd.rectangle([815, 515, 825, 600], fill=(110, 75, 50))
    dd.rectangle([915, 515, 925, 600], fill=(110, 75, 50))
    return im


def s_evening(img, d, t, c):
    img.paste(cached("living", living_bg))
    T = c["T"]
    person(d, 1060, 670, 1.0, talk_mouth(T) if c["talk"] else 0, blinking(T),
           arm_l=0.15 + 0.6 * (14 < t < 19))
    lit = t > 17.5
    if t < 8:
        d.ellipse([650, 180, 800, 300], fill=(255, 240, 180, 60))
        out = darken_full(img, 0.15)
    elif t < 11:
        out = darken_full(img, 0.15 if random.Random(int(t * 12)).random() < 0.5 else 0.78)
    elif not lit:
        out = darken_full(img, 0.88)
        if not blinking(T):
            person(ImageDraw.Draw(out), 1060, 670, 1.0, eyes_only=True)
    else:
        r = 250 + int(15 * math.sin(T * 13)) // 15 * 15
        r = max(235, min(265, r))
        out = darken_with_light(img, 870, 460, r)
    img.paste(out)
    d2 = ImageDraw.Draw(img, "RGBA")
    if lit:
        candle(d2, 870, 500, T)
    badge(d2, "DIA 1 · 19:47")


def s_knock(img, d, t, c):
    img.paste(cached("hall", hallway_bg))
    T = c["T"]
    knocks = (6.0, 6.6, 7.2, 25.4, 25.9)
    sh = 0
    for k in knocks:
        if 0 <= t - k < 0.18:
            sh = 4 * math.sin((t - k) * 90)
    door(d, sh, 0, knob_dy=4 * math.sin(t * 25) if 26 < t < 30 else 0)
    x = lerp(1000, 820, seg(t, 10, 21))
    if t > 31:
        x = lerp(820, 1060, seg(t, 31, 36))
    person(d, x, 665, 1.0, talk_mouth(T) if c["talk"] else 0, blinking(T),
           arm_l=0.15, arm_r=1.1)
    hx, hy = x + 44 + math.sin(1.1) * 112, 524 + math.cos(1.1) * 112 - 15
    r = 250 + (15 if math.sin(T * 13) > 0 else 0)
    out = darken_with_light(img, hx, hy - 30, r)
    out = darken_full(out, 0.25 + 0.55 * seg(t, 37, 40))
    img.paste(out)
    d2 = ImageDraw.Draw(img, "RGBA")
    candle(d2, hx, hy, T)
    if t > 15:
        a = int(170 + 80 * math.sin(t * 2))
        d2.rectangle([520 + sh, 552, 760 + sh, 560], fill=(150, 190, 255, a))
    pos = [(560, 200), (650, 300), (580, 420), (600, 180), (680, 260)]
    for k, p in zip(knocks, pos):
        if 0 <= t - k < 0.8:
            a = int(255 * (1 - (t - k) / 0.8))
            d2.text(p, "TOC", font=font(F_B, 54), fill=(255, 160, 80, a))
    badge(d2, "DIA 1 · 23:52")


def s_end(img, d, t, c):
    img.paste(BLACK)
    f = font(F_S, 80)
    s = "CONTINUA..."
    if t < 7:
        a = int(255 * seg(t, 0.8, 2.5) * (1 - seg(t, 5.5, 6.8)))
        d.text(((W - d.textlength(s, font=f)) / 2, 300), s, font=f, fill=(230, 230, 235, a))
    else:
        a = int(255 * seg(t, 7, 8.2))
        lines = [("Próximo episódio", font(F_R, 30), (180, 180, 190)),
                 ("Dia 2: A Voz do Outro Lado", font(F_B, 46), (255, 210, 120)),
                 ("", font(F_R, 20), (0, 0, 0)),
                 ("FECHADO · uma série original", font(F_R, 26), (200, 200, 210)),
                 ("Vozes: " + NOME_VOZES, font(F_R, 26), (200, 200, 210))]
        y = 210
        for txt, fnt, col in lines:
            d.text(((W - d.textlength(txt, font=fnt)) / 2, y), txt, font=fnt, fill=col + (a,))
            y += 70


# -------------------------------------------------------- guiao e legendas
SCENES = [
    ("Abertura", 8, s_title, []),
    ("Quarto, de manhã", 30, s_bedroom, [
        (2, 6, "NARRADOR", "Rui Matos, 34 anos. Mais uma segunda-feira como todas as outras."),
        (7, 10, "NARRADOR", "Ou pelo menos, era isso que ele pensava."),
        (12, 15, "RUI", "Ugh... já são oito horas?"),
        (17, 21, "RUI", "Hoje não posso chegar atrasado. Outra vez não."),
        (23, 27.5, "RUI", "Estranho... o despertador do vizinho costuma tocar antes do meu."),
    ]),
    ("Cozinha", 35, s_kitchen, [
        (2, 5, "RUI", "Café. Preciso de café."),
        (8, 12, "RUI", "Vamos ver as notícias..."),
        (13, 16, "RÁDIO", "*chhhh*... *estática*..."),
        (18, 22, "RUI", "Que estranho. Esta estação nunca falha."),
        (25, 29, "RUI", "Deve ser outra vez a antena. Trato disso logo à noite."),
        (30.5, 34, "NARRADOR", "Ele não ia sair de casa à noite. Nem de manhã."),
    ]),
    ("Porta da entrada", 35, s_door, [
        (2, 5, "RUI", "Chaves, carteira, telemóvel. Pronto."),
        (8, 11, "RUI", "Hã? A porta não abre."),
        (13, 16, "RUI", "Vá lá... abre!"),
        (19, 23, "RUI", "A fechadura roda, mas a porta não se mexe nem um milímetro."),
        (25.5, 29.5, "RUI", "É como se estivesse... colada à parede."),
        (30.5, 34, "RUI", "Está bem. Calma, Rui. Há sempre a janela."),
    ]),
    ("Janela da sala", 35, s_window, [
        (2, 5, "RUI", "Mas o que é isto?"),
        (7, 11, "RUI", "Nevoeiro? Não se vê a rua. Não se vê nada."),
        (13, 17.5, "RUI", "A janela também não abre... e o vidro está gelado."),
        (20, 24, "RUI", "Olá?! Está aí alguém?! Consegue ouvir-me?"),
        (27, 32, "NARRADOR", "Lá fora, ninguém respondeu. Lá fora, nada se mexia... ou quase nada."),
    ]),
    ("Telemóvel", 30, s_phone, [
        (2, 5.5, "RUI", "Ok. Liga a alguém. Liga à mãe."),
        (8, 11.5, "RUI", "Sem rede. Sem Wi-Fi. Nada."),
        (14, 17.5, "RUI", "E o 112? Pelo menos o 112 tem de funcionar."),
        (18, 21, "TELEMÓVEL", "Chamada falhada."),
        (23, 28, "RUI", "Isto não está a acontecer. Isto não pode estar a acontecer."),
    ]),
    ("Rádio de emergência", 35, s_radio, [
        (2, 5, "RÁDIO", "...*chhh*... aviso de emergência... *chhh*..."),
        (6, 11, "RÁDIO", "...a todos os residentes: permaneçam dentro de casa."),
        (12, 16, "RÁDIO", "Não tentem sair. Não abram portas nem janelas."),
        (17, 21, "RÁDIO", "Racionem a água e a comida. Aguardem novas instruções."),
        (22, 25.5, "RÁDIO", "Repito: não abram a porta... a ninguém."),
        (28, 33, "RUI", "A ninguém? Mas... quem é que ia bater à porta?"),
    ]),
    ("Despensa", 45, s_pantry, [
        (2, 6, "NARRADOR", "Regra número um para sobreviver: saber o que se tem."),
        (8, 11, "RUI", "Ok. Inventário. Vamos lá."),
        (13, 16.5, "RUI", "Seis latas de atum. Dois pacotes de massa."),
        (18, 21.5, "RUI", "Meio pacote de arroz, bolachas e... um frasco de pickles."),
        (23, 26.5, "RUI", "Quem é que compra pickles? Eu, pelos vistos."),
        (29, 33.5, "RUI", "Quatro garrafas de água. Se poupar, dá para uma semana."),
        (36, 41, "RUI", "Uma semana. Espero não precisar de tanto tempo."),
    ]),
    ("Casa de banho", 30, s_bath, [
        (2, 6.5, "RUI", "Vi isto num documentário: encher a banheira enquanto há água."),
        (9, 12.5, "RUI", "Se a água da torneira for abaixo, fico com reserva."),
        (15, 19, "RUI", "Vamos, vamos... não pares agora."),
        (22, 27.5, "NARRADOR", "A torneira tossiu. Depois parou. Mas a banheira estava cheia."),
    ]),
    ("Sala, ao anoitecer", 30, s_evening, [
        (2, 5.5, "NARRADOR", "As horas passaram devagar. O nevoeiro não."),
        (8, 11, "RUI", "A luz... não, não, não. Agora não."),
        (13.5, 17, "RUI", "Velas. Onde é que eu guardei as velas?"),
        (20, 24, "RUI", "Pronto. Pelo menos não fico às escuras."),
        (25.5, 29, "RUI", "Primeiro dia. Sobrevivi ao primeiro dia."),
    ]),
    ("Meia-noite", 40, s_knock, [
        (2, 5, "NARRADOR", "E então, já perto da meia-noite..."),
        (6, 8.5, "SOM", "TOC. TOC. TOC."),
        (10, 13, "RUI", "...Está alguém aí?"),
        (15, 19.5, "VOZ", "Rui? Rui, sou eu. Abre a porta, está frio cá fora."),
        (21, 24, "RUI", "Mãe?! Mãe, és tu?"),
        (26, 30, "VOZ", "Abre a porta, filho. Abre... a... porta."),
        (31.5, 37, "RUI", "\"Não abram a porta a ninguém.\" ...A minha mãe vive no Porto."),
    ]),
    ("Fim", 14, s_end, []),
]

STARTS = []
_acc = 0.0
for _s in SCENES:
    STARTS.append(_acc)
    _acc += _s[1]
TOTAL = _acc
SUBS = []
for st, (_, _, _, subs) in zip(STARTS, SCENES):
    for a, b, who, txt in subs:
        SUBS.append((st + a, st + b, who, txt))


def tc(sec, srt=True):
    ms = int(round(sec * 1000))
    h, ms = divmod(ms, 3600000)
    m, ms = divmod(ms, 60000)
    s, ms = divmod(ms, 1000)
    return f"{h:02}:{m:02}:{s:02},{ms:03}" if srt else f"{m:02}:{s:02}"


def write_srt():
    with open(os.path.join(OUT, "fechado_ep1.srt"), "w", encoding="utf-8") as f:
        for i, (a, b, who, txt) in enumerate(SUBS, 1):
            f.write(f"{i}\n{tc(a)} --> {tc(b)}\n{who}: {txt}\n\n")


def write_script():
    lines = ["# FECHADO, Episódio 1: O Primeiro Dia", "",
             f"Duração: {tc(TOTAL, False)}. Personagens: RUI (protagonista), NARRADOR, "
             "RÁDIO (voz de emergência, com estática), TELEMÓVEL (voz automática), "
             "VOZ (do outro lado da porta: parece a mãe do Rui, mas algo soa errado).", "",
             "Cada fala tem o tempo em que aparece no vídeo. A boca do Rui mexe-se durante as falas dele.", ""]
    for st, (name, dur, _, subs) in zip(STARTS, SCENES):
        lines.append(f"## {tc(st, False)} · {name}")
        lines.append("")
        if not subs:
            lines.append("_(sem falas)_")
        for a, b, who, txt in subs:
            lines.append(f"- `{tc(st + a, False)}–{tc(st + b, False)}` **{who}**: {txt}")
        lines.append("")
    with open(os.path.join(OUT, "guiao_ep1.md"), "w", encoding="utf-8") as f:
        f.write("\n".join(lines))


_subimg = {}


def sub_image(i):
    if i in _subimg:
        return _subimg[i]
    _, _, who, txt = SUBS[i]
    f, fb = font(F_R, 32), font(F_B, 32)
    tmp = ImageDraw.Draw(Image.new("RGB", (1, 1)))
    prefix = who + ": "
    words, rows, cur = txt.split(), [], prefix
    for w_ in words:
        test = cur + w_ + " "
        if tmp.textlength(test, font=fb) > 1080 and cur.strip():
            rows.append(cur.rstrip())
            cur = w_ + " "
        else:
            cur = test
    rows.append(cur.rstrip())
    lh = 44
    tw = max(tmp.textlength(r, font=fb) for r in rows)
    im = Image.new("RGBA", (int(tw) + 48, lh * len(rows) + 24), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([0, 0, im.width - 1, im.height - 1], radius=14, fill=(0, 0, 0, 175))
    for k, r in enumerate(rows):
        y = 10 + k * lh
        x = 24
        if k == 0:
            d.text((x, y), prefix, font=fb, fill=COLORS[who])
            x += d.textlength(prefix, font=fb)
            r = r[len(prefix):]
        d.text((x, y), r, font=f, fill=(255, 255, 255))
    _subimg[i] = im
    return im


# ------------------------------------------------------------------- audio
def make_audio():
    n = int(TOTAL * SR)
    a = np.zeros(n)
    tt = np.arange(n) / SR
    a += 0.018 * (np.sin(2 * np.pi * 55 * tt) + 0.6 * np.sin(2 * np.pi * 82.4 * tt + 1)) * (0.6 + 0.4 * np.sin(2 * np.pi * 0.05 * tt))
    rng = np.random.default_rng(1)

    def add(t0, sig, g):
        i = int(t0 * SR)
        j = min(n, i + len(sig))
        if i < n:
            a[i:j] += g * sig[: j - i]

    def tone(f, dur, decay=0.0):
        x = np.arange(int(dur * SR)) / SR
        env = np.exp(-decay * x) if decay else np.minimum(1, np.minimum(x, dur - x) * 200)
        return np.sin(2 * np.pi * f * x) * env

    def noise(dur, smooth=1):
        x = rng.standard_normal(int(dur * SR))
        if smooth > 1:
            x = np.convolve(x, np.ones(smooth) / smooth, mode="same") * math.sqrt(smooth) * 0.6
        return x

    def knock(t0):
        add(t0, tone(85, 0.25, 22) + 0.5 * noise(0.25, 30) * np.exp(-40 * np.arange(int(0.25 * SR)) / SR), 0.55)

    S = dict(zip([s[0] for s in SCENES], STARTS))
    st = S["Abertura"]
    add(st + 0.5, tone(110, 7, 0.4) + 0.5 * tone(164.8, 7, 0.4), 0.12)
    st = S["Quarto, de manhã"]
    for k in range(20):
        add(st + 0.4 + k * 0.5, tone(1000, 0.15), 0.08)
    st = S["Cozinha"]
    add(st + 13, noise(3.2, 3), 0.035)
    add(st + 9, noise(0.6, 3), 0.03)
    st = S["Porta da entrada"]
    for k in np.arange(8.2, 10.8, 0.35):
        add(st + k, tone(140, 0.12, 30), 0.25)
    for k in np.arange(13.2, 16.8, 0.22):
        add(st + k, tone(120, 0.12, 30), 0.35)
    st = S["Janela da sala"]
    add(st, noise(35, 60), 0.02)
    add(st + 26, tone(48, 8, 0.2), 0.12)
    st = S["Telemóvel"]
    for k in range(3):
        add(st + 14.3 + k * 1.2, tone(425, 0.9), 0.06)
    for k, f in enumerate((900, 700, 500)):
        add(st + 18 + k * 0.35, tone(f, 0.3), 0.08)
    st = S["Rádio de emergência"]
    add(st + 2, noise(24, 3), 0.025)
    for k in range(0, 24, 2):
        add(st + 2 + k, tone(880, 0.25), 0.03)
    st = S["Casa de banho"]
    add(st + 0.5, noise(18.5, 8), 0.05)
    for k in np.arange(19, 22, 0.33):
        add(st + k, noise(0.15, 8), 0.06)
    st = S["Sala, ao anoitecer"]
    add(st + 8, tone(120, 3) * (rng.random(int(3 * SR)) > 0.5), 0.05)
    add(st + 17.3, noise(0.4, 4) * np.linspace(1, 0, int(0.4 * SR)), 0.08)
    st = S["Meia-noite"]
    for k in (6.0, 6.6, 7.2, 25.4, 25.9):
        knock(st + k)
    add(st + 14, tone(41, 18, 0.05), 0.15)
    for k in np.arange(30, 40, 0.85):
        add(st + k, tone(55, 0.18, 25), 0.4)
        add(st + k + 0.22, tone(50, 0.18, 25), 0.3)
    st = S["Fim"]
    add(st + 0.5, tone(82.4, 6, 0.5) + tone(98, 6, 0.5), 0.12)
    a /= max(1e-9, np.abs(a).max()) / 0.6
    path = os.path.join(OUT, "_audio.wav")
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((a * 32767).astype(np.int16).tobytes())
    return path


# -------------------------------------------------------------- renderizar
def render():
    write_srt()
    write_script()
    wav = make_audio()
    out = os.path.join(OUT, "fechado_ep1.mp4")
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24",
           "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", "-i", wav,
           "-c:v", "libx264", "-preset", "medium", "-crf", "23", "-pix_fmt", "yuv420p",
           "-c:a", "aac", "-b:a", "128k", "-shortest", "-movflags", "+faststart", out]
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    nframes = int(TOTAL * FPS)
    img = Image.new("RGB", (W, H))
    si = 0
    for fi in range(nframes):
        T = fi / FPS
        k = max(i for i, s in enumerate(STARTS) if s <= T + 1e-9)
        name, dur, fn, _ = SCENES[k]
        t = T - STARTS[k]
        talk = any(a <= T < b and who == "RUI" for a, b, who, _ in SUBS)
        d = ImageDraw.Draw(img, "RGBA")
        fn(img, d, t, {"T": T, "talk": talk})
        fade = min(1.0, t / 0.6, (dur - t) / 0.6)
        if fade < 1:
            img.paste(Image.blend(BLACK, img, max(0.0, fade)))
        while si < len(SUBS) and SUBS[si][1] <= T:
            si += 1
        if si < len(SUBS) and SUBS[si][0] <= T < SUBS[si][1]:
            s = sub_image(si)
            img.paste(s, ((W - s.width) // 2, H - s.height - 28), s)
        p.stdin.write(img.tobytes())
        if fi % (FPS * 30) == 0:
            print(f"{T:6.1f}s / {TOTAL:.0f}s", flush=True)
    p.stdin.close()
    p.wait()
    os.remove(wav)
    print("Feito:", out)


if __name__ == "__main__":
    render()
