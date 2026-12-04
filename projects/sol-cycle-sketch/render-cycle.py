"""Draw the project-specific bicycle and scenery over the LightEngine 2D render."""
import io
import json
import math
import subprocess
from bisect import bisect_right
from pathlib import Path

from PIL import Image, ImageDraw

PROJECT = Path(__file__).resolve().parent
WIDTH = 1080
OVERLAY_HEIGHT = 1280
INK = "#26343a"
FRAME = "#d45e43"
JERSEY = "#247c70"
PAPER = "#faf6ee"


def polyline(draw, points, color=INK, width=7):
    draw.line(points, fill=color, width=width, joint="curve")
    radius = width / 2
    for x, y in (points[0], points[-1]):
        draw.ellipse((x-radius, y-radius, x+radius, y+radius), fill=color)


def tree(draw, x, ground_y, size, colors):
    trunk_top = (x + 10 * size, ground_y - 170 * size)
    polyline(draw, [(x, ground_y), (x-4*size, ground_y-70*size), trunk_top], "#776e57", max(4, round(15*size)))
    polyline(draw, [(x, ground_y-80*size), (x-44*size, ground_y-142*size)], "#776e57", max(3, round(9*size)))
    polyline(draw, [(x+4*size, ground_y-123*size), (x+52*size, ground_y-159*size)], "#776e57", max(3, round(7*size)))
    for offset_x, offset_y, radius, color in [
        (-54, -175, 59, colors[0]), (47, -183, 62, colors[0]),
        (0, -229, 73, colors[1]), (12, -185, 61, colors[1])
    ]:
        cx, cy, r = x+offset_x*size, ground_y+offset_y*size, radius*size
        draw.ellipse((cx-r, cy-r, cx+r, cy+r), fill=color, outline="#607960", width=max(2, round(3*size)))


def landscape(index):
    image = Image.new("RGBA", (WIDTH, OVERLAY_HEIGHT))
    draw = ImageDraw.Draw(image)
    if index == 0:
        for x, top in [(126, 565), (329, 490), (665, 532), (859, 623)]:
            for dx in (0, 36, 72):
                for dy in (0, 47, 94):
                    draw.rounded_rectangle((x+dx, top+dy, x+dx+17, top+dy+24), radius=3, fill="#b7c4c0")
        draw.rounded_rectangle((973, 743, 1012, 845), radius=8, fill="#6e7b77", outline=INK, width=3)
        for light_y, color in [(760, "#ca735b"), (790, "#c6ac76"), (820, "#73a48b")]:
            draw.ellipse((984, light_y, 1002, light_y+18), fill=color)
        polyline(draw, [(992, 845), (992, 968)], "#6e7b77", 6)
        return image
    if index == 1:
        draw.ellipse((-475, 465, 755, 1050), fill="#e2ecd0")
        draw.ellipse((420, 532, 1450, 1050), fill="#d6e7ce")
        for x, ground, scale in [(98, 899, 1.55), (304, 818, 1.1), (534, 790, 0.75), (785, 861, 1.25), (1015, 921, 1.65)]:
            tree(draw, x, ground, scale, ("#91b78b", "#a7c392"))
        draw.polygon([(0, 1024), (1080, 918), (1080, 1155), (0, 1184)], fill="#e1ddd1")
        polyline(draw, [(0, 1024), (1080, 918)], "#9a9b8a", 4)
        polyline(draw, [(0, 1184), (1080, 1155)], "#a9a58e", 4)
        for x in range(18, 1010, 173):
            polyline(draw, [(x, 1118-x*0.075), (x+80, 1112-x*0.075)], "#f8f5e8", 6)
        return image
    draw.ellipse((808, 378, 926, 496), fill="#f4cf7b")
    draw.ellipse((-370, 599, 950, 1160), fill="#e2ebd2")
    draw.ellipse((318, 704, 1448, 1239), fill="#d4e6c8")
    tree(draw, 201, 925, 1.5, ("#8cb08a", "#a8c08a"))
    tree(draw, 655, 815, 0.76, ("#9dbb87", "#acc692"))
    tree(draw, 963, 948, 1.34, ("#93b688", "#a9c790"))
    draw.rounded_rectangle((-30, 1032, 1120, 1160), radius=39, fill="#e9dbc3")
    for y in (1019, 1041):
        draw.rounded_rectangle((742, y, 932, y+14), radius=4, fill="#b68260", outline=INK, width=3)
    draw.rounded_rectangle((728, 1067, 942, 1083), radius=4, fill="#b68260", outline=INK, width=3)
    for x in (752, 918):
        polyline(draw, [(x, 1016), (x, 1108)], "#655b53", 7)
    for x, y in [(87,996),(305,979),(979,991),(1029,972),(704,990),(552,972)]:
        polyline(draw, [(x-6,y-7),(x,y),(x+7,y-10)], "#7fa574", 4)
    return image


