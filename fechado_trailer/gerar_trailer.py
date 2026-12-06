#!/usr/bin/env python3
"""FECHADO: trailer vertical para YouTube Shorts (1080x1920, 30 fps, ~44 s).

Usa cenas dos episodios 1 e 2. Gera trailer_shorts.mp4, trailer_shorts.srt e guiao_trailer.md.
"""
import importlib.util
import math
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("fechado_ep2_video", os.path.join(HERE, "..", "fechado_ep2", "gerar_video.py"))
ep2 = importlib.util.module_from_spec(spec)
sys.modules["fechado_ep2_video"] = ep2
spec.loader.exec_module(ep2)
base = ep2.base

SW, SH, FPS = 1080, 1920, 30
font, seg, F_B, F_R, F_S = base.font, base.seg, base.F_B, base.F_R, base.F_S

# (inicio, fim, cena, tempo dentro da cena, texto grande, fala)
CLIPS = [
    (0, 4, base.s_door, 12.0, "A PORTA\nNÃO ABRE.", ("NARRADOR", "Uma manhã, a porta do Rui deixou de abrir.")),
    (4, 8, base.s_window, 6.0, "LÁ FORA,\nSÓ NEVOEIRO.", ("RUI", "Não se vê a rua. Não se vê nada.")),
    (8, 12, base.s_radio, 21.5, "NÃO ABRAS\nA PORTA.", ("RÁDIO", "Não abram a porta... a ninguém.")),
    (12, 16, base.s_knock, 5.6, "A NINGUÉM.", ("SOM", "TOC. TOC. TOC.")),
    (16, 20, ep2.s_note, 14.0, "EPISÓDIO 2", ("RUI", "\"Não respondas à voz.\"")),
    (20, 24, ep2.s_vent, 30.0, "ALGUÉM\nSOBREVIVEU.", ("ALBANO", "Já vi isto uma vez. Durou nove dias.")),
    (24, 28, ep2.s_window, 12.4, "ESTÁ CADA VEZ\nMAIS PERTO.", ("RUI", "Mas isto é um terceiro andar!")),
    (28, 32, ep2.s_night, 15.8, "NÃO OUÇAS\nO TEU NOME.", ("VOZ", "Rui. Rui. Rui.")),
    (32, 36, ep2.s_night, 43.0, "EM QUEM\nCONFIAS?", ("ALBANO", "Eu não deixei bilhete nenhum.")),
]
TOTAL = 44.0
HIGHLIGHT = {"NÃO", "NINGUÉM.", "NEVOEIRO.", "SOBREVIVEU.", "PERTO.", "NOME.", "CONFIAS?", "2"}


def big_text(d, text, y0, t):
    f = font(F_B, 92)
    pop = 1 - 0.25 * (1 - seg(t, 0, 0.25))
    for i, line in enumerate(text.split("\n")):
        words = line.split(" ")
        widths = [d.textlength(w + " ", font=f) for w in words]
        x = (SW - sum(widths) + d.textlength(" ", font=f)) / 2
        y = y0 + i * 110 + (1 - pop) * 60
        for w, wd in zip(words, widths):
            col = (255, 210, 60) if w in HIGHLIGHT else (255, 255, 255)
            d.text((x + 4, y + 4), w, font=f, fill=(0, 0, 0, 200))
            d.text((x, y), w, font=f, fill=col + (int(255 * seg(t, 0, 0.2)),))
            x += wd


def end_card(img, d, t):
    img.paste((0, 0, 0), (0, 0, SW, SH))
    fog = base.fog_region(SW, 700, t + 3, 5, base=(18, 20, 30), n=20, alpha=45)
    fog = Image.blend(fog, Image.new("RGB", fog.size, (10, 12, 20)), 0.75)
    img.paste(fog, (0, 1220), Image.linear_gradient("L").resize((SW, 700)))
    f = font(F_S, 170)
    a = int(255 * seg(t, 0.2, 1.2))
    d.text(((SW - d.textlength("FECHADO", font=f)) / 2, 620), "FECHADO", font=f, fill=(235, 235, 240, a))
    lines = [("Episódio 2", font(F_B, 64), (255, 210, 60), 1.0),
             ("A Voz do Outro Lado", font(F_R, 56), (230, 230, 235), 1.4),
             ("JÁ NO CANAL", font(F_B, 72), (255, 90, 90), 2.4),
             ("Vê o Episódio 1 primeiro", font(F_R, 42), (190, 190, 200), 3.2)]
    y = 880
    for txt, fnt, col, ts in lines:
        d.text(((SW - d.textlength(txt, font=fnt)) / 2, y), txt, font=fnt, fill=col + (int(255 * seg(t, ts, ts + 0.6)),))
        y += 120 if fnt.size > 60 else 90
    if t > 4:
        r = 50 + 6 * math.sin(t * 6)
        cx, cy = SW / 2, 1520
        d.rounded_rectangle([cx - 230, cy - r, cx + 230, cy + r], radius=int(r), fill=(220, 30, 30))
        s = "SUBSCREVE"
        fb = font(F_B, 48)
        d.text((cx - d.textlength(s, font=fb) / 2, cy - 28), s, font=fb, fill=(255, 255, 255))


