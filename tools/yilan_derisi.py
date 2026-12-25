import numpy as np;from PIL import Image;from scipy.ndimage import gaussian_filter
# yılan derisi: u çevre, v boy; döşenebilir pullar + baklava desen
W,H=256,512;r=np.random.default_rng(2);y,x=np.mgrid[0:H,0:W].astype(float)
nu,nv=16,32;a=x/W*nu;b=y/H*nv;row=np.floor(b);fx=(a+.5*(row%2))%1-.5;fy=b%1
best=np.zeros((H,W));idx=np.zeros((H,W))
for k in(1,0):   # üst üste binen pullar
    ro=row-k;px=(a+.5*(ro%2));ix=np.floor(px);dx=px%1-.5;dy=(fy+k)/1.75
    h=1-(np.abs(dx)/.52)**2.2-(np.abs(dy-.45)/.56)**2.6;m=h>0;top=h*.5+dy*.75
    best=np.where(m,top,best);idx=np.where(m,ix%nu*37+ro%nv*11,idx)
rnd=(np.sin(idx*12.9898)*43758.5)%1
u=x/W;v=y/H;back=np.abs(((u-.25+.5)%1)-.5)*2   # sırt u=.25 (kameraya bakan)
z=np.abs(((v*4)%1)-.5)*2;dia=back/.62+z*.95
pat=np.where(dia<.62,.34,np.where(dia<.86,1.25,.72));belly=back>.72;pat=np.where(belly,1.05,pat)
val=pat*(.78+.28*rnd)*(.45+.75*np.clip(best,0,1));val+=.03*r.standard_normal((H,W))
c=np.dstack([val,val*.97,val*.9]);Image.fromarray(np.uint8(np.clip(c*.8,0,1)*255)).save('assets/scale.jpg',quality=86)
h=gaussian_filter(best,.8,mode='wrap')*3;gx=np.roll(h,-1,1)-np.roll(h,1,1);gy=np.roll(h,-1,0)-np.roll(h,1,0);n=np.dstack([-gx*1.6,gy*1.6,np.ones_like(h)]);n/=np.linalg.norm(n,axis=2,keepdims=True)
Image.fromarray(np.uint8((n*.5+.5)*255)).save('assets/scale_n.jpg',quality=86)
