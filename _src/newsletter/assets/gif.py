"""프레임 PNG 들을 GIF 하나로 묶는다(make.mjs 다음에). 마지막 장면은 오래 멈춘 뒤 처음부터 다시 돈다.
python3 _src/newsletter/assets/gif.py <프레임 폴더> <출력.gif>"""
import glob, os, sys
from PIL import Image

src, out = sys.argv[1], sys.argv[2]
files = sorted(glob.glob(os.path.join(src, 'f*.png')))
frames = [Image.open(f).convert('RGB') for f in files]
pal = frames[-1].quantize(colors=96, method=Image.Quantize.MEDIANCUT)  # 마지막 장면 색으로 팔레트를 맞춘다(색 번짐 방지)
q = [f.quantize(palette=pal, dither=Image.Dither.NONE) for f in frames]
dur = [50] * (len(q) - 1) + [4500]
q[0].save(out, save_all=True, append_images=q[1:], duration=dur, loop=0, optimize=True, disposal=1)
print(out, len(q), '장', os.path.getsize(out) // 1024, 'KB')
