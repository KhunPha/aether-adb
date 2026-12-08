import asyncio
import json
import math
import os
import re
import subprocess
import sys
import textwrap
import urllib.request
from pathlib import Path

import edge_tts
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont, ImageOps


BEST_LOCKED_VOICE = "en-US-AndrewMultilingualNeural"

PALETTES = [
    ((18, 24, 48), (52, 72, 132), (99, 102, 241)),
    ((28, 19, 44), (88, 38, 108), (168, 85, 247)),
    ((16, 36, 46), (22, 92, 114), (34, 211, 238)),
    ((42, 20, 28), (112, 36, 52), (244, 63, 94)),
    ((24, 30, 38), (68, 84, 104), (56, 189, 248)),
]


def emit_progress(pct: int, stage: str, extra=None):
    payload = {"type": "progress", "progress": pct, "stage": stage}
    if extra:
        payload.update(extra)
    print(json.dumps(payload, ensure_ascii=False), flush=True)


def load_font(size: int, bold: bool = False, has_khmer: bool = False):
    khmer_candidates = [
        "/usr/share/fonts/truetype/noto/NotoSansKhmer-Bold.ttf",
        "/usr/share/fonts/truetype/noto/NotoSansKhmer-Regular.ttf",
        "/usr/share/fonts/truetype/noto/NotoSansKhmer-ExtraCondensedThin.ttf",
        str(Path.home() / ".local/share/fonts/Unknown Vendor/TrueType/Khmer Banteay Srey L/Khmer_Banteay_Srey_L_Regular.ttf"),
        r"C:\Windows\Fonts\leelawdb.ttf",
        r"C:\Windows\Fonts\khmerui.ttf",
    ]
    if has_khmer:
        for fp in khmer_candidates:
            if os.path.exists(fp):
                try:
                    return ImageFont.truetype(fp, size=size)
                except Exception:
                    pass

    candidates = (
        [
            r"C:\Windows\Fonts\segoeuib.ttf",
            r"C:\Windows\Fonts\arialbd.ttf",
            r"C:\Windows\Fonts\calibrib.ttf",
            "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
            "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
        ]
        if bold
        else [
            r"C:\Windows\Fonts\segoeui.ttf",
            r"C:\Windows\Fonts\arial.ttf",
            r"C:\Windows\Fonts\calibri.ttf",
            "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
            "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
        ]
    )
    for fp in candidates:
        if os.path.exists(fp):
            try:
                return ImageFont.truetype(fp, size=size)
            except Exception:
                pass
    return ImageFont.load_default()


def probe_duration_sec(ffmpeg_path: str, media_path: str) -> float:
    proc = subprocess.run(
        [ffmpeg_path, "-i", media_path],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="ignore",
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )
    m = re.search(r"Duration:\s*(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)", proc.stderr or "")
    if not m:
        return 6.0
    return max(2.5, int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3)))


def download_image_cached(url: str, cache_dir: Path) -> Image.Image | None:
    if not url:
        return None
    safe_name = re.sub(r"[^a-zA-Z0-9]", "_", url)[:72] + ".img"
    target = cache_dir / safe_name
    if not target.exists():
        try:
            req = urllib.request.Request(
                url,
                headers={
                    "User-Agent": "AetherADBStudio/1.0 (https://github.com/aether-adb)",
                    "Accept": "image/*,*/*;q=0.8",
                },
            )
            with urllib.request.urlopen(req, timeout=12) as resp:
                data = resp.read()
            if len(data) < 1024:
                return None
            target.write_bytes(data)
        except Exception:
            return None
    try:
        img = Image.open(target).convert("RGB")
        if img.width < 120 or img.height < 120:
            return None
        return img
    except Exception:
        return None


