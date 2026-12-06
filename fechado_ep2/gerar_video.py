#!/usr/bin/env python3
"""FECHADO, Episodio 2: A Voz do Outro Lado.

Reutiliza os desenhos do episodio 1 (../fechado_ep1/gerar_video.py).
Gera fechado_ep2.mp4 (legendas gravadas na imagem), fechado_ep2.srt e guiao_ep2.md.
"""
import importlib.util
import math
import os
import subprocess
import sys
import wave

import numpy as np
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))


def load(name, path):
    if name in sys.modules:
        return sys.modules[name]
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


base = load("fechado_ep1_video", os.path.join(HERE, "..", "fechado_ep1", "gerar_video.py"))

W, H, FPS, SR = base.W, base.H, base.FPS, base.SR
NOME_VOZES = base.NOME_VOZES
font, seg, lerp, ease = base.font, base.seg, base.lerp, base.ease
person, talk_mouth, blinking = base.person, base.talk_mouth, base.blinking
cached, BLACK = base.cached, base.BLACK
F_B, F_R, F_S = base.F_B, base.F_R, base.F_S
F_HAND = "/usr/share/fonts/truetype/liberation/LiberationSerif-Italic.ttf"

COLORS = dict(base.COLORS)
COLORS["ALBANO"] = (205, 165, 255)

# As cenas do episodio 1 desenham a sua propria etiqueta de hora; aqui
# troca-se essa etiqueta pela do episodio 2 quando LABEL esta definido.
ORIG_BADGE = base.badge
LABEL = [None]


def _badge(d, text):
    ORIG_BADGE(d, LABEL[0] or text)


base.badge = _badge


def badge(d, text):
    ORIG_BADGE(d, text)


def comoda(d, x, y=600):
    d.rectangle([x, y - 185, x + 210, y], fill=(105, 70, 45))
    d.rectangle([x - 8, y - 195, x + 218, y - 180], fill=(85, 55, 35))
    for k in range(3):
        yy = y - 170 + k * 55
        d.rectangle([x + 12, yy, x + 198, yy + 45], fill=(125, 85, 55))
        d.ellipse([x + 98, yy + 17, x + 112, yy + 31], fill=(210, 175, 90))


def vent(d, x0=960, y0=140, talking=False, t=0.0):
    d.rectangle([x0, y0, x0 + 140, y0 + 90], fill=(170, 172, 175))
    for k in range(6):
        d.rectangle([x0 + 10, y0 + 10 + k * 13, x0 + 130, y0 + 17 + k * 13], fill=(70, 72, 75))
    if talking:
        for k in range(3):
            r = 20 + ((t * 60 + k * 22) % 66)
            a = int(220 * (1 - (r - 20) / 66))
            cx, cy = x0 + 70, y0 + 90
            d.arc([cx - r, cy - r, cx + r, cy + r], 30, 150, fill=COLORS["ALBANO"] + (a,), width=4)


def speaking(c, who):
    return any(a <= c["T"] < b and w == who for a, b, w, _ in c["subs"])


# ------------------------------------------------------------------- cenas
def s_title(img, d, t, c):
    base.s_title(img, d, 0.0, c)  # fundo da casa sem o texto
    img.paste(cached("title_ep1_bg", lambda: base._bg["title"]))
    d.rectangle([700, 460, 770, 515], fill=(255, 205, 110) if (t % 4) > 0.2 else (80, 60, 30))
    fog = base.fog_region(W, 220, t + 20, 9, base=(30, 34, 50), n=18, alpha=40)
    img.paste(fog, (0, 500), Image.linear_gradient("L").resize((W, 220)))
    f = font(F_S, 130)
    d.text(((W - d.textlength("FECHADO", font=f)) / 2, 90), "FECHADO", font=f,
           fill=(235, 235, 240, int(255 * seg(t, 0.8, 2.6))))
    f2 = font(F_R, 34)
    s = "Episódio 2: A Voz do Outro Lado"
    d.text(((W - d.textlength(s, font=f2)) / 2, 245), s, font=f2, fill=(255, 210, 120, int(255 * seg(t, 3, 4.5))))


RECAP = [(0, 6, base.s_door, 13), (6, 11, base.s_window, 26), (11, 16, base.s_radio, 12), (16, 20, base.s_knock, 5)]


