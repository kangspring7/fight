"""Pack the reference poses used by the playable web classroom into the Creator sprite sheet."""
import base64
from io import BytesIO
from PIL import Image
from build_playable import ROOT, sprites

CELL_W, CELL_H, COLUMNS = 192, 248, 10


def unpack(url):
    return Image.open(BytesIO(base64.b64decode(url.split(',', 1)[1]))).convert('RGBA')


def main():
    artwork = sprites()
    poses = [unpack(artwork[f's{skin}-{pose}']) for skin in range(1, 5) for pose in range(8)]
    for teacher in ('english', 'math', 'chinese'):
        strip = unpack(artwork[f'{teacher}-turn'])
        width = strip.width // 12
        for frame in range(12):
            poses.append(strip.crop((frame * width, 0, (frame + 1) * width, strip.height)))
    result = Image.new('RGBA', (COLUMNS * CELL_W, 7 * CELL_H))
    for index, pose in enumerate(poses):
        pose.thumbnail((CELL_W - 4, CELL_H - 4), Image.Resampling.LANCZOS)
        x = (index % COLUMNS) * CELL_W + (CELL_W - pose.width) // 2
        y = (index // COLUMNS + 1) * CELL_H - pose.height - 2
        result.alpha_composite(pose, (x, y))
    output = ROOT / 'client/assets/resources/classroom/actors.webp'
    result.save(output, 'WEBP', quality=87, method=5)
    print(f'{output.name}: {len(poses)} poses, {output.stat().st_size:,} bytes')


if __name__ == '__main__':
    main()
