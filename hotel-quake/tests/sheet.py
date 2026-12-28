import sys
from PIL import Image
out,cols,*f=sys.argv[1:]; cols=int(cols); im=[]
for p in f:
    try: im.append(Image.open(p).convert('RGB'))
    except Exception as e: print('missing',p)
w,h=im[0].size; W=Image.new('RGB',(w*cols,h*((len(im)+cols-1)//cols)))
for i,a in enumerate(im): W.paste(a.resize((w,h)),((i%cols)*w,(i//cols)*h))
W.save(out)
