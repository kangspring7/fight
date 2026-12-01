"""Build the offline HTML and embed the same 10 Hz room simulation used by the server."""
from base64 import b64encode
from io import BytesIO
import json
from pathlib import Path
import subprocess
from PIL import Image, ImageDraw, ImageFilter
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
PHOTO = ROOT / 'promt/photo'


def data_url(mime, data):
    return 'data:' + mime + ';base64,' + b64encode(data).decode('ascii')


def webp_url(image, quality=85):
    out = BytesIO()
    image.save(out, 'WEBP', quality=quality, method=5)
    return data_url('image/webp', out.getvalue())


def sprite_image(cell, max_size=(240, 265)):
    # Remove only light pixels connected to the sheet boundary, preserving white uniforms.
    cell.thumbnail(max_size, Image.Resampling.LANCZOS)
    rgb = cell.convert('RGB')
    mask = rgb.convert('L').point(lambda l: 255 if l > 228 else 0)
    pad = Image.new('L', (mask.width + 2, mask.height + 2), 255)
    pad.paste(mask, (1, 1))
    ImageDraw.floodfill(pad, (0, 0), 128)
    alpha = pad.crop((1, 1, 1+mask.width, 1+mask.height)).point(lambda l: 0 if l == 128 else 255)
    rgb.putalpha(alpha.filter(ImageFilter.GaussianBlur(.4)))
    return rgb.crop(alpha.getbbox() or (0, 0, rgb.width, rgb.height))


def turn_frame(a, b, fraction):
    # Move both silhouettes onto the same interpolated contour before blending.
    # This keeps the coat opaque and avoids a second pair of shoulders during a turn.
    width, height = a.size
    first, second = np.asarray(a), np.asarray(b)
    output = np.zeros_like(first)
    for y in range(height):
        spans = [np.flatnonzero(row[y, :, 3] > 24) for row in (first, second)]
        if any(span.size == 0 for span in spans):
            output[y] = first[y] if fraction < .5 else second[y]
            continue
        starts, ends = ([s[index] for s in spans] for index in (0, -1))
        left = round(starts[0] + fraction * (starts[1] - starts[0]))
        right = round(ends[0] + fraction * (ends[1] - ends[0]))
        count = right-left+1
        samples = []
        for row, start, end in zip((first, second), starts, ends):
            xs = np.linspace(start, end, count)
            lo = xs.astype(int)
            subpixel = (xs-lo)[:, None]
            samples.append(row[y, lo]*(1-subpixel) + row[y, np.minimum(lo+1, width-1)]*subpixel)
        # Premultiplied alpha preserves the source ink colour at antialiased edges.
        front, side = samples
        # As the teacher turns left, reveal features from the left edge first
        # so two sets of eyes or two chalk hands never linger across the full body.
        sweep = np.clip((1.3*fraction - np.linspace(0, 1, count))/.3, 0, 1)[:, None]
        sweep = sweep*sweep*(3-2*sweep)
        wa, wb = front[:, 3:]*(1-sweep), side[:, 3:]*sweep
        alpha = wa + wb
        color = (front[:, :3]*wa + side[:, :3]*wb) / np.maximum(alpha, 1)
        output[y, left:right+1] = np.column_stack((color, alpha)).round().astype(np.uint8)
    return Image.fromarray(output)


def front_expression(body, face, subject):
    # Match the eye line and mouth of each full-body drawing. Replace the
    # features inside the cheeks, retaining the head outline and the collar.
    size = round(body.height * .38)
    patch = face.resize((size, size), Image.Resampling.LANCZOS)
    ys, xs = np.mgrid[0:size, 0:size] * (160 / size)
    distance = np.sqrt(((xs-80)/62)**2 + ((ys-79)/55)**2)
    mask = Image.fromarray(np.rint(np.clip((1-distance)*10, 0, 1)*255).astype(np.uint8))
    center = {'english': .477, 'math': .466, 'chinese': .501}[subject]
    result = body.copy()
    result.paste(patch, (round(body.width*center-size/2), round(body.height*.027)), mask)
    return result