def make_atmospheric_backdrop(width: int, height: int, idx: int) -> Image.Image:
    c1, c2, accent = PALETTES[idx % len(PALETTES)]
    base = Image.new("RGB", (width, height), c1)
    draw = ImageDraw.Draw(base)

    for y in range(0, height, 4):
        t = y / max(1, height)
        r = int(c1[0] * (1 - t) + c2[0] * t)
        g = int(c1[1] * (1 - t) + c2[1] * t)
        b = int(c1[2] * (1 - t) + c2[2] * t)
        draw.rectangle([0, y, width, y + 4], fill=(r, g, b))

    glow = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(glow)
    cx = int(width * (0.28 + 0.44 * ((idx % 3) / 2.0)))
    cy = int(height * 0.36)
    rad = int(min(width, height) * 0.42)
    gdraw.ellipse([cx - rad, cy - rad, cx + rad, cy + rad], fill=(*accent, 55))
    glow = glow.filter(ImageFilter.GaussianBlur(radius=75))

    combined = Image.alpha_composite(base.convert("RGBA"), glow)
    return combined.convert("RGB")


def draw_wrapped_text(
    draw: ImageDraw.ImageDraw,
    text: str,
    font,
    box_width: int,
    center_x: int,
    bottom_y: int,
    fill=(255, 255, 255),
    stroke_fill=(5, 8, 16),
    max_lines: int = 4,
):
    avg_char = max(8, int(font.size * 0.52))
    wrap_chars = max(18, int(box_width / avg_char))
    lines = textwrap.wrap(text, width=wrap_chars)[:max_lines]
    line_height = int(font.size * 1.32)
    total_h = len(lines) * line_height
    y = bottom_y - total_h
    for line in lines:
        bbox = draw.textbbox((0, 0), line, font=font)
        tw = bbox[2] - bbox[0]
        x = center_x - tw // 2
        draw.text(
            (x, y),
            line,
            font=font,
            fill=fill,
            stroke_width=max(2, font.size // 12),
            stroke_fill=stroke_fill,
        )
        y += line_height


def build_hud_overlay(
    width: int,
    height: int,
    idx: int,
    total: int,
    title: str,
    badge_text: str,
    subtitle_text: str,
    vertical_mode: bool = False,
    cta_banner: str = "",
    enable_subtitles: bool = True,
    enable_hud: bool = True,
) -> Image.Image:
    overlay = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    if not enable_hud and not enable_subtitles and not cta_banner:
        return overlay

    if enable_subtitles or cta_banner:
        sdraw = ImageDraw.Draw(overlay)
        scrim_top = int(height * 0.62)
        for y in range(scrim_top, height, 3):
            alpha = int(210 * ((y - scrim_top) / max(1, height - scrim_top)))
            sdraw.rectangle([0, y, width, y + 3], fill=(5, 8, 15, alpha))

    draw = ImageDraw.Draw(overlay)
    if enable_hud:
        prog_w = int(width * ((idx + 1) / max(1, total)))
        draw.rectangle([0, 0, width, 6], fill=(255, 255, 255, 35))
        draw.rectangle([0, 0, prog_w, 6], fill=(56, 189, 248, 240))

        badge_font = load_font(22 if vertical_mode else 20, bold=True)
        badge = badge_text[:52]
        bb = draw.textbbox((0, 0), badge, font=badge_font)
        bw = (bb[2] - bb[0]) + 28
        bh = (bb[3] - bb[1]) + 18
        bx = 36
        by = 30 if not vertical_mode else 64
        draw.rounded_rectangle(
            [bx, by, bx + bw, by + bh],
            radius=12,
            fill=(12, 18, 34, 200),
            outline=(99, 102, 241, 180),
            width=2,
        )
        draw.text((bx + 14, by + 7), badge, font=badge_font, fill=(199, 210, 254))

        if title:
            t_font = load_font(18, bold=False, has_khmer=bool(re.search(r"[\u1780-\u17FF]", title or "")))
            short_t = title[:36] + ("..." if len(title) > 36 else "")
            tb = draw.textbbox((0, 0), short_t, font=t_font)
            draw.text(
                (width - (tb[2] - tb[0]) - 36, by + 9),
                short_t,
                font=t_font,
                fill=(203, 213, 225, 210),
            )

    if enable_subtitles and subtitle_text:
        sub_font = load_font(36 if vertical_mode else 30, bold=True, has_khmer=bool(re.search(r"[\u1780-\u17FF]", subtitle_text or "")))
        sub_bottom = int(height * (0.82 if cta_banner else 0.93))
        draw_wrapped_text(
            draw,
            subtitle_text,
            sub_font,
            box_width=int(width * 0.86),
            center_x=width // 2,
            bottom_y=sub_bottom,
            max_lines=5 if vertical_mode else 3,
        )

    if cta_banner:
        cta_font = load_font(26 if vertical_mode else 20, bold=True)
        cb = draw.textbbox((0, 0), cta_banner, font=cta_font)
        cw = min(width - 60, (cb[2] - cb[0]) + 40)
        ch = (cb[3] - cb[1]) + 24
        cx = (width - cw) // 2
        cy = height - ch - 48
        draw.rounded_rectangle(
            [cx, cy, cx + cw, cy + ch],
            radius=16,
            fill=(236, 72, 153, 230),
            outline=(255, 255, 255, 200),
            width=2,
        )
        draw.text((cx + (cw - (cb[2] - cb[0])) // 2, cy + 10), cta_banner, font=cta_font, fill=(255, 255, 255))

    return overlay


def render_scene_frame(
    out_png: Path,
    width: int,
    height: int,
    idx: int,
    total: int,
    title: str,
    badge_text: str,
    subtitle_text: str,
    source_img: Image.Image | None,
    vertical_mode: bool = False,
    cta_banner: str = "",
    enable_subtitles: bool = True,
    enable_hud: bool = True,
):
    if source_img is not None:
        bg = ImageOps.fit(source_img, (width, height), method=Image.Resampling.LANCZOS)
        bg = bg.filter(ImageFilter.GaussianBlur(radius=28))
        bg = ImageEnhance.Brightness(bg).enhance(0.38)
    else:
        bg = make_atmospheric_backdrop(width, height, idx)

    canvas = bg.convert("RGBA")

    if source_img is not None:
        pad_x = int(width * (0.06 if vertical_mode else 0.1))
        top_offset = int(height * (0.16 if vertical_mode else 0.11))
        avail_w = width - pad_x * 2
        avail_h = int(height * (0.50 if vertical_mode else 0.62))
        fg = ImageOps.contain(source_img, (avail_w, avail_h), method=Image.Resampling.LANCZOS)
        fx = (width - fg.width) // 2
        fy = top_offset + (avail_h - fg.height) // 2

        frame_overlay = Image.new("RGBA", (width, height), (0, 0, 0, 0))
        fdraw = ImageDraw.Draw(frame_overlay)
        fdraw.rectangle(
            [fx - 6, fy - 6, fx + fg.width + 6, fy + fg.height + 6],
            fill=(8, 12, 22, 160),
            outline=(255, 255, 255, 55),
            width=2,
        )
        canvas = Image.alpha_composite(canvas, frame_overlay)
        canvas.paste(fg, (fx, fy))

    hud = build_hud_overlay(
        width,
        height,
        idx,
        total,
        title,
        badge_text,
        subtitle_text,
        vertical_mode=vertical_mode,
        cta_banner=cta_banner,
        enable_subtitles=enable_subtitles,
        enable_hud=enable_hud,
    )
    canvas = Image.alpha_composite(canvas, hud)
    canvas.convert("RGB").save(out_png, format="PNG")


def render_title_card(out_png: Path, width: int, height: int, title: str, subtitle: str, source_img: Image.Image | None):
    if source_img is not None:
        bg = ImageOps.fit(source_img, (width, height), method=Image.Resampling.LANCZOS)
        bg = bg.filter(ImageFilter.GaussianBlur(radius=22))
        bg = ImageEnhance.Brightness(bg).enhance(0.32)
    else:
        bg = make_atmospheric_backdrop(width, height, 0)

    canvas = bg.convert("RGBA")
    draw = ImageDraw.Draw(canvas)
    has_khmer_title = bool(re.search(r"[\u1780-\u17FF]", f"{title} {subtitle}"))
    title_font = load_font(58 if width > height else 56, bold=True, has_khmer=has_khmer_title)
    sub_font = load_font(28, bold=False, has_khmer=has_khmer_title)

    draw_wrapped_text(
        draw,
        title,
        title_font,
        box_width=int(width * 0.82),
        center_x=width // 2,
        bottom_y=int(height * 0.54),
        fill=(255, 255, 255),
        max_lines=3,
    )
    sb = draw.textbbox((0, 0), subtitle, font=sub_font)
    draw.text(
        ((width - (sb[2] - sb[0])) // 2, int(height * 0.60)),
        subtitle,
        font=sub_font,
        fill=(103, 232, 249),
    )
    canvas.convert("RGB").save(out_png, format="PNG")


async def synthesize_edge_tts(text: str, out_mp3: Path, voice: str):
    communicate = edge_tts.Communicate(text, voice=voice)
    await communicate.save(str(out_mp3))


def synthesize_windows_sapi(text: str, out_wav: Path):
    safe = text.replace("'", "''")
    ps = (
        "Add-Type -AssemblyName System.Speech; "
        "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer; "
        f"$s.SetOutputToWaveFile('{str(out_wav).replace(chr(39), chr(39)*2)}'); "
        f"$s.Speak('{safe}'); "
        "$s.Dispose()"
    )
    subprocess.run(
        ["powershell", "-NoProfile", "-Command", ps],
        check=True,
        capture_output=True,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )


def synthesize_voice(text: str, out_base: Path, voice: str = BEST_LOCKED_VOICE) -> Path:
    clean_text = (text or "").strip() or "Scene continues."
    selected_voice = (voice or BEST_LOCKED_VOICE).strip() or BEST_LOCKED_VOICE
    mp3_path = out_base.with_suffix(".mp3")
    for candidate_voice in ([selected_voice] if selected_voice == BEST_LOCKED_VOICE else [selected_voice, BEST_LOCKED_VOICE]):
        try:
            asyncio.run(synthesize_edge_tts(clean_text, mp3_path, candidate_voice))
            if mp3_path.exists() and mp3_path.stat().st_size > 512:
                return mp3_path
        except Exception:
            pass

    if sys.platform == "win32":
        wav_path = out_base.with_suffix(".wav")
        synthesize_windows_sapi(text, wav_path)
        return wav_path

    raise RuntimeError(f"Failed to synthesize voice ({selected_voice})")


def render_flow_video_segment(
    ffmpeg_path: str,
    flow_clip_mp4: Path,
    overlay_png: Path,
    audio_path: Path,
    out_mp4: Path,
    duration_sec: float,
    width: int,
    height: int,
    vertical_mode: bool = False,
    motion_mode: str = "cinematic",
    scene_index: int = 0,
):
    fade_out_st = max(0.2, duration_sec - 0.35)
    fade_filter = f"fade=t=in:st=0:d=0.35,fade=t=out:st={fade_out_st:.2f}:d=0.35"

    if vertical_mode:
        bg_fg = (
            f"[0:v]split[bg][fg];"
            f"[bg]scale={width}:{height}:force_original_aspect_ratio=increase,crop={width}:{height},boxblur=20:5[b];"
            f"[fg]scale={width}:-2:force_original_aspect_ratio=decrease[f];"
            f"[b][f]overlay=(W-w)/2:(H-h)/2[base];"
            f"[base][1:v]overlay=0:0,fps=24,{fade_filter},format=yuv420p[v]"
        )
    elif motion_mode in ("cinematic", "dynamic"):
        # Subtle camera drift over Flow clip for continuous cinematic feel
        over_w = int(width * 1.08)
        over_h = int(height * 1.08)
        pan_dir = 1 if (scene_index % 2 == 0) else -1
        x_expr = f"(iw-ow)/2+({pan_dir})*(iw-ow)*0.35*min(1\\,t/{max(1.0, duration_sec):.2f})"
        bg_fg = (
            f"[0:v]scale={over_w}:{over_h}:force_original_aspect_ratio=increase,"
            f"crop={width}:{height}:x='{x_expr}':y='(ih-oh)/2'[base];"
            f"[base][1:v]overlay=0:0,fps=24,{fade_filter},format=yuv420p[v]"
        )
    else:
        bg_fg = (
            f"[0:v]scale={width}:{height}:force_original_aspect_ratio=decrease,"
            f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:color=#07090f[base];"
            f"[base][1:v]overlay=0:0,fps=24,{fade_filter},format=yuv420p[v]"
        )

    cmd = [
        ffmpeg_path,
        "-y",
        "-stream_loop",
        "-1",
        "-i",
        str(flow_clip_mp4),
        "-i",
        str(overlay_png),
        "-i",
        str(audio_path),
        "-filter_complex",
        bg_fg,
        "-map",
        "[v]",
        "-map",
        "2:a:0",
        "-t",
        f"{duration_sec:.2f}",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "23",
        "-c:a",
        "aac",
        "-ar",
        "44100",
        "-ac",
        "2",
        "-b:a",
        "128k",
        str(out_mp4),
    ]
    subprocess.run(
        cmd,
        check=True,
        capture_output=True,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )


def render_clip_segment(
    ffmpeg_path: str,
    png_path: Path,
    audio_path: Path | None,
    out_mp4: Path,
    duration_sec: float,
    width: int,
    height: int,
    zoom_in: bool = True,
    motion_mode: str = "cinematic",
    scene_index: int = 0,
):
    fps = 24
    frames = max(48, int(math.ceil(duration_sec * fps)))
    fade_out_st = max(0.2, duration_sec - 0.35)
    fade_filter = f"fade=t=in:st=0:d=0.35,fade=t=out:st={fade_out_st:.2f}:d=0.35"

    if motion_mode == "static":
        vf = f"scale={width}:{height}:force_original_aspect_ratio=decrease,pad={width}:{height}:(ow-iw)/2:(oh-ih)/2,fps={fps},{fade_filter},format=yuv420p"
    else:
        p = f"(on/{frames})"
        if motion_mode == "dynamic":
            max_z = 1.22
            step = "0.0018"
        elif motion_mode == "cinematic":
            max_z = 1.18
            step = "0.0012"
        else:
            max_z = 1.10
            step = "0.0007"

        pattern = scene_index % 7 if motion_mode in ("cinematic", "dynamic") else (0 if zoom_in else 2)

        if pattern == 0:
            # Dolly Push-In + Subtle Pan Right
            z_expr = f"1.0+({max_z - 1.0:.3f})*{p}"
            x_expr = f"(iw-iw/zoom)*(0.44+0.12*{p})"
            y_expr = "(ih-ih/zoom)/2"
        elif pattern == 1:
            # Tracking Pan Left-to-Right
            z_expr = f"{max_z:.2f}"
            x_expr = f"(iw-iw/zoom)*(0.15+0.70*{p})"
            y_expr = "(ih-ih/zoom)/2"
        elif pattern == 2:
            # Pull-Out + Pan Right-to-Left
            z_expr = f"{max_z:.2f}-({max_z - 1.03:.3f})*{p}"
            x_expr = f"(iw-iw/zoom)*(0.82-0.64*{p})"
            y_expr = "(ih-ih/zoom)/2"
        elif pattern == 3:
            # Low-Angle Tilt-Up Reveal
            z_expr = f"{max_z:.2f}"
            x_expr = "(iw-iw/zoom)/2"
            y_expr = f"(ih-ih/zoom)*(0.85-0.70*{p})"
        elif pattern == 4:
            # Establishing Tilt-Down
            z_expr = f"{max_z:.2f}"
            x_expr = "(iw-iw/zoom)/2"
            y_expr = f"(ih-ih/zoom)*(0.15+0.70*{p})"
        elif pattern == 5:
            # Diagonal Crane Push-In
            z_expr = f"1.0+({max_z - 1.0:.3f})*{p}"
            x_expr = f"(iw-iw/zoom)*(0.25+0.50*{p})"
            y_expr = f"(ih-ih/zoom)*(0.72-0.44*{p})"
        else:
            # Steadicam Breathing Float
            z_expr = f"{1.10 + (max_z - 1.10) * 0.5:.3f}+0.025*sin(on*0.08)"
            x_expr = "(iw-iw/zoom)*(0.5+0.25*sin(on*0.05))"
            y_expr = "(ih-ih/zoom)*(0.5+0.20*cos(on*0.04))"

        vf = (
            f"scale={width * 2}:{height * 2},"
            f"zoompan=z='{z_expr}':x='{x_expr}':y='{y_expr}':d={frames}:s={width}x{height}:fps={fps},"
            f"{fade_filter},format=yuv420p"
        )

    if audio_path is not None and audio_path.exists():
        cmd = [
            ffmpeg_path,
            "-y",
            "-loop",
            "1",
            "-i",
            str(png_path),
            "-i",
            str(audio_path),
            "-vf",
            vf,
            "-t",
            f"{duration_sec:.2f}",
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            "23",
            "-c:a",
            "aac",
            "-ar",
            "44100",
            "-ac",
            "2",
            "-b:a",
            "128k",
            "-shortest",
            str(out_mp4),
        ]
    else:
        cmd = [
            ffmpeg_path,
            "-y",
            "-loop",
            "1",
            "-i",
            str(png_path),
            "-f",
            "lavfi",
            "-i",
            "anullsrc=channel_layout=stereo:sample_rate=44100",
            "-vf",
            vf,
            "-t",
            f"{duration_sec:.2f}",
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            "23",
            "-c:a",
            "aac",
            "-ar",
            "44100",
            "-ac",
            "2",
            "-b:a",
            "128k",
            "-shortest",
            str(out_mp4),
        ]

    subprocess.run(
        cmd,
        check=True,
        capture_output=True,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )


def concat_segments(ffmpeg_path: str, segment_paths: list[Path], out_mp4: Path):
    concat_txt = out_mp4.with_suffix(".concat.txt")
    lines = [f"file '{str(p).replace(chr(39), chr(39)*2)}'" for p in segment_paths]
    concat_txt.write_text("\n".join(lines), encoding="utf-8")
    try:
        subprocess.run(
            [
                ffmpeg_path,
                "-y",
                "-f",
                "concat",
                "-safe",
                "0",
                "-i",
                str(concat_txt),
                "-c",
                "copy",
                "-movflags",
                "+faststart",
                str(out_mp4),
            ],
            check=True,
            capture_output=True,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    finally:
        concat_txt.unlink(missing_ok=True)


def main():
    if len(sys.argv) < 2:
        raise SystemExit("Usage: render_story_video.py <job.json>")

    job = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    ffmpeg_path = job["ffmpegPath"]
    work_dir = Path(job["workDir"])
    work_dir.mkdir(parents=True, exist_ok=True)
    img_cache = work_dir / "images"
    img_cache.mkdir(parents=True, exist_ok=True)

    full_out = Path(job["fullOutPath"])
    short_out = Path(job["shortOutPath"])
    full_out.parent.mkdir(parents=True, exist_ok=True)

    storyboard = job["storyboard"]
    scenes = storyboard.get("scenes", [])
    clip_paths = [Path(p) for p in job.get("clipPaths", []) if p and Path(p).exists()]
    render_opts = job.get("renderOptions") or {}
    enable_subtitles = render_opts.get("enableSubtitles", True) is not False
    enable_hud = render_opts.get("enableHud", True) is not False
    motion_mode = str(render_opts.get("motionMode", "cinematic"))
    selected_voice = str(render_opts.get("voice") or job.get("voice") or BEST_LOCKED_VOICE)
    aspect_ratio = str(render_opts.get("aspectRatio") or storyboard.get("aspectRatio") or "16:9")
    style_label = str(render_opts.get("styleLabel") or "3D Animated Story")

    if aspect_ratio == "9:16":
        full_w, full_h, full_vertical = 1080, 1920, True
    elif aspect_ratio == "1:1":
        full_w, full_h, full_vertical = 1080, 1080, False
    else:
        full_w, full_h, full_vertical = 1280, 720, False

    title = storyboard.get("title", "Animated Video Story")
    total_parts = len(scenes)

    loaded_images: dict[str, Image.Image | None] = {}
    if not clip_paths:
        emit_progress(5, f"Downloading visual assets for {total_parts} animated parts...")
        for sc in scenes:
            url = sc.get("imageUrl", "")
            if url and url not in loaded_images:
                loaded_images[url] = download_image_cached(url, img_cache)

    first_img = next((img for img in loaded_images.values() if img is not None), None)

    full_segments: list[Path] = []
    short_segments: list[Path] = []

    emit_progress(10, "Rendering animated opening title card...")
    intro_png = work_dir / "intro_full.png"
    intro_mp4 = work_dir / "intro_full.mp4"
    render_title_card(intro_png, full_w, full_h, title, f"{style_label} · Google Flow", first_img)
    render_clip_segment(ffmpeg_path, intro_png, None, intro_mp4, 2.4, full_w, full_h, zoom_in=True, motion_mode=motion_mode)
    full_segments.append(intro_mp4)

    short_accum_sec = 0.0
    short_target_sec = float(job.get("shortDurationSec", 42))

    for i, sc in enumerate(scenes):
        part_num = sc.get("partNumber", i + 1)
        narration = (sc.get("narration") or sc.get("beat") or "").strip()
        section_label = sc.get("sectionTitle") or sc.get("act") or f"Part {part_num}"

        pct = 12 + int(((i + 1) / max(1, total_parts)) * 72)
        source_mode = f"Google Flow clip + {selected_voice}" if clip_paths else f"Cinematic scene + {selected_voice}"
        emit_progress(pct, f"Rendering Part {part_num}/{total_parts} ({source_mode})...")

        audio_path = synthesize_voice(narration, work_dir / f"voice_{part_num:02d}", selected_voice)
        audio_dur = probe_duration_sec(ffmpeg_path, str(audio_path))
        clip_dur = max(4.0, audio_dur + 0.45)

        if clip_paths:
            flow_clip = clip_paths[i % len(clip_paths)]
            overlay_full = work_dir / f"overlay_full_{part_num:02d}.png"
            mp4_full = work_dir / f"part_full_{part_num:02d}.mp4"
            build_hud_overlay(
                full_w,
                full_h,
                i,
                total_parts,
                title,
                f"PART {part_num}/{total_parts} · {section_label.upper()}",
                narration,
                vertical_mode=full_vertical,
                enable_subtitles=enable_subtitles,
                enable_hud=enable_hud,
            ).save(overlay_full, format="PNG")
            render_flow_video_segment(
                ffmpeg_path, flow_clip, overlay_full, audio_path, mp4_full, clip_dur, full_w, full_h,
                vertical_mode=full_vertical, motion_mode=motion_mode, scene_index=i
            )
            full_segments.append(mp4_full)

            if short_accum_sec < short_target_sec:
                overlay_9x16 = work_dir / f"overlay_9x16_{part_num:02d}.png"
                mp4_9x16 = work_dir / f"part_9x16_{part_num:02d}.mp4"
                build_hud_overlay(
                    1080,
                    1920,
                    i,
                    total_parts,
                    title,
                    f"TEASER PART {part_num} · {section_label.upper()}",
                    narration,
                    vertical_mode=True,
                    cta_banner="WATCH FULL ANIMATION ON YOUTUBE & FACEBOOK",
                    enable_subtitles=enable_subtitles,
                    enable_hud=enable_hud,
                ).save(overlay_9x16, format="PNG")
                render_flow_video_segment(
                    ffmpeg_path, flow_clip, overlay_9x16, audio_path, mp4_9x16, clip_dur, 1080, 1920,
                    vertical_mode=True, motion_mode=motion_mode, scene_index=i
                )
                short_segments.append(mp4_9x16)
                short_accum_sec += clip_dur
        else:
            img = loaded_images.get(sc.get("imageUrl", ""))
            png_full = work_dir / f"frame_full_{part_num:02d}.png"
            mp4_full = work_dir / f"part_full_{part_num:02d}.mp4"
            render_scene_frame(
                png_full,
                full_w,
                full_h,
                i,
                total_parts,
                title,
                f"PART {part_num}/{total_parts} · {section_label.upper()}",
                narration,
                img,
                vertical_mode=full_vertical,
                enable_subtitles=enable_subtitles,
                enable_hud=enable_hud,
            )
            render_clip_segment(
                ffmpeg_path, png_full, audio_path, mp4_full, clip_dur, full_w, full_h, zoom_in=(i % 2 == 0), motion_mode=motion_mode, scene_index=i
            )
            full_segments.append(mp4_full)

            if short_accum_sec < short_target_sec:
                png_9x16 = work_dir / f"frame_9x16_{part_num:02d}.png"
                mp4_9x16 = work_dir / f"part_9x16_{part_num:02d}.mp4"
                render_scene_frame(
                    png_9x16,
                    1080,
                    1920,
                    i,
                    total_parts,
                    title,
                    f"TEASER PART {part_num} · {section_label.upper()}",
                    narration,
                    img,
                    vertical_mode=True,
                    cta_banner="WATCH FULL ANIMATION ON YOUTUBE & FACEBOOK",
                    enable_subtitles=enable_subtitles,
                    enable_hud=enable_hud,
                )
                render_clip_segment(
                    ffmpeg_path, png_9x16, audio_path, mp4_9x16, clip_dur, 1080, 1920, zoom_in=(i % 2 == 0), motion_mode=motion_mode, scene_index=i
                )
                short_segments.append(mp4_9x16)
                short_accum_sec += clip_dur

    outro_png = work_dir / "outro_full.png"
    outro_mp4 = work_dir / "outro_full.mp4"
    render_title_card(outro_png, full_w, full_h, "Thanks For Watching", "Subscribe & Follow for More Full Animations", first_img)
    render_clip_segment(ffmpeg_path, outro_png, None, outro_mp4, 2.4, full_w, full_h, zoom_in=False, motion_mode=motion_mode)
    full_segments.append(outro_mp4)

    emit_progress(88, f"Combining {len(full_segments)} animated segments into Full Story MP4...")
    concat_segments(ffmpeg_path, full_segments, full_out)

    emit_progress(94, f"Combining {len(short_segments)} teaser parts into 9:16 TikTok Short MP4...")
    if short_segments:
        concat_segments(ffmpeg_path, short_segments, short_out)

    full_dur = probe_duration_sec(ffmpeg_path, str(full_out))
    short_dur = probe_duration_sec(ffmpeg_path, str(short_out)) if short_out.exists() else 0.0

    emit_progress(
        100,
        "Full Animated Video & TikTok Short ready!",
        extra={
            "done": True,
            "fullVideoPath": str(full_out),
            "shortVideoPath": str(short_out),
            "fullDurationSec": round(full_dur, 1),
            "shortDurationSec": round(short_dur, 1),
        },
    )


if __name__ == "__main__":
    main()
