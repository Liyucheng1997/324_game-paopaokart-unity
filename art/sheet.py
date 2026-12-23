"""usage: python sheet.py out.png cols files..."""
import sys; from PIL import Image
o, c, fs = sys.argv[1], int(sys.argv[2]), sys.argv[3:]; im = [Image.open(f).convert('RGB') for f in fs]; w, h = im[0].size; r = -(-len(im) // c)
s = Image.new('RGB', (w * c, h * r)); [s.paste(i, ((k % c) * w, (k // c) * h)) for k, i in enumerate(im)]; s.save(o)
