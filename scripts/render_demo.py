"""Render the classroom loop from the two supplied illustrations. Run from any directory."""
from __future__ import annotations

import math
import os
import platform
import random
import subprocess
from functools import lru_cache
from pathlib import Path
from tempfile import TemporaryDirectory

import imageio_ffmpeg
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps
from build_audio import DEMO_TURN_AT, DEMO_WARN_AT, write_demo_mix

ROOT = Path(__file__).resolve().parents[1]
W, H = 1280, 720
FPS, FRAME_COUNT = 24, 120
ANCHORS = {
    "teacher": (.50, .62), "alert_pos": (.66, .25),
    "s1_noodle": (.16, .58), "s2_spicy": (.33, .58),
    "s3_tofu": (.68, .58), "s4_crispy": (.86, .58),
}
STUDENTS = ["s1_noodle", "s2_spicy", "s3_tofu", "s4_crispy"]
PAPER = (252, 245, 221, 255)
INK = (36, 48, 44, 255)


def point(key: str, dx: float = 0, dy: float = 0) -> tuple[int, int]:
    x, y = ANCHORS[key]
    return round((x + dx) * W), round((y + dy) * H)


@lru_cache(maxsize=None)
def font(size: int) -> ImageFont.FreeTypeFont:
    apple = ["/System/Library/Fonts/PingFang.ttc", "/System/Library/Fonts/STHeiti Medium.ttc",
             "/System/Library/Fonts/Hiragino Sans GB.ttc"]
    windows = ["C:/Windows/Fonts/msyh.ttc", "C:/Windows/Fonts/simhei.ttf"]
    linux = ["/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
             "/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc"]
    groups = {"Darwin": apple, "Windows": windows, "Linux": linux}
    choices = [os.environ.get("CLASSROOM_CJK_FONT", ""), *groups.get(platform.system(), []),
               *apple, *windows, *linux]
    for path in choices:
        if Path(path).is_file():
            return ImageFont.truetype(path, size)
    raise RuntimeError("缺少中文字体，请安装 Noto Sans CJK 或设置 CLASSROOM_CJK_FONT。")


def smooth(u: float) -> float:
    u = max(0., min(1., u))
    return u * u * (3 - 2 * u)


class Patch:
    """Feathered image patch with a bottom pivot so desks remain stationary."""

    def __init__(self, base: Image.Image, box: tuple[int, int, int, int]):
        self.box = box
        self.im = base.crop(box)
        w, h = self.im.size
        y, x = np.ogrid[:h, :w]
        distance = np.minimum(np.minimum(x, w - 1 - x), np.minimum(y, h - 1 - y))
        alpha = np.clip(distance / 23, 0, 1)
        self.mask = Image.fromarray((255 * alpha ** 2 * (3 - 2 * alpha)).astype(np.uint8))

    def paste(self, scene: Image.Image, sy: float = 1., dx: float = 0.) -> None:
        w, h = self.im.size
        inv_scale = 1 / sy
        sample = self.im.transform((w, h), Image.Transform.AFFINE,
                                   (1, 0, -dx, 0, inv_scale, (1 - inv_scale) * h),
                                   Image.Resampling.BICUBIC)
        scene.paste(sample, self.box[:2], self.mask)


def student_patch(base: Image.Image, key: str) -> Patch:
    cx, cy = point(key)
    return Patch(base, (cx - 110, cy - 170, cx + 110, cy + 100))


def rounded(draw: ImageDraw.ImageDraw, box: tuple, radius: int, fill: tuple,
            outline: tuple | None = None, width: int = 1) -> None:
    draw.rounded_rectangle(box, radius, fill, outline, width)


def hud(ui: ImageDraw.ImageDraw, t: float) -> None:
    warning = DEMO_WARN_AT <= t < DEMO_TURN_AT
    progress = (15 + 25 * (t / DEMO_WARN_AT) ** 1.6 if t < DEMO_WARN_AT
                else min(100, 40 + 60 * (t - DEMO_WARN_AT)))
    tint = min(1., (progress - 15) / 85)
    accent = (round(245 - 16 * tint), round(195 - 116 * tint), round(85 - 17 * tint), 255)
    rounded(ui, (376, 13, 904, 69), 17, (20, 33, 30, 229), (229, 222, 191, 180), 2)
    ui.ellipse((397, 29, 420, 52), outline=PAPER, width=2)
    ui.line([(408, 33), (408, 40), (414, 43)], fill=PAPER, width=2)
    remain = 105 - int(min(t, 3.5))
    ui.text((433, 41), f"{remain // 60:02}:{remain % 60:02}", anchor="lm", font=font(29), fill=PAPER)
    ui.line((526, 28, 526, 55), fill=(210, 215, 194, 130), width=1)
    ui.text((546, 42), "老师怀疑度", anchor="lm", font=font(22), fill=PAPER)
    rounded(ui, (669, 36, 807, 48), 6, (96, 108, 91, 255))
    blink = warning and (int((t - DEMO_WARN_AT) * 16) % 2 == 1)
    rounded(ui, (669, 36, 669 + round(138 * progress / 100), 48), 6,
            (255, 225, 188, 255) if blink else accent)
    ui.text((882, 41), f"{round(progress)}%", anchor="rm", font=font(24), fill=PAPER)


