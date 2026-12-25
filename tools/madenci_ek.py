import numpy as np;from PIL import Image,ImageDraw;from scipy.ndimage import gaussian_filter
import os
KAYNAK=os.environ.get('KAYNAK','kaynak')
M=KAYNAK+'/mh/proxies/'
Image.open(M+'eyes/HighPolyEyes/textures/grey_eye.png').convert('RGB').resize((256,256)).save('cikti/eye.jpg',quality=88)
Image.open(M+'clothes/shoes01/textures/shoes01_diffuse.png').convert('RGB').save('cikti/shoe.jpg',quality=86)
Image.open(M+'clothes/shoes01/textures/shoes01_normal.png').convert('RGB').save('cikti/shoe_n.jpg',quality=86)
r=np.random.default_rng(3);N=512;a=sum(gaussian_filter(r.standard_normal((N,N)),s,mode='wrap')*s for s in(1,3,9,25));a/=a.std()
im=Image.fromarray(np.uint8(np.clip(225+a*9,0,255)));d=ImageDraw.Draw(im)
for _ in range(130):
    x,y=r.integers(0,N,2);l=r.integers(6,46);t=r.random()*6.28;d.line([x,y,x+l*np.cos(t),y+l*np.sin(t)],fill=int(r.integers(120,200)),width=1)
b=np.asarray(im).astype(float);dirt=np.clip(gaussian_filter(r.standard_normal((N,N)),14,mode='wrap')*22-.25,0,1)*.28
b=b*(1-dirt);Image.fromarray(np.uint8(np.dstack([b,b*.985,b*.96]))).save('cikti/scuff.jpg',quality=85)