def render():
    subs = [(a + 0.4, b - 0.3, w, txt) for a, b, _, _, _, (w, txt) in CLIPS]
    ep2.write_srt(os.path.join(HERE, "trailer_shorts.srt"), subs)
    with open(os.path.join(HERE, "guiao_trailer.md"), "w", encoding="utf-8") as f:
        f.write("# FECHADO: trailer para Shorts\n\nVertical 1080x1920, 44 segundos. "
                "Cada fala tem cerca de 3 segundos: lê de forma curta e intensa.\n\n")
        for a, b, w, txt in subs:
            f.write(f"- `{base.tc(a, False)}–{base.tc(b, False)}` **{w}**: {txt}\n")
        f.write(f"- `00:36–00:44` Cartão final: FECHADO, Episódio 2, já no canal (sem falas)\n")

    A = ep2.Audio(TOTAL, seed=5)
    for a, b, fn, *_ in CLIPS:
        A.boom(a, 0.35)
    for k in (12.3, 12.9, 13.5):
        A.knock(k, 0.6)
    for k in (28.4, 29.4, 30.4):
        A.boom(k, 0.55)
    A.heartbeat(24, 36)
    A.add(36, A.tone(82.4, 7, 0.4) + A.tone(98, 7, 0.4) + 0.5 * A.tone(123.5, 7, 0.4), 0.2)
    A.boom(36, 0.7)
    wav = os.path.join(HERE, "_audio.wav")
    A.save(wav)

    scene = Image.new("RGB", (base.W, base.H))
    img = Image.new("RGB", (SW, SH))
    allsubs = subs

    def make(fi):
        T = fi / FPS
        d = ImageDraw.Draw(img, "RGBA")
        clip = next((c for c in CLIPS if c[0] <= T < c[1]), None)
        if clip is None:
            end_card(img, d, T - 36)
        else:
            a, b, fn, t0, text, (who, line) = clip
            t = t0 + (T - a)
            ep2_sub = [(T - 1, T + 1, who, line)]
            fn(scene, ImageDraw.Draw(scene, "RGBA"), t,
               {"T": T + 100, "talk": who == "RUI" and a + 0.4 <= T < b - 0.3, "subs": ep2_sub})
            zoom = 1 + 0.06 * (T - a) / (b - a)
            bgsmall = scene.resize((160, 90)).filter(ImageFilter.GaussianBlur(3))
            bg = bgsmall.resize((int(SH * 16 / 9), SH))
            left = (bg.width - SW) // 2
            img.paste(Image.blend(bg.crop((left, 0, left + SW, SH)), Image.new("RGB", (SW, SH)), 0.55))
            fw, fh = int(SW * zoom), int(SW * zoom * 9 / 16)
            fr = scene.resize((fw, fh))
            cx = (fw - SW) // 2
            img.paste(fr.crop((cx, 0, cx + SW, fh)), (0, 700))
            d = ImageDraw.Draw(img, "RGBA")
            big_text(d, text, 300, T - a)
            if a + 0.4 <= T < b - 0.3:
                s = ep2.sub_image(who, line, size=44, maxw=900)
                img.paste(s, ((SW - s.width) // 2, 700 + fh + 60), s)
            edge = min(T - a, b - T)
            if edge < 0.12:
                img.paste(Image.blend(img, Image.new("RGB", (SW, SH), (255, 255, 255)), 0.5 * (1 - edge / 0.12)))
        return img

    ep2.encode(os.path.join(HERE, "trailer_shorts.mp4"), wav, (SW, SH), FPS, int(TOTAL * FPS), make)
    os.remove(wav)


if __name__ == "__main__":
    render()