def quiz(ui: ImageDraw.ImageDraw, t: float) -> None:
    y = 612 + round(115 * (1 - smooth((t - 3.5) / .20)))
    rounded(ui, (221, y + 3, 1059, y + 90), 11, (45, 43, 31, 118))
    rounded(ui, (220, y, 1060, y + 86), 11, (255, 248, 229, 246), (78, 67, 48, 235), 2)
    rounded(ui, (238, y + 14, 431, y + 41), 5, (144, 58, 42, 255))
    ui.text((334, y + 27), "英语老师突击抽查", font=font(20), anchor="mm", fill=PAPER)
    ui.text((239, y + 59), "刚才老师讲了哪个单词？", font=font(26), anchor="lm", fill=INK)
    for x, w, label in [(661, 144, "A. Apple"), (820, 218, "B. 俺没偷吃")]:
        rounded(ui, (x, y + 23, x + w, y + 65), 9, (233, 226, 201, 246), (137, 131, 107, 255))
        ui.text((x + w / 2, y + 44), label, font=font(23), anchor="mm", fill=INK)


def food_particles(draw: ImageDraw.ImageDraw, t: float) -> None:
    # Offsets locate the actual bowl, tofu skewer and mouth within each student's patch.
    bx, by = point("s1_noodle", -.003, .059)
    for i in range(5):
        u = (t * .73 + i / 5) % 1.
        x = bx - 26 - 70 * u - 6 * math.sin(u * 6 + i)
        y = by - 9 - 82 * u
        r = 5 + u * 12
        a = round(170 * math.sin(math.pi * u))
        draw.arc((x - r, y - .54*r, x + r, y + .54*r), 18, 326,
                 fill=(255, 252, 239, a), width=3)
    for i in range(2):
        u = (t * 1.3 + i / 2) % 1.
        r = 12 + 23 * u
        draw.arc((bx + 36-r, by-19-r*.75, bx+36+r, by-19+r*.75),
                 305, 55, fill=(255, 241, 196, int(150*(1-u))), width=2)
    tx, ty = point("s3_tofu", .035, -.015)
    for i in range(3):
        points = []
        for j in range(27):
            u = j / 26
            x = tx + 11 * i + 3 * u + (3 + 5*u) * math.sin(9*u - 4*t + i)
            points.append((x, ty - 82*u))
        for j in range(26):
            a = round(146 * (1 - j/26))
            draw.line(points[j:j+2], fill=(88, 141, 40, a), width=4)
    cx, cy = point("s4_crispy", 0., -.03)
    for i in range(8):
        u = (t * 1.4 + i / 8) % 1.
        dx = (24 + i * 3) * u * (-1 if i % 2 else 1)
        x, y = cx + dx, cy - 35 * u + 62 * u*u + i % 3
        radius = 2.1 + (i % 2)
        draw.polygon([(x-radius, y-1), (x+1, y-radius), (x+radius+1, y+radius)],
                     fill=(255, 203, 63, round(235 * (1-u))))


def sweat(draw: ImageDraw.ImageDraw, t: float) -> None:
    for i, (key, dx, dy) in enumerate([
        ("s1_noodle", .047, -.091), ("s2_spicy", .055, -.088), ("s4_crispy", .054, -.125)
    ]):
        cx, cy = point(key, dx, dy)
        u = ((t - 2.8) * .73 + .34 + .25 * i) % 1
        y = cy + 34 * u*u
        a = round(215 * (1 - smooth((u - .70)/.30)))
        fill = (103, 193, 222, a)
        draw.polygon([(cx, y-11), (cx-6, y+1), (cx+6, y+1)], fill=fill)
        draw.ellipse((cx-6, y-3, cx+6, y+8), fill=fill)
        draw.line((cx-1, y-2, cx-2, y+2), fill=(241, 253, 251, a), width=2)