def s_recap(img, d, t, c):
    for a, b, fn, t0 in RECAP:
        if a <= t < b or b == 20 and t >= a:
            fn(img, d, t0 + (t - a), {"T": c["T"], "talk": False})
            break
    img.paste(Image.blend(img, Image.new("RGB", (W, H), (40, 30, 20)), 0.35))
    d.rectangle([0, 0, W, 8], fill=(0, 0, 0))
    f = font(F_B, 26)
    s = "ANTERIORMENTE"
    d.rounded_rectangle([W - 60 - d.textlength(s, font=f), 22, W - 24, 64], radius=10, fill=(170, 30, 30, 220))
    d.text((W - 42 - d.textlength(s, font=f), 28), s, font=f, fill=(255, 255, 255))


def s_barricade(img, d, t, c):
    img.paste(cached("hall", base.hallway_bg))
    T = c["T"]
    door_talk = speaking(c, "VOZ")
    base.door(d, 0, 0, knob_dy=4 * math.sin(t * 25) if 18 < t < 21 else 0)
    cx = lerp(960, 560, seg(t, 22, 32))
    comoda(d, cx)
    if t < 20:
        x = lerp(840, 760, seg(t, 13, 16))
    elif t < 22:
        x = lerp(760, 1210, seg(t, 20, 22))
    else:
        x = cx + 250 + (3 * math.sin(t * 9) if t < 32 else 0)
    person(d, x, 665, 1.0, talk_mouth(T) if c["talk"] else 0, blinking(T),
           arm_l=1.45 if 22 <= t < 32 else 0.15)
    out = base.darken_with_light(img, 420, 610, 335 if math.sin(T * 13) > 0 else 320)
    out = base.darken_full(out, 0.2 + 0.6 * seg(t, 36, 40))
    img.paste(out)
    d2 = ImageDraw.Draw(img, "RGBA")
    base.candle(d2, 420, 650, T)
    if t < 22:
        a = int((200 if door_talk else 120) + 50 * math.sin(t * 3))
        d2.rectangle([520, 552, 560, 560], fill=(150, 190, 255, a))
        d2.rectangle([520, 552, 760, 560], fill=(150, 190, 255, a // 2))
    badge(d2, "DIA 2 · 00:03")


def s_morning(img, d, t, c):
    img.paste(cached("living", base.living_bg))
    T = c["T"]
    d.rectangle([862, 488, 878, 500], fill=(240, 235, 220))
    d.rectangle([848, 500, 892, 508], fill=(150, 120, 80))
    if t < 12:
        hx, hy = 545, 400
        d.ellipse([hx - 34, hy - 34, hx + 34, hy + 34], fill=base.SKIN)
        d.chord([hx - 37, hy - 40, hx + 37, hy + 20], 180, 360, fill=base.HAIR)
        if t > 9.5 and not blinking(T):
            d.ellipse([hx - 17, hy - 5, hx - 8, hy + 5], fill=(35, 28, 28))
            d.ellipse([hx + 8, hy - 5, hx + 17, hy + 5], fill=(35, 28, 28))
        else:
            d.line([(hx - 18, hy), (hx - 7, hy)], fill=(40, 30, 30), width=3)
            d.line([(hx + 7, hy), (hx + 18, hy)], fill=(40, 30, 30), width=3)
        mo = talk_mouth(T) if c["talk"] else 0
        if mo > 0.1:
            d.ellipse([hx - 7, hy + 14, hx + 7, hy + 14 + 10 * mo], fill=(120, 40, 45))
        b = 3 * math.sin(t * 1.5)
        d.rounded_rectangle([170, 400 - b, 515, 470], radius=26, fill=(90, 130, 110))
    else:
        x = lerp(560, 1000, seg(t, 12, 15.5))
        person(d, x, 670, 1.0, talk_mouth(T) if c["talk"] else 0, blinking(T),
               arm_l=0.15 + 0.7 * (20 < t < 25))
        if t > 20:
            d.ellipse([x - 70, 420, x - 50, 440], fill=(200, 160, 90))
    img.paste(base.darken_full(img, 0.32))
    badge(ImageDraw.Draw(img, "RGBA"), "DIA 2 · 08:20")


NOTE = ["NÃO RESPONDAS À VOZ.", "Ela aprende com o que dizes.", "",
        "Fala comigo pela grelha", "da casa de banho.", "", "A. (2.º Esq.)"]


def s_note(img, d, t, c):
    T = c["T"]
    if t < 11.5:
        img.paste(cached("hall", base.hallway_bg))
        base.door(d, 0, 0)
        comoda(d, 560)
        p = seg(t, 2.5, 5.5)
        px, py = lerp(505, 400, p), lerp(560, 615, p)
        if t > 2.5:
            d.polygon([(px, py), (px + 70, py - 6), (px + 76, py + 26), (px + 6, py + 32)], fill=(250, 248, 235))
        x = lerp(1000, 520, seg(t, 6.5, 10))
        person(d, x, 670, 1.0, talk_mouth(T) if c["talk"] else 0, blinking(T),
               arm_l=0.15 + 0.9 * seg(t, 9, 10.5))
        img.paste(base.darken_full(img, 0.28))
    else:
        img.paste(cached("desk", lambda: base.vgrad(W, H, (120, 95, 70), (80, 60, 45))))
        paper = Image.new("RGBA", (620, 640), (0, 0, 0, 0))
        pd = ImageDraw.Draw(paper)
        pd.rectangle([0, 0, 619, 639], fill=(250, 247, 232))
        for y in range(90, 640, 62):
            pd.line([(20, y), (600, y)], fill=(200, 210, 230), width=2)
        fh = font(F_HAND, 46)
        shown = seg(t, 12, 25) * sum(len(s) for s in NOTE)
        y, n = 40, 0
        for line in NOTE:
            k = int(max(0, min(len(line), shown - n)))
            n += len(line)
            col = (170, 20, 20) if line.startswith("NÃO") else (30, 30, 70)
            pd.text((40, y), line[:k], font=font(F_B, 40) if line.startswith("NÃO") else fh, fill=col)
            y += 62 if line else 40
        rot = paper.rotate(-3 + 0.6 * math.sin(T * 0.8), expand=True, resample=Image.BICUBIC)
        img.paste(rot, (330, 30), rot)
        d.ellipse([230, 520, 420, 760], fill=base.SKIN)
        d.ellipse([880, 520, 1070, 760], fill=base.SKIN)
        img.paste(base.darken_full(img, 0.12))
    badge(ImageDraw.Draw(img, "RGBA"), "DIA 2 · 10:02")


def s_vent(img, d, t, c):
    base.s_bath(img, d, 30.0, c)
    d2 = ImageDraw.Draw(img, "RGBA")
    vent(d2, talking=speaking(c, "ALBANO"), t=t)
    img.paste(base.darken_full(img, 0.3))
    badge(ImageDraw.Draw(img, "RGBA"), "DIA 2 · 12:15")


RULES = [(2.0, "1. Não respondas à voz."),
         (8.0, "2. Não olhes para o nevoeiro"), (8.6, "    mais de um minuto."),
         (14.0, "3. Mantém uma luz acesa à noite."),
         (20.0, "4. Se ouvires o teu nome"), (20.6, "    três vezes, esconde-te.")]


def s_rules(img, d, t, c):
    def bg():
        im = base.vgrad(W, H, (70, 60, 55), (40, 35, 30))
        dd = ImageDraw.Draw(im)
        dd.rectangle([240, 50, 1040, 690], fill=(250, 248, 238))
        for y in range(160, 690, 64):
            dd.line([(260, y), (1020, y)], fill=(195, 205, 225), width=2)
        dd.line([(330, 50), (330, 690)], fill=(230, 150, 150), width=3)
        dd.text((360, 80), "REGRAS (Sr. Albano)", font=font(F_B, 40), fill=(30, 30, 40))
        return im
    img.paste(cached("rules", bg))
    fh = font(F_HAND, 44)
    y0 = 168
    pen = None
    for i, (ts, txt) in enumerate(RULES):
        if t >= ts:
            k = int(min(len(txt), (t - ts) * 22))
            y = y0 + i * 64 - (0 if i < 2 else 0)
            col = (150, 20, 20) if i >= 4 and t > 31 else (25, 30, 80)
            d.text((350, y), txt[:k], font=fh, fill=col)
            if k < len(txt):
                pen = (350 + d.textlength(txt[:k], font=fh), y + 40)
    if t > 31:
        d.line([(355, 168 + 5 * 64 + 54), (900, 168 + 5 * 64 + 54)], fill=(170, 20, 20), width=4)
    if pen:
        px, py = pen
        d.line([(px, py), (px + 120, py - 160)], fill=(40, 40, 140), width=10)
        d.ellipse([px + 80, py - 150, px + 220, py - 20], fill=base.SKIN)
    img.paste(base.darken_full(img, 0.15))
    badge(ImageDraw.Draw(img, "RGBA"), "DIA 2 · 13:30")


def s_radio(img, d, t, c):
    LABEL[0] = "DIA 2 · 16:20"
    base.s_radio(img, d, t, c)
    LABEL[0] = None
    if 7 < t < 23:
        d.rounded_rectangle([760, 120, 1230, 175], radius=10, fill=(0, 0, 0, 150))
        d.text((780, 130), "RESIDENTES CONFIRMADOS", font=font(F_B, 28), fill=(140, 255, 160))


def s_window(img, d, t, c):
    def bg():
        im = base.room((175, 185, 198), (95, 90, 100))
        dd = ImageDraw.Draw(im)
        dd.rectangle([270, 70, 930, 510], fill=(235, 235, 235))
        dd.rectangle([250, 500, 950, 525], fill=(220, 220, 220))
        return im
    img.paste(cached("window_ep2", bg))
    T = c["T"]
    fog = base.fog_region(620, 400, T, 23, base=(int(lerp(165, 130, seg(t, 0, 20))),) * 3, alpha=60)
    img.paste(fog, (290, 90))
    d.rectangle([594, 90, 606, 490], fill=(235, 235, 235))
    d.rectangle([290, 284, 910, 296], fill=(235, 235, 235))
    if t > 12.6:
        a = int(170 * seg(t, 12.6, 13.6))
        hx, hy = 430, 200
        col = (55, 55, 60, a)
        d.ellipse([hx - 38, hy, hx + 38, hy + 80], fill=col)
        for k, (dx, ln) in enumerate(((-30, 60), (-12, 75), (6, 78), (24, 66))):
            d.rounded_rectangle([hx + dx - 8, hy - ln + 15, hx + dx + 8, hy + 20], radius=8, fill=col)
        d.rounded_rectangle([hx + 30, hy + 20, hx + 70, hy + 36], radius=8, fill=col)
    x = lerp(1000, 1150, seg(t, 16.5, 19))
    person(d, x, 665, 1.0, talk_mouth(T) if c["talk"] else 0, blinking(T),
           arm_l=0.15 + 0.9 * seg(t, 16.5, 17.5) * (1 - seg(t, 22, 24)))
    img.paste(base.darken_full(img, 0.3 + 0.1 * seg(t, 20, 30)))
    badge(ImageDraw.Draw(img, "RGBA"), "DIA 2 · 18:40")


def s_night(img, d, t, c):
    T = c["T"]
    if t < 26:
        img.paste(cached("hall", base.hallway_bg))
        sh = 0
        for k in (2.0, 2.6):
            if 0 <= t - k < 0.18:
                sh = 4 * math.sin((t - k) * 90)
        base.door(d, sh, 0, knob_dy=4 * math.sin(t * 25) if 5 < t < 10 else 0)
        comoda(d, 560 + sh)
        x = 950 if t < 21.5 else lerp(950, 1400, seg(t, 21.5, 23))
        person(d, x, 665, 1.0, talk_mouth(T) if c["talk"] else 0, blinking(T), arm_r=1.1)
        hx, hy = x + 44 + math.sin(1.1) * 112, 524 + math.cos(1.1) * 112 - 15
        out = base.darken_with_light(img, hx, hy - 30, 250 + (15 if math.sin(T * 13) > 0 else 0))
        out = base.darken_full(out, 0.25 + 0.75 * seg(t, 22.5, 24))
        img.paste(out)
        d2 = ImageDraw.Draw(img, "RGBA")
        if t < 23:
            base.candle(d2, hx, hy, T)
        if t < 21:
            a = int(170 + 80 * math.sin(t * 2))
            d2.rectangle([520 + sh, 552, 560 + sh, 560], fill=(150, 190, 255, a))
        for k, p in zip((2.0, 2.6), ((540, 220), (620, 300))):
            if 0 <= t - k < 0.8:
                d2.text(p, "TOC", font=font(F_B, 54), fill=(255, 160, 80, int(255 * (1 - (t - k) / 0.8))))
        for k, (p, s) in zip((16.3, 17.3, 18.3), (((470, 190), 60), ((620, 300), 76), ((500, 380), 96))):
            if 0 <= t - k < 1.6:
                d2.text(p, "RUI", font=font(F_B, s), fill=(255, 90, 90, int(255 * (1 - (t - k) / 1.6))))
        label = "DIA 2 · 23:10"
    else:
        base.s_bath(img, d, 30.0, c)
        d2 = ImageDraw.Draw(img, "RGBA")
        vent(d2, talking=speaking(c, "ALBANO"), t=t)
        out = base.darken_with_light(img, 930, 600, 320 if math.sin(T * 13) > 0 else 335)
        out = base.darken_full(out, 0.15 + 0.85 * seg(t, 48.5, 50) + 0.5 * seg(t, 26, 26.01) * (1 - seg(t, 26, 27.5)))
        img.paste(out)
        d2 = ImageDraw.Draw(img, "RGBA")
        base.candle(d2, 930, 640, T)
        label = "DIA 2 · 23:14"
    badge(ImageDraw.Draw(img, "RGBA"), label)


def s_end(img, d, t, c):
    img.paste(BLACK)
    if t < 7:
        f = font(F_S, 80)
        s = "CONTINUA..."
        a = int(255 * seg(t, 0.8, 2.5) * (1 - seg(t, 5.5, 6.8)))
        d.text(((W - d.textlength(s, font=f)) / 2, 300), s, font=f, fill=(230, 230, 235, a))
    else:
        a = int(255 * seg(t, 7, 8.2))
        lines = [("Próximo episódio", font(F_R, 30), (180, 180, 190)),
                 ("Dia 3: Nove Dias", font(F_B, 46), (255, 210, 120)),
                 ("", font(F_R, 20), (0, 0, 0)),
                 ("FECHADO · uma série original", font(F_R, 26), (200, 200, 210)),
                 ("Vozes: " + NOME_VOZES, font(F_R, 26), (200, 200, 210))]
        y = 210
        for txt, fnt, col in lines:
            d.text(((W - d.textlength(txt, font=fnt)) / 2, y), txt, font=fnt, fill=col + (a,))
            y += 70


SCENES = [
    ("Abertura", 8, s_title, []),
    ("Anteriormente", 20, s_recap, [
        (1, 5, "NARRADOR", "Anteriormente, em Fechado..."),
        (6, 10.5, "NARRADOR", "A porta do Rui deixou de abrir. Lá fora, só nevoeiro."),
        (11, 15.5, "NARRADOR", "O rádio avisou: não abram a porta a ninguém."),
        (16, 19.5, "NARRADOR", "E à meia-noite... alguém bateu."),
    ]),
    ("A barricada", 40, s_barricade, [
        (2, 6, "VOZ", "Rui... porque é que não abres? Sou eu, filho."),
        (8, 12, "VOZ", "Lembras-te do teu sexto aniversário? O bolo de chocolate?"),
        (13, 16.5, "RUI", "Como é que sabes disso?..."),
        (18, 21, "VOZ", "Abre... a... porta."),
        (23, 27.5, "RUI", "Não. Tu não és a minha mãe. Seja lá o que fores."),
        (29, 32, "SOM", "*arrastar de móveis*"),
        (34, 38.5, "NARRADOR", "A voz calou-se. Mas o Rui não dormiu nessa noite."),
    ]),
    ("Manhã do dia 2", 30, s_morning, [
        (2, 6.5, "NARRADOR", "Dia dois. A luz não voltou. O nevoeiro também não se foi."),
        (9.5, 12, "RUI", "Ugh... adormeci no sofá."),
        (14, 18, "RUI", "Ok. Rotina. Se tiver uma rotina, não enlouqueço."),
        (20, 24, "RUI", "Pequeno-almoço: duas bolachas. E meio copo de água."),
        (26, 29, "RUI", "Delicioso. Cinco estrelas."),
    ]),
    ("O bilhete", 35, s_note, [
        (2.5, 5.5, "SOM", "*papel a deslizar*"),
        (7, 10.5, "RUI", "Um papel? Debaixo da porta?"),
        (12, 17, "RUI", "\"Não respondas à voz. Ela aprende com o que dizes.\""),
        (18, 23.5, "RUI", "\"Fala comigo pela grelha da casa de banho.\" Assinado... A., segundo esquerdo."),
        (25.5, 29, "RUI", "O senhor Albano? O vizinho de baixo?"),
        (30.5, 34, "RUI", "Ele está vivo. Não estou sozinho."),
    ]),
    ("A grelha da casa de banho", 50, s_vent, [
        (2, 5, "RUI", "Senhor Albano? Está aí?"),
        (9, 12, "ALBANO", "Rui? És tu, rapaz?"),
        (13, 17, "RUI", "Sou! Graças a Deus. O senhor está bem?"),
        (18, 23, "ALBANO", "Estou vivo. Tenho latas, tenho água. E tenho idade para não fazer asneiras."),
        (24, 28, "RUI", "O que é que se passa lá fora? O que é aquela voz?"),
        (29, 35, "ALBANO", "Não sei o que é. Mas já vi isto uma vez. Em oitenta e sete. Durou nove dias."),
        (36, 40, "RUI", "Nove dias?! Eu tenho comida para sete."),
        (41, 46, "ALBANO", "Então aprende as regras, rapaz. E aprende depressa."),
    ]),
    ("As regras", 35, s_rules, [
        (2, 6, "ALBANO", "Primeira: não respondas à voz. Nunca."),
        (8, 12.5, "ALBANO", "Segunda: não olhes para o nevoeiro mais de um minuto."),
        (14, 18, "ALBANO", "Terceira: mantém uma luz acesa durante a noite."),
        (20, 25, "ALBANO", "Quarta: se ouvires o teu nome três vezes... esconde-te."),
        (27, 30.5, "RUI", "E se eu ouvir o meu nome três vezes, o que acontece?"),
        (31, 34, "ALBANO", "Não ouças."),
    ]),
    ("O rádio", 35, s_radio, [
        (2, 6, "RÁDIO", "...*chhh*... lista de residentes confirmados..."),
        (7, 11, "RÁDIO", "Rua das Flores, número dez: dois residentes."),
        (12, 16, "RÁDIO", "Rua das Flores, número doze, segundo esquerdo: um residente."),
        (17, 22, "RÁDIO", "Rua das Flores, número doze, terceiro direito... um residente."),
        (24, 28, "RUI", "Essa é a minha casa. Eles sabem que eu estou aqui."),
        (29, 33, "RÁDIO", "...contagem atualizada. Aguardem."),
    ]),
    ("A janela", 30, s_window, [
        (2, 5.5, "RUI", "Só um minuto. Não mais do que um minuto."),
        (8, 11.5, "RUI", "O nevoeiro parece... mais perto hoje."),
        (12.6, 15.5, "SOM", "*toque no vidro*"),
        (17, 21.5, "RUI", "Uma mão... do lado de fora. Mas isto é um terceiro andar!"),
        (23, 28, "NARRADOR", "Regra número dois. Ele tinha-se esquecido da regra número dois."),
    ]),
    ("A outra voz", 50, s_night, [
        (2, 4, "SOM", "TOC. TOC."),
        (5, 10, "VOZ", "Rui! Rui, sou eu, o Albano! A minha porta cedeu, deixa-me entrar!"),
        (11.5, 15, "RUI", "Senhor Albano?! Espere, eu..."),
        (16, 19.5, "VOZ", "Rui. Rui. Rui."),
        (20.5, 24, "RUI", "Três vezes... Esconde-te. Esconde-te!"),
        (28, 32.5, "ALBANO", "(a sussurrar) Rui... estás aí? Não abras. Eu estou aqui em baixo."),
        (33.5, 37, "RUI", "Então quem é que está à minha porta?!"),
        (39, 42.5, "RUI", "E o bilhete? O senhor deixou-me um bilhete!"),
        (43.5, 48, "ALBANO", "Bilhete? Rui... eu não deixei bilhete nenhum."),
    ]),
    ("Fim", 14, s_end, []),
]


# ------------------------------------------------- legendas, guiao, render
def timeline(scenes):
    starts, acc, subs = [], 0.0, []
    for s in scenes:
        starts.append(acc)
        acc += s[1]
    for st, (_, _, _, ss) in zip(starts, scenes):
        for a, b, who, txt in ss:
            subs.append((st + a, st + b, who, txt))
    return starts, acc, subs


STARTS, TOTAL, SUBS = timeline(SCENES)
tc = base.tc


def write_srt(path, subs):
    with open(path, "w", encoding="utf-8") as f:
        for i, (a, b, who, txt) in enumerate(subs, 1):
            f.write(f"{i}\n{tc(a)} --> {tc(b)}\n{who}: {txt}\n\n")


def write_script(path, title, intro, scenes, starts, total):
    lines = [f"# {title}", "", f"Duração: {tc(total, False)}. {intro}", ""]
    for st, (name, _, _, subs) in zip(starts, scenes):
        lines += [f"## {tc(st, False)} · {name}", ""]
        if not subs:
            lines.append("_(sem falas)_")
        for a, b, who, txt in subs:
            lines.append(f"- `{tc(st + a, False)}–{tc(st + b, False)}` **{who}**: {txt}")
        lines.append("")
    with open(path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))


_sub = {}


def sub_image(who, txt, size=32, maxw=1080):
    key = (who, txt, size, maxw)
    if key in _sub:
        return _sub[key]
    f, fb = font(F_R, size), font(F_B, size)
    tmp = ImageDraw.Draw(Image.new("RGB", (1, 1)))
    prefix = who + ": "
    rows, cur = [], prefix
    for w_ in txt.split():
        test = cur + w_ + " "
        if tmp.textlength(test, font=fb) > maxw and cur.strip():
            rows.append(cur.rstrip())
            cur = w_ + " "
        else:
            cur = test
    rows.append(cur.rstrip())
    lh = int(size * 1.38)
    tw = max(tmp.textlength(r, font=fb) for r in rows)
    pad = size * 3 // 4
    im = Image.new("RGBA", (int(tw) + 2 * pad, lh * len(rows) + pad), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([0, 0, im.width - 1, im.height - 1], radius=size // 2, fill=(0, 0, 0, 175))
    for k, r in enumerate(rows):
        y, x = pad // 3 + k * lh, pad
        if k == 0:
            d.text((x, y), prefix, font=fb, fill=COLORS[who])
            x += d.textlength(prefix, font=fb)
            r = r[len(prefix):]
        d.text((x, y), r, font=f, fill=(255, 255, 255))
    _sub[key] = im
    return im


class Audio:
    def __init__(self, total, seed=2):
        self.n = int(total * SR)
        self.a = np.zeros(self.n)
        self.rng = np.random.default_rng(seed)
        tt = np.arange(self.n) / SR
        self.a += 0.018 * (np.sin(2 * np.pi * 55 * tt) + 0.6 * np.sin(2 * np.pi * 77.8 * tt + 1)) * (0.6 + 0.4 * np.sin(2 * np.pi * 0.04 * tt))

    def add(self, t0, sig, g):
        i = int(t0 * SR)
        j = min(self.n, i + len(sig))
        if 0 <= i < self.n:
            self.a[i:j] += g * sig[: j - i]

    @staticmethod
    def tone(f, dur, decay=0.0):
        x = np.arange(int(dur * SR)) / SR
        env = np.exp(-decay * x) if decay else np.minimum(1, np.minimum(x, dur - x) * 200)
        return np.sin(2 * np.pi * f * x) * env

    def noise(self, dur, smooth=1):
        x = self.rng.standard_normal(int(dur * SR))
        if smooth > 1:
            x = np.convolve(x, np.ones(smooth) / smooth, mode="same") * math.sqrt(smooth) * 0.6
        return x

    def knock(self, t0, g=0.55):
        n = int(0.25 * SR)
        self.add(t0, self.tone(85, 0.25, 22) + 0.5 * self.noise(0.25, 30) * np.exp(-40 * np.arange(n) / SR), g)

    def boom(self, t0, g=0.5):
        self.add(t0, self.tone(45, 1.6, 2.5) + 0.3 * self.noise(1.6, 80) * np.exp(-4 * np.arange(int(1.6 * SR)) / SR), g)

    def heartbeat(self, t0, t1):
        for k in np.arange(t0, t1, 0.85):
            self.add(k, self.tone(55, 0.18, 25), 0.4)
            self.add(k + 0.22, self.tone(50, 0.18, 25), 0.3)

    def save(self, path):
        a = self.a / (max(1e-9, np.abs(self.a).max()) / 0.6)
        with wave.open(path, "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(SR)
            w.writeframes((a * 32767).astype(np.int16).tobytes())


def make_audio(path):
    A = Audio(TOTAL)
    S = dict(zip([s[0] for s in SCENES], STARTS))
    st = S["Abertura"]
    A.add(st + 0.5, A.tone(98, 7, 0.4) + 0.5 * A.tone(146.8, 7, 0.4), 0.12)
    st = S["Anteriormente"]
    for k in (0, 6, 11, 16):
        A.add(st + k, A.noise(0.5, 40) * np.linspace(1, 0, int(0.5 * SR)), 0.08)
    A.knock(st + 16.2)
    A.knock(st + 16.8)
    st = S["A barricada"]
    A.add(st, A.tone(41, 22, 0.03), 0.12)
    A.add(st + 22, A.noise(10, 200) * (0.6 + 0.4 * np.sin(np.arange(int(10 * SR)) / SR * 9)), 0.12)
    A.heartbeat(st + 13, st + 21)
    st = S["O bilhete"]
    A.add(st + 2.5, A.noise(3, 6) * np.linspace(0.2, 1, int(3 * SR)), 0.04)
    st = S["A grelha da casa de banho"]
    A.add(st, A.noise(50, 300), 0.03)
    st = S["As regras"]
    for ts, txt in RULES:
        for k in np.arange(0, len(txt) / 22, 0.09):
            A.add(st + ts + k, A.noise(0.05, 3), 0.025)
    st = S["O rádio"]
    A.add(st + 2, A.noise(31, 3), 0.025)
    for k in range(0, 30, 2):
        A.add(st + 2 + k, A.tone(880, 0.25), 0.03)
    st = S["A janela"]
    A.add(st, A.noise(30, 60), 0.02)
    for k in (12.6, 13.0, 13.4):
        A.add(st + k, A.tone(260, 0.2, 30), 0.3)
    A.boom(st + 16.5, 0.4)
    st = S["A outra voz"]
    A.knock(st + 2.0)
    A.knock(st + 2.6)
    for k in (16.3, 17.3, 18.3):
        A.boom(st + k, 0.5)
    A.heartbeat(st + 19, st + 26)
    A.add(st + 26, A.noise(24, 300), 0.03)
    A.boom(st + 44.5, 0.45)
    A.heartbeat(st + 44, st + 50)
    st = S["Fim"]
    A.add(st + 0.5, A.tone(82.4, 6, 0.5) + A.tone(98, 6, 0.5), 0.12)
    A.save(path)


def frame_at(T, scenes, starts, subs, img):
    k = max(i for i, s in enumerate(starts) if s <= T + 1e-9)
    name, dur, fn, _ = scenes[k]
    t = T - starts[k]
    talk = any(a <= T < b and who == "RUI" for a, b, who, _ in subs)
    d = ImageDraw.Draw(img, "RGBA")
    fn(img, d, t, {"T": T, "talk": talk, "subs": subs})
    fade = min(1.0, t / 0.6, (dur - t) / 0.6)
    if fade < 1:
        img.paste(Image.blend(BLACK, img, max(0.0, fade)))
    return img


def encode(out, wav, size, fps, nframes, make_frame):
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24",
           "-s", f"{size[0]}x{size[1]}", "-r", str(fps), "-i", "-", "-i", wav,
           "-c:v", "libx264", "-preset", "medium", "-crf", "23", "-pix_fmt", "yuv420p",
           "-c:a", "aac", "-b:a", "128k", "-shortest", "-movflags", "+faststart", out]
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    for fi in range(nframes):
        p.stdin.write(make_frame(fi).tobytes())
        if fi % (fps * 30) == 0:
            print(f"{fi / fps:6.1f}s / {nframes / fps:.0f}s", flush=True)
    p.stdin.close()
    p.wait()
    print("Feito:", out)


def render():
    write_srt(os.path.join(HERE, "fechado_ep2.srt"), SUBS)
    write_script(os.path.join(HERE, "guiao_ep2.md"), "FECHADO, Episódio 2: A Voz do Outro Lado",
                 "Personagens: RUI, NARRADOR, VOZ (do outro lado da porta; imita a mãe e depois o "
                 "Sr. Albano), ALBANO (vizinho do 2.º Esq., homem idoso, fala pela grelha da casa de "
                 "banho), RÁDIO, SOM (efeitos).", SCENES, STARTS, TOTAL)
    wav = os.path.join(HERE, "_audio.wav")
    make_audio(wav)
    img = Image.new("RGB", (W, H))
    state = {"si": 0}

    def make(fi):
        T = fi / FPS
        frame_at(T, SCENES, STARTS, SUBS, img)
        for a, b, who, txt in SUBS:
            if a <= T < b:
                s = sub_image(who, txt)
                img.paste(s, ((W - s.width) // 2, H - s.height - 28), s)
                break
        return img

    encode(os.path.join(HERE, "fechado_ep2.mp4"), wav, (W, H), FPS, int(TOTAL * FPS), make)
    os.remove(wav)


if __name__ == "__main__":
    render()
