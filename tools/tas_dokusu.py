import numpy as np;from PIL import Image;from scipy.ndimage import gaussian_filter
r=np.random.default_rng(5);N=512
def f(ss,p=1.): 
    a=sum(gaussian_filter(r.standard_normal((N,N)),s,mode='wrap')*s**p for s in ss); return a/a.std()
big=f([6,14,34]);fine=f([.7,1.4,2.6],.8);h=big*.55+fine*.30
veins=np.exp(-(f([10,24])/.07)**2)*.5
v=.60+.085*big+.07*fine-.16*veins; sp=(r.random((N,N))>.992)*gaussian_filter(r.random((N,N)),1); v+=gaussian_filter(sp,.6)*.9
c=np.dstack([v*1.02,v,v*.965]);Image.fromarray(np.uint8(np.clip(c,0,1)*255)).save('cikti/stone.jpg',quality=86)
h=h-veins*1.2;gx=np.roll(h,-1,1)-np.roll(h,1,1);gy=np.roll(h,-1,0)-np.roll(h,1,0);n=np.dstack([-gx*1.5,gy*1.5,np.ones_like(h)]);n/=np.linalg.norm(n,axis=2,keepdims=True)
Image.fromarray(np.uint8((n*.5+.5)*255)).save('cikti/stone_n.jpg',quality=86)