def cyclist(image, x, ground_y, scale, wheel_phase, crank_phase, riding, stretch=0):
    draw = ImageDraw.Draw(image)
    def point(dx, dy):
        return (x+dx*scale, ground_y+dy*scale)

    def line(points, color=INK, width=7):
        polyline(draw, [point(*position) for position in points], color, max(2, round(width*scale)))

    def circle(cx, cy, radius, fill, outline=None, width=1):
        draw.ellipse((*point(cx-radius, cy-radius), *point(cx+radius, cy+radius)),
                     fill=fill, outline=outline, width=max(1, round(width*scale)))

    for wheel_x in (-110, 110):
        circle(wheel_x, -75, 73, None, INK, 9)
        circle(wheel_x, -75, 64, None, "#969d8b", 2)
        for spoke in range(6):
            phase = wheel_phase + spoke * math.tau / 6
            line([(wheel_x,-75),(wheel_x+62*math.cos(phase),-75+62*math.sin(phase))], "#7d8882", 2)
        circle(wheel_x, -75, 6, INK)

    line([(-110,-75),(-36,-153),(0,-65),(-110,-75)], FRAME, 10)
    line([(-36,-153),(80,-147),(0,-65)], FRAME, 10)
    line([(110,-75),(80,-147),(83,-174),(98,-174)], INK, 8)
    line([(-50,-159),(-20,-159)], INK, 10)
    line([(73,-174),(105,-174)], INK, 7)
    circle(0,-65,13,None,INK,4)
    pedal_x = 23*math.cos(crank_phase)
    pedal_y = 23*math.sin(crank_phase)
    line([(-pedal_x,-65-pedal_y),(pedal_x,-65+pedal_y)], INK, 4)

    if riding:
        bob = 3*math.sin(crank_phase*2)
        hip, back, head = (-36,-164+bob),(20,-220+bob),(55,-254+bob)
        line([hip,(-34,-109),(-pedal_x,-65-pedal_y)], "#526866", 8)
        line([hip,back], JERSEY, 20)
        line([back,(54,-196),(89,-174)], INK, 8)
        line([hip,(24,-118),(pedal_x,-65+pedal_y)], INK, 9)
        line([(pedal_x-7,-65+pedal_y),(pedal_x+10,-65+pedal_y)], INK, 8)
    else:
        shift = -257
        hip, back, head = (shift,-84),(shift,-171),(shift,-219)
        line([hip,(shift-15,-42),(shift-24,-5),(shift-40,-5)], INK, 8)
        line([hip,(shift+22,-40),(shift+31,-5),(shift+47,-5)], INK, 8)
        line([hip,back], JERSEY, 20)
        hand_y = -112-118*stretch
        reach = 38+40*stretch
        line([back,(shift-40,-157-28*stretch),(shift-reach,hand_y)], INK, 8)
        line([back,(shift+39,-153-28*stretch),(shift+reach,hand_y)], INK, 8)

    head_x, head_y = head
    circle(head_x,head_y,32,PAPER,INK,6)
    line([(head_x-29,head_y-12),(head_x-18,head_y-29),(head_x+5,head_y-34),
          (head_x+26,head_y-20),(head_x+34,head_y-11)], JERSEY, 9)
    circle(head_x+13,head_y-2,3,INK)
    line([(head_x+7,head_y+12),(head_x+14,head_y+16),(head_x+21,head_y+11)], INK, 3)


def duration_frames(clip):
    count = subprocess.check_output([
        "ffprobe", "-v", "error", "-select_streams", "v:0",
        "-show_entries", "stream=nb_frames", "-of", "default=nw=1:nk=1", str(clip)
    ], text=True)
    return int(count.strip())


def render():
    storyboard = json.loads((PROJECT/"storyboard.json").read_text(encoding="utf-8"))
    timing = json.loads((PROJECT/"timing.json").read_text(encoding="utf-8"))
    fps = storyboard["meta"]["fps"]
    cuts = [chunk["end"] for chunk in timing["chunks"][:-1]]
    windows = [0, *cuts, timing["duration"]]
    layers = [landscape(index) for index in range(3)]
    clip = Path("renders/sketch-base.mp4")
    output = "renders/sol-cycle-sketch-final.mp4"
    frame_count = duration_frames(PROJECT/clip)
    encoder = subprocess.Popen([
        "ffmpeg", "-y", "-v", "error", "-filter_complex_threads", "2", "-i", str(clip),
        "-framerate", str(fps), "-f", "image2pipe", "-c:v", "png", "-i", "pipe:0",
        "-filter_complex", "[0:v][1:v]overlay=0:0:shortest=1,ass=sol-cycle-sketch.th_TH.ass:fontsdir=../../assets/fonts",
        "-map", "0:a:0", "-c:v", "libx264", "-preset", "fast", "-crf", "17", "-pix_fmt", "yuv420p",
        "-threads", "4", "-c:a", "copy", "-movflags", "+faststart", output
    ], stdin=subprocess.PIPE, cwd=PROJECT)
    assert encoder.stdin is not None
    with encoder.stdin as stream:
        for frame in range(frame_count):
            time = frame / fps
            shot = bisect_right(cuts, time)
            progress = (time-windows[shot])/(windows[shot+1]-windows[shot])
            image = layers[min(shot, 2)].copy()
            if shot == 0:
                x, y, scale = 204+630*progress, 1119, 0.86
                cycle = time * 5
            elif shot == 1:
                x, y, scale = 278+463*progress, 1120, 1.25
                cycle = time * 5.6
            elif shot == 2:
                x, y, scale = 190+458*(1-(1-progress)**2), 1120, 1
                cycle = 10*(1-(1-progress)**2)
            else:
                x, y, scale = 648, 1120, 1
                cycle = 10
            stretch = min(1, progress*3) if shot == 3 else 0
            cyclist(image, x, y, scale, x/(75*scale), cycle, shot != 3, stretch)
            packet = io.BytesIO()
            image.save(packet, format="PNG", compress_level=1)
            stream.write(packet.getvalue())
    if encoder.wait() != 0:
        raise RuntimeError("FFmpeg composite render failed")
    print(f"Rendered {frame_count} composited frames: {output}")


if __name__ == "__main__":
    render()