class Scene:
    def __init__(self):
        source = ROOT / "promt" / "photo"
        self.calm, self.angry = [ImageOps.exif_transpose(Image.open(source / name)).convert("RGB")
                                 .resize((W,H), Image.Resampling.LANCZOS)
                                 for name in ("calm.jpeg", "angry.jpeg")]
        self.students = [student_patch(self.calm, key) for key in STUDENTS]
        self.nervous = student_patch(self.angry, "s4_crispy")
        tx, ty = point("teacher")
        self.teacher = Patch(self.calm, (tx-155, ty-326, tx+145, ty+198))
        ny, nx = np.ogrid[-1:1:H*1j, -1:1:W*1j]
        self.edges = (np.clip((nx**2 + ny**2 - .48) / 1.2, 0, 1) ** 1.15 * 210).astype("uint8")
        self.seam: Image.Image | None = None

    def frame(self, t: float) -> Image.Image:
        eating = t < 2.8
        image = (self.calm if eating else self.angry).copy()
        overlay = Image.new("RGBA", image.size)
        draw = ImageDraw.Draw(overlay)
        if eating:
            self.teacher.paste(image, dx=1.8 * math.sin(3*t))
            for i, patch in enumerate(self.students):
                patch.paste(image, sy=1 + .025 * math.sin(t * (6+i*.18) + i*1.7))
            food_particles(draw, t)
            if t >= DEMO_WARN_AT:
                u = t - DEMO_WARN_AT
                tint = Image.new("RGB", image.size, (174, 18, 26))
                vignette = Image.fromarray((self.edges * (.52 + .25*math.sin(9*math.pi*u))).astype("uint8"))
                image.paste(tint, mask=vignette)
                scale = 1.25 * smooth(u/.40) if u < .40 else 1.25 - .25 * smooth((u-.40)/.3)
                if scale > 0:
                    x,y = point("alert_pos")
                    r = 34*scale
                    draw.ellipse((x-r,y-r,x+r,y+r),fill=(207,50,45,248),outline=PAPER,width=3)
                    draw.text((x,y), "!", anchor="mm", fill=PAPER, font=font(max(1,round(53*scale))))
        else:
            class_time = min(t, 3.5)
            self.nervous.paste(image, dx=2.3 * math.sin(58 * class_time))
            sweat(draw, class_time)
        image = Image.alpha_composite(image.convert("RGBA"), overlay).convert("RGB")
        if 2.8 <= t < 3.05:
            u = (t-2.8) / .25
            zoom = 1 + .06*(1-u)**2
            width, height = W/zoom, H/zoom
            rng = random.Random(round(t*FPS))
            dx = (W-width) * (.5+.30*rng.uniform(-1,1))
            dy = (H-height) * (.5+.30*rng.uniform(-1,1))
            image = image.resize((W,H), Image.Resampling.BICUBIC, (dx,dy,dx+width,dy+height))
            # The first frame after the cut is ceil(2.8 * FPS).
            flash = int(t * FPS + 1e-6) - math.ceil(2.8*FPS)
            if flash in (0,1,2):
                image = Image.blend(image, Image.new("RGB", image.size, "white"), (.42,.22,.08)[flash])
        ui = Image.new("RGBA", image.size)
        canvas = ImageDraw.Draw(ui)
        hud(canvas, t)
        if t >= 3.5:
            quiz(canvas, t)
        image = Image.alpha_composite(image.convert("RGBA"), ui).convert("RGB")
        # Return to the exact opening pose for a clean loop at both 24 and 15 fps.
        if t > 4.72:
            if self.seam is None:
                self.seam = self.frame(0.)
            image = Image.blend(image, self.seam, smooth((t-4.72) / .225))
        return image


def render() -> None:
    scene = Scene()
    out = ROOT / "output"
    debug = out / "debug"
    debug.mkdir(parents=True, exist_ok=True)
    ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
    # Feed lossless source frames to *both* encoders. Pre-encoding as H.264 would
    # add changing compression noise to otherwise static pixels in the GIF.
    with TemporaryDirectory(dir=out) as tmp:
        mp4, gif = [Path(tmp) / ("classroom_demo." + ext) for ext in ("mp4", "gif")]
        soundtrack = Path(tmp) / "classroom.wav"
        write_demo_mix(soundtrack, ffmpeg)
        filters = ("[0:v]split[v][g];[g]fps=15,scale=800:450:flags=area,gblur=sigma=0.45,split[a][b];"
                   "[a]palettegen=max_colors=192[p];[b][p]paletteuse=dither=bayer:"
                   "bayer_scale=5:diff_mode=rectangle[gif]")
        cmd = [ffmpeg, "-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt",
               "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", "-i", str(soundtrack),
               "-filter_complex", filters, "-map", "[v]", "-map", "1:a:0",
               "-c:a", "aac", "-b:a", "128k", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18",
               "-preset", "fast", "-movflags", "+faststart", str(mp4),
               "-map", "[gif]", "-loop", "0", str(gif)]
        with subprocess.Popen(cmd, stdin=subprocess.PIPE) as process:
            assert process.stdin is not None
            try:
                for index in range(FRAME_COUNT):
                    frame = scene.frame(index / FPS)
                    process.stdin.write(frame.tobytes())
                process.stdin.close()
            except BaseException:
                process.kill()
                raise
            if process.wait() != 0:
                raise RuntimeError("FFmpeg 编码失败")
        if gif.stat().st_size >= 5_000_000:
            raise RuntimeError(f"GIF 超出 5 MB 预算，共 {gif.stat().st_size} 字节")
        for src in (mp4, gif):
            src.replace(out / src.name)
        for n, t in enumerate((1., 2.6, 4.), 1):
            scene.frame(t).save(debug / f"frame_{n}.png")
    for file in [out / "classroom_demo.mp4", out / "classroom_demo.gif", *sorted(debug.glob("frame_*.png"))]:
        print(f"{file.relative_to(ROOT)}  {file.stat().st_size:,} bytes")


if __name__ == "__main__":
    render()