def teacher_strip(bodies, faces, subject):
    width, height = 280, 364
    def register(image, shift=0):
        image = image.resize((round(height*image.width/image.height), height), Image.Resampling.LANCZOS)
        frame = Image.new('RGBA', (width, height))
        frame.alpha_composite(image, ((width-image.width)//2+shift, 0))
        return frame
    # The camera is at the writing board. The teacher faces us at rest and
    # turns into the room, just as in the calm and alert classroom paintings.
    calm = register(front_expression(bodies[0], faces[0], subject))
    side = register(bodies[1], 0 if subject == 'math' else -32)
    back = register(bodies[2])
    # At the scan keyframe the torso faces into the classroom and the head
    # looks back over the shoulder, as in the reference alert illustration.
    seam = round(height * .34)
    over_shoulder = back.copy()
    over_shoulder.paste(side.crop((0, 0, width, seam)), (0, 0))
    frames = [calm]
    for a, b in ((calm, side), (side, over_shoulder)):
        frames.extend(turn_frame(a, b, index/5) for index in range(1, 5))
        frames.append(b)
    frames.append(register(front_expression(bodies[0], faces[1], subject)))
    strip = Image.new('RGBA', (len(frames)*width, height))
    for index, frame in enumerate(frames):
        strip.paste(frame, (index*width, 0))
    return strip


def sprites():
    classroom = ROOT / 'client/assets/resources/classroom'
    result = {'room': data_url('image/webp', (classroom / 'room.webp').read_bytes())}
    for key in ('lectern', 'empty-desk', *(f'stand-{i}' for i in range(1, 5))):
        with Image.open(classroom / f'{key}.png') as image:
            result[key] = webp_url(image, quality=89)
    for skin in range(1, 5):
        with Image.open(PHOTO / f'student/s{skin}.jpeg') as sheet:
            w, h = sheet.size
            boundaries = [.055, .296, .507, .728, .97]
            for col in range(4):
                strip = sheet.crop((round(w*boundaries[col]), 0, round(w*boundaries[col+1]), h))
                strip.thumbnail((305, 870), Image.Resampling.LANCZOS)
                # Find the light gutter between the two poses, including between shoes and hair.
                pixels = np.asarray(strip.convert('RGB')).copy()
                rows, cols = pixels.shape[:2]
                lo, hi = round(rows*.45), round(rows*.63)
                grey = np.asarray(strip.convert('L'), dtype=float)[lo:hi]
                costs = np.maximum(246-grey, 0)**2 + (np.arange(lo,hi)[:,None]/rows-.542)**2*50
                previous=costs[:,0]
                steps=np.zeros(costs.shape,dtype=int)
                for x in range(1,cols):
                    padded=np.pad(previous,2,constant_values=np.inf)
                    candidates=np.stack([padded[k:k+hi-lo] for k in range(5)])
                    steps[:,x]=np.argmin(candidates,axis=0)-2
                    previous=np.min(candidates,axis=0)+costs[:,x]
                y=int(np.argmin(previous))
                seam=np.empty(cols,dtype=int)
                for x in range(cols-1,-1,-1):
                    seam[x]=y+lo
                    y+=steps[y,x]
                for row in (0,1):
                    part=pixels.copy()
                    keep=np.arange(rows)[:,None]<seam
                    part[keep if row else ~keep]=255
                    top,bottom=(int(seam.min()),rows) if row else (0,int(seam.max())+1)
                    result[f's{skin}-{4*row+col}']=webp_url(sprite_image(Image.fromarray(part[top:bottom])))
    for subject, number in [('english',3), ('math',2), ('chinese',1)]:
        with Image.open(PHOTO / f'teacher/t{number}.jpeg') as sheet:
            w,h=sheet.size
            cuts=[0,.37,.73,1] if number==1 else [0,.38,.715,1]
            bodies = [sprite_image(sheet.crop((round(w*cuts[col]), 0, round(w*cuts[col+1]), h)), (405, 480)) for col in range(3)]
        # The three expression sheets share the same eye line. Keep a fixed crop so
        # changing the eyebrows or pupils does not move the head inside the portrait.
        with Image.open(PHOTO / f'teacher/t{number}-face.jpeg') as sheet:
            scale = sheet.width / 760
            faces = []
            for mood, center in enumerate((126, 295, 465, 641)):
                bounds = tuple(round(value * scale) for value in (center-79, 165, center+79, 323))
                face = sheet.crop(bounds).resize((160, 160), Image.Resampling.LANCZOS)
                faces.append(face)
                result[f'{subject}-face-{mood}'] = webp_url(face, 88)
        result[f'{subject}-turn'] = webp_url(teacher_strip(bodies, faces, subject))
    return result


def main():
    template=(ROOT/'scripts/playable.template.html').read_text()
    tracks=ROOT/'client/assets/resources/audio'
    required='sunny rainy foggy lecture slurp crunch spicy water_open soda_open burp tofu bubble timi shout warn correct wrong board scan quiz bell cover gaze'.split()
    sound_urls={name:data_url('audio/mpeg',(tracks/f'{name}.mp3').read_bytes()) for name in required}
    bundle=subprocess.run(['node','scripts/bundle-playable.mjs'],cwd=ROOT,check=True,capture_output=True,text=True).stdout
    values={'CALM_IMAGE': data_url('image/jpeg',(PHOTO/'calm.jpeg').read_bytes()),
            'ANGRY_IMAGE': data_url('image/jpeg',(PHOTO/'angry.jpeg').read_bytes()),
            'SPRITES':json.dumps(sprites()), 'AUDIO':json.dumps(sound_urls),
            'GAME_BUNDLE':bundle, 'SOUND_SCRIPT':(ROOT/'scripts/playable-audio.js').read_text(),
            'PLAYABLE_SCRIPT':(ROOT/'scripts/playable.js').read_text()}
    for key,value in values.items():
        template=template.replace('{{'+key+'}}',value)
    output=ROOT/'output/playable_demo.html'
    output.parent.mkdir(exist_ok=True)
    output.write_text(template, encoding='utf-8')
    print(f'{output} ({output.stat().st_size:,} bytes, {len(sound_urls)} soundtracks)')


if __name__=='__main__':
    main()
