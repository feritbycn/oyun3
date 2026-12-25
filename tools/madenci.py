"""Madenci modelini MakeHuman CC0 verilerinden kurar -> hero.bin + dokular."""
import numpy as np, gzip, json, sys, struct, os
from PIL import Image, ImageFilter
from scipy.ndimage import gaussian_filter, distance_transform_edt
KAYNAK=os.environ.get('KAYNAK','kaynak')
D=KAYNAK+'/mpfb2/src/mpfb/data/'; M=KAYNAK+'/mh/proxies/'; S=KAYNAK+'/mh/skins/'
OUT=sys.argv[1]; rng=np.random.default_rng(7)
V=[];T=[];groups={};g=None
for l in open(D+'3dobjs/base.obj'):
    p=l.split()
    if not p: continue
    if p[0]=='v': V.append(list(map(float,p[1:4])))
    elif p[0]=='vt': T.append(list(map(float,p[1:3])))
    elif p[0]=='g': g=p[1]; groups.setdefault(g,[])
    elif p[0]=='f': groups[g].append([[int(a)-1 for a in q.split('/')[:2]] for q in p[1:]])
V=np.array(V);T=np.array(T)
def tgt(n,w):
    with gzip.open(D+'targets/'+n+'.target.gz','rt') as f:
        for l in f:
            if l[0]=='#': continue
            p=l.split()
            if len(p)==4: V[int(p[0])]+=w*np.array(list(map(float,p[1:])))
mc='macrodetails/'
tgt(mc+'caucasian-male-young',.55);tgt(mc+'caucasian-male-old',.45)
for a,w in(('young',.55),('old',.45)):
    tgt(mc+f'universal-male-{a}-maxmuscle-averageweight',.55*w); tgt(mc+f'universal-male-{a}-averagemuscle-averageweight',.25*w)
    tgt(mc+f'universal-male-{a}-maxmuscle-maxweight',.2*w)
for n,w in {'nose/nose-hump-incr':.45,'nose/nose-scale-vert-incr':.2,'nose/nose-volume-incr':.25,'chin/chin-width-incr':.5,'chin/chin-prominent-incr':.3,
 'cheek/l-cheek-bones-incr':.5,'cheek/r-cheek-bones-incr':.5,'head/head-rectangular':.35,'head/head-age-incr':.35,'forehead/forehead-nubian-incr':.25,
 'eyes/l-eye-bag-incr':.4,'eyes/r-eye-bag-incr':.4,'neck/neck-scale-horiz-incr':.35,
 'expression/units/caucasian/eyebrows-left-down':.5,'expression/units/caucasian/eyebrows-right-down':.5,
 'eyes/l-eye-height2-incr':.35,'eyes/r-eye-height2-incr':.35,'expression/units/caucasian/mouth-compression':.35}.items(): tgt(n,w)
# iskelet
R=json.load(open(D+'rigs/standard/rig.mixamo.json'))['bones']; W=json.load(open(D+'rigs/standard/weights.mixamo.json'))['weights']
cube={k:np.unique([c[0] for f in v for c in f]) for k,v in groups.items() if k.startswith('joint')}
def jp(j): return V[cube[j['cube_name']]].mean(0) if j['strategy']=='CUBE' else V[j['vertex_indices']].mean(0)
names=[];
def add(n):
    if n in names: return
    if R[n]['parent']: add(R[n]['parent'])
    names.append(n)
for n in R: add(n)
bones=[dict(n=n.replace('mixamorig:',''),p=names.index(R[n]['parent']) if R[n]['parent'] else -1,h=jp(R[n]['head']).round(4).tolist(),t=jp(R[n]['tail']).round(4).tolist()) for n in names]
BW=np.zeros((len(V),len(names)),np.float32)
for n,l in W.items():
    for i,w in l: BW[i,names.index(n)]=w
BW/=np.maximum(BW.sum(1,keepdims=True),1e-6)
def quads2tris(F): return [t for f in F for t in ([f[0],f[1],f[2]],[f[0],f[2],f[3]])[:len(f)-2]]
def flat(v,t,w,tris):
    """(v,vt) çiftlerini tek indekse indir"""
    key={};idx=[];vi=[];ti=[]
    for tr in tris:
        for c in tr:
            c=tuple(c)
            if c not in key: key[c]=len(vi); vi.append(c[0]); ti.append(c[1])
            idx.append(key[c])
    vi=np.array(vi);ti=np.array(ti)
    n=norms(v,np.array([[c[0] for c in tr] for tr in tris]))
    return dict(p=v[vi],n=n[vi],uv=t[ti],w=w[vi],i=np.array(idx),src=vi)
def norms(v,f):
    n=np.zeros_like(v);c=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]])
    for k in range(3): np.add.at(n,f[:,k],c)
    return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-9)
def proxy(n):
    d=json.load(open(M+n+'/'+n.split('/')[1]+'.json')); m=d['metadata']
    r=np.array(m['ref_vIdxs']);w=np.array(m['weights']);o=np.array(m['offsets'])
    v=(V[r]*w[...,None]).sum(1)+o; bw=(BW[r]*np.maximum(w,0)[...,None]).sum(1); bw/=np.maximum(bw.sum(1,keepdims=True),1e-6)
    uv=np.array(d['uvs'][0]).reshape(-1,2)
    a=d['faces'];i=0;F=[]
    while i<len(a):
        t=a[i];i+=1;q=4 if t&1 else 3
        vi=a[i:i+q];i+=q
        if t&2:i+=1
        if t&4:i+=1
        ui=a[i:i+q] if t&8 else [0]*q
        if t&8:i+=q
        if t&16:i+=1
        if t&32:i+=q
        if t&64:i+=1
        if t&128:i+=q
        F.append([[x,y] for x,y in zip(vi,ui)])
    return v,uv,bw,F
def raster(uv,attr,tri,N):
    out=np.zeros((N,N,attr.shape[1]),np.float32);mask=np.zeros((N,N),bool);P=uv*[N,-N]+[0,N]-.5
    for t in tri:
        a,b,c=P[t];lo=np.maximum(np.floor(P[t].min(0)).astype(int),0);hi=np.minimum(np.ceil(P[t].max(0)).astype(int)+1,N)
        if (hi<=lo).any(): continue
        x,y=np.meshgrid(np.arange(lo[0],hi[0]),np.arange(lo[1],hi[1]));d=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1])
        if abs(d)<1e-9: continue
        u=((b[1]-c[1])*(x-c[0])+(c[0]-b[0])*(y-c[1]))/d;v=((c[1]-a[1])*(x-c[0])+(a[0]-c[0])*(y-c[1]))/d;w=1-u-v
        k=(u>=-.03)&(v>=-.03)&(w>=-.03)
        out[y[k],x[k]]=(u[k,None]*attr[t[0]]+v[k,None]*attr[t[1]]+w[k,None]*attr[t[2]]);mask[y[k],x[k]]=True
    return out,mask
def fill(img,mask):
    i=distance_transform_edt(~mask,return_distances=False,return_indices=True);return img[i[0],i[1]]
def noise(N,s,seed=0,oct=4):
    r=np.random.default_rng(seed);o=np.zeros((N,N))
    for k in range(oct):
        a=gaussian_filter(r.standard_normal((N,N)),s/2**k,mode='wrap');o+=a/a.std()/2**k
    return o/o.std()
def nrm(h,k): 
    gx=(np.roll(h,-1,1)-np.roll(h,1,1))*k;gy=(np.roll(h,-1,0)-np.roll(h,1,0))*k
    n=np.dstack([-gx,gy,np.ones_like(h)]);n/=np.linalg.norm(n,axis=2,keepdims=True);return n
def load(p,N,mode='RGB'): return np.asarray(Image.open(p).convert(mode).resize((N,N),Image.LANCZOS)).astype(np.float32)/255
def save(a,n,q=86):
    im=Image.fromarray((np.clip(a,0,1)*255).astype(np.uint8)); im.save(OUT+'/'+n+('.png' if a.shape[2]==4 else '.jpg'),**({} if a.shape[2]==4 else dict(quality=q,subsampling=0)))
parts={}
body=quads2tris(groups['body']); hy=V[cube['joint-neck']].mean(0)[1]; hd=V[cube['joint-head']].mean(0); ey=V[cube['joint-l-eye']].mean(0)
wr=V[cube['joint-l-hand']].mean(0)
print('neck',hy,'head',hd,'eye',ey,'wrist',wr,'ymin',V[[c[0] for f in groups['body'] for c in f]].min(0),V[[c[0] for f in groups['body'] for c in f]].max(0))
ct=np.array([V[[c[0] for c in t]].mean(0) for t in body])
hb=[names.index(n) for n in names if 'LeftHand' in n or 'RightHand' in n]; hw=BW[:,hb].sum(1); tw=np.array([hw[[c[0] for c in t]].mean() for t in body])
head=[t for t,c in zip(body,ct) if c[1]>hy-1.1 and abs(c[0])<1.25]
parts['skin']=flat(V,T,BW,head)
# eldiven
gl=[t for t,w in zip(body,tw) if w>.25]; nb=norms(V,np.array([[c[0] for c in t] for t in body])); Vg=V+nb*.055
parts['glove']=flat(Vg,T,BW,gl)
v,uv,bw,F=proxy('eyes/HighPolyEyes'); parts['eye']=flat(v,uv,bw,[t for t in quads2tris(F) if not (uv[[c[1] for c in t]].mean(0)[0]>.86 and uv[[c[1] for c in t]].mean(0)[1]<.15)])
cv,cuv,cbw,cF=proxy('clothes/male_casualsuit01'); ctri=quads2tris(cF)
cc=np.array([cv[[c[0] for c in t]].mean(0) for t in ctri]); ank=V[cube['joint-l-ankle']].mean(0)[1]
C=flat(cv,cuv,cbw,[t for t,c in zip(ctri,cc) if c[1]>ank-.12])
parts['cloth']=C
v,uv,bw,F=proxy('clothes/shoes01'); st=quads2tris(F); parts['shoe']=flat(v,uv,bw,[t for t in st if v[[c[0] for c in t]].mean(0)[1]<ank+.30])
# --- yelek: gövde kumaşının dışa itilmiş kopyası
N=1024; shY=V[cube['joint-l-shoulder']].mean(0); wa=V[cube['joint-pelvis']].mean(0)[1]
print('shoulder',shY,'pelvis',wa,'ankle',ank)
tb=[names.index(n) for n in ('Spine','Spine1','Spine2','Hips','Neck','LeftShoulder','RightShoulder','LeftArm','RightArm') if n in [b['n'] for b in bones] or True and ('mixamorig:'+n) in names] if False else [names.index('mixamorig:'+n) for n in ('Spine','Spine1','Spine2','Hips','Neck','LeftShoulder','RightShoulder')]
vt=[t for t,c in zip(ctri,cc) if c[1]>wa-.75 and abs(c[0])<shY[0]+.75 and c[1]<hy+.5]
nc=norms(cv,np.array([[c[0] for c in t] for t in ctri]))
vs=cv+nc*.13; ed=np.array([[t[a][0],t[(a+1)%3][0]] for t in vt for a in range(3)]); 
for _ in range(14):
    acc=np.zeros_like(vs);cntv=np.zeros(len(vs)); np.add.at(acc,ed[:,0],vs[ed[:,1]]);np.add.at(acc,ed[:,1],vs[ed[:,0]]);np.add.at(cntv,ed[:,0],1);np.add.at(cntv,ed[:,1],1)
    k_=np.clip((wa+1.6-cv[:,1])/.8,0,.6)[:,None]; m_=cntv>0; vs[m_]=vs[m_]*(1-k_[m_])+acc[m_]/cntv[m_][:,None]*k_[m_]
Yv=flat(vs,cuv,cbw,vt); parts['vest']=Yv
at=np.hstack([cv,cbw[:,tb].sum(1,keepdims=True)])[C['src']]
pos,mk=raster(C['uv'],at,C['i'].reshape(-1,3),N); pos=fill(pos,mk); X,Y,Z,TW=[pos[...,k] for k in range(4)]
cn=load(M+'clothes/male_casualsuit01/textures/male_casualsuit01_normal.png',N)
cd=load(M+'clothes/male_casualsuit01/textures/male_casualsuit01_diffuse.png',N); ao=load(M+'clothes/male_casualsuit01/textures/male_casualsuit01_ao.png',N,'L')
ao=np.where(mk,ao,1);ao=.35+.65*ao
belt=wa+.55
lum=cd.mean(2); shirt=(Y>wa+.45)
dirt=np.clip(.5+.28*noise(N,26,3)+.12*noise(N,5,4),0,1)
weave=1+.05*noise(N,.8,9,1)
base=cd*1.0
sh=np.clip(lum/ max(lum[shirt&mk].mean(),.01),.35,1.7)[...,None]
# oduncu gömleği: kareli dokuma
u=(np.arctan2(X,Z)*2.4+ np.where(abs(X)>1.9,abs(X)*1.0,0))
def band(t,p,w): f=np.abs(((t/p)%1)-.5)*2; return np.clip((w-f)/.12,0,1)
b1=band(Y+.25*abs(X),.62,.42);b2=band(u,.62,.42);b3=band(Y+.25*abs(X)+.31,.62,.1);b4=band(u+.31,.62,.1)
pl=np.ones((N,N,3))*[.29,.075,.055]
pl=pl*(1-.5*(b1+b2)[...,None]/1)+0; pl=np.clip(pl,0.02,1); pl=pl*(1-.35*(b3+b4)[...,None])+.35*(b3+b4)[...,None]*np.array([.42,.36,.27])
shirtc=pl*sh*1.35
jean=cd*np.array([.72,.66,.60])*1.0
col=np.where(shirt[...,None],shirtc,jean)
# diz / paça tozu
dust=np.clip((ank+3.2-Y)/3.2,0,1)*.55+np.clip(1-abs(Y-(V[cube['joint-l-knee']].mean(0)[1]))/.8,0,1)*.4*(Z>0)
k=np.clip(dust*dirt*1.5+.16*dirt*shirt,0,.8)[...,None]
col=col*(1-k)+np.array([.36,.31,.255])*k
col=col*ao[...,None]*weave[...,None]
save(fill(col,mk),'cloth')
save(cn,'cloth_n',90)
# yelek dokusu
shx=shY[0]; arm=np.clip((Y-(shY[1]-1.7))/1.7,0,1)
edge=[ (shx+.12-.28*arm*0)-abs(X), Y-(wa-.35) ]
front=Z>np.interp(Y,[wa,shY[1]],[.35,-.0])
neckr=np.where(front, np.hypot(X/ .92,(Y-(hy+.25))/2.1)-1, np.hypot(X/1.05,(Y-(hy+.3))/1.0)-1)*.6
hole=np.hypot((abs(X)-(shx+.42))/.62,(Y-(shY[1]-.55))/1.25)-1
al=np.minimum.reduce([edge[0],edge[1],neckr,hole*.7])
org=np.ones((N,N,3))*[.93,.27,.035]
wr_=np.clip(sh,.6,1.35)
vcol=org*wr_
wv=1+.07*np.sign(np.sin(np.arange(N)*2.2))[None,:]*np.sign(np.sin(np.arange(N)*2.2))[:,None]; vcol=vcol*wv[...,None]
def strip(m,c): 
    m=np.clip(m,0,1)[...,None]; return lambda a:a*(1-m)+np.array(c)*m
H=shY[1]-wa
for y0 in (wa+.28*H,wa+.56*H):
    vcol=strip((.33-abs(Y-y0))/.02,[.80,.86,.12])(vcol); vcol=strip((.215-abs(Y-y0))/.02,[.80,.82,.84])(vcol)
vb=(abs(abs(X)-shx*.60)); up=Y>wa+.56*H
vcol=strip(np.where(up,(.30-vb)/.02,0),[.80,.86,.12])(vcol); vcol=strip(np.where(up,(.19-vb)/.02,0),[.80,.82,.84])(vcol)
zip_=np.where(Z>.2,(.045-abs(X))/.012,0); vcol=strip(zip_,[.06,.06,.065])(vcol)
vcol=strip(np.clip((.07-al)/.02,0,1),[.09,.09,.095])(vcol)
k=np.clip((dirt-.42)*.95,0,.55)[...,None]; vcol=vcol*(1-k)+np.array([.17,.13,.10])*k
vcol*=ao[...,None]
refl=np.clip(np.maximum.reduce([(.215-abs(Y-(wa+.28*H)))/.02,(.215-abs(Y-(wa+.56*H)))/.02,np.where(up,(.19-vb)/.02,0)]),0,1)
gy,gx=np.mgrid[0:N,0:N]/N; al=np.where((gx>.70)&(gx<.81)&(gy>.50)&(gy<.72),-1,al); A=np.clip(al/.012+.5,0,1); A[~mk]=0; 
save(np.dstack([fill(vcol,mk),fill(np.dstack([A]),np.ones_like(mk))[...,0]]),'vest')
# ten
N=1024; sk=load(S+'old_caucasian_male/textures/old_lightskinned_male_diffuse.png',N)*.55+load(S+'middleage_caucasian_male/textures/middleage_lightskinned_male_diffuse.png',N)*.45
P=parts['skin']; pos,mk=raster(P['uv'],P['p'],P['i'].reshape(-1,3),N); pos=fill(pos,mk); X,Y,Z=[pos[...,k] for k in range(3)]
lum=sk.mean(2); hp=lum-gaussian_filter(lum,5)
u0,v0=P['uv'].min(0),P['uv'].max(0); print('skin uv',u0,v0)
sk=sk*np.array([.92,.80,.72]); sk*=(1+.045*noise(N,1.2,11,2)+.05*noise(N,9,12))[...,None]
red=np.exp(-(((Y-(ey[1]-.42))/.26)**2+(X/.62)**2))*(Z>.6); sk*=1-red[...,None]*np.array([-.10,.09,.08])
g=np.clip(.20+.16*noise(N,14,5)+.07*noise(N,3,6),0,.42)*(1-.4*np.exp(-((Y-ey[1])/.35)**2)); sk=sk*(1-g[...,None]*.8)+np.array([.09,.075,.065])*g[...,None]*.8
save(np.where(True,fill(sk,mk),0),'skin',90)
h=hp*5+noise(N,1.0,21,2)*.05
save(nrm(h,.75)*.5+.5,'skin_n',88)
# --- kıl telleri
def scatter(mask,n):
    F=P['i'].reshape(-1,3); a,b,c=P['p'][F[:,0]],P['p'][F[:,1]],P['p'][F[:,2]]; cen=(a+b+c)/3; w=mask(cen)*np.linalg.norm(np.cross(b-a,c-a),axis=1)
    f=rng.choice(len(F),n,p=w/w.sum()); r=rng.random((n,2)); s=np.sqrt(r[:,:1]); u=1-s; v_=r[:,1:]*s; ww=1-u-v_
    pp=u*a[f]+v_*b[f]+ww*c[f]; nn=u*P['n'][F[f,0]]+v_*P['n'][F[f,1]]+ww*P['n'][F[f,2]]; bwv=u*P['w'][F[f,0]]+v_*P['w'][F[f,1]]+ww*P['w'][F[f,2]]
    k=mask(pp)>rng.random(n)*.98; return pp[k],nn[k]/np.linalg.norm(nn[k],axis=1,keepdims=True),bwv[k]
hairs=dict(p=[],n=[],w=[],c=[],i=[]);cnt=0
def strands(pp,nn,bw,direc,L,wd,colf,lift=.35,seg=2):
    global cnt
    n=len(pp); d=direc(pp,nn); d+=rng.normal(0,.16,(n,3)); d/=np.linalg.norm(d,axis=1,keepdims=True)
    L=L(pp)*rng.uniform(.65,1.15,n); side=np.cross(d,nn);side/=np.maximum(np.linalg.norm(side,axis=1,keepdims=True),1e-6)
    ph=rng.random(n); 
    # tel genişliği kameraya dönük kalsın diye teğet düzlemde rastgele çevrilir
    side=side+nn*rng.uniform(-.5,.5,(n,1)); side/=np.linalg.norm(side,axis=1,keepdims=True)
    c=colf(pp,n)
    for s in range(seg+1):
        t=s/seg; q=pp+d*(L*t)[:,None]+nn*(lift*L*t*(1-.55*t))[:,None]+np.array([0,-1,0])*(L*.16*t*t)[:,None]-nn*.012
        wdt=wd*(1-.85*t)
        for sg in ((-1,1) if s<seg else (0,)):
            hairs['p'].append(q+side*sg*wdt); hairs['n'].append(nn*.8+side*sg*.5+d*.2); hairs['w'].append(bw); hairs['c'].append(c*(.55+.55*t))
    base=cnt; idx=np.arange(n)
    for s in range(seg):
        a=base+2*s*n+idx;b=a+n
        if s<seg-1: c_=a+2*n;dd=b+2*n; hairs['i']+= [np.stack([a,b,c_],1),np.stack([b,dd,c_],1)]
        else: hairs['i'].append(np.stack([a,b,base+2*seg*n+idx],1))
    cnt+=(2*seg+1)*n
pr=P['p'][abs(P['p'][:,0])<.02]; pr=pr[pr[:,2]>1.2]; pr=pr[np.argsort(-pr[:,1])]; print(np.round(pr[(pr[:,1]<7.9)&(pr[:,1]>6.9)][:,1:],3).tolist())
pf=pr[(pr[:,1]<7.62)&(pr[:,1]>7.15)]
mth=np.array([0,float(os.environ.get('MY','7.36')),1.45])
ear=hd
def sm(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
top=P['p'][:,1].max(); jawb=V[cube['joint-jaw']].mean(0); print('jaw',jawb,'top',top)
chinY=P['p'][(abs(P['p'][:,0])<.1)&(P['p'][:,2]>mth[2]-.5)&(P['p'][:,1]<mth[1]-.2)][:,1]
def beard(p):
    x,y,z=abs(p[:,0]),p[:,1],p[:,2]
    # yanaktan favoriye yükselen üst sınır
    upb=np.interp(z,[ey[2]-1.15,ey[2]-.65,ey[2]-.25,ey[2]+.25],[ey[1]+.05,ey[1]-.55,mth[1]+.12,mth[1]-.06])
    m=sm(.10,-.06,y-upb)*sm(ey[2]-1.32,ey[2]-1.12,z)*sm(mth[1]-1.35,mth[1]-1.05,y)
    lipm=1-sm(1.25,1.0,np.hypot(x/.40,(y-mth[1])/.17)); m=m*lipm
    return m
def stache(p):
    x,y,z=abs(p[:,0]),p[:,1],p[:,2]; top_=mth[1]+.40-.42*np.clip(x/.55,0,1)**1.4
    return (y<top_)*(y>mth[1]+.10-.35*np.clip((x-.3)/.3,0,1))*(x<.60)*(z>mth[2]-.6)*1.
def hairm(p):
    x,y,z=abs(p[:,0]),p[:,1],p[:,2]; return ((x<.80)&((z<ey[2]-1.05)|((z<ey[2]-.78)&(y>ey[1]-.2)))&(y>ey[1]-.75+.5*sm(ey[2]-2.2,ey[2]-1.2,z))&(y<ey[1]+1.0)&(np.hypot(z-hd[2],0)>-9)).astype(float)
def grey(p,n,g0=.35,dark=(.075,.046,.030)):
    m=(rng.random(n)<g0+.35*np.exp(-((abs(p[:,0])-.0)/.35)**2)*(p[:,1]<mth[1]-.2))[:,None]; j=rng.uniform(.75,1.3,(n,1))
    return np.where(m,np.array([.20,.175,.155]),np.array(dark))*j
def bd(p,n): 
    d=np.zeros_like(p); d[:,1]=-1; d[:,2]=.28*sm(ey[2]-.9,ey[2]-.2,p[:,2]); d[:,0]=np.sign(p[:,0])*.10; return d+n*.22
def sd(p,n): d=np.zeros_like(p); d[:,0]=np.sign(p[:,0])*(.25+abs(p[:,0])*1.6); d[:,1]=-.75; return d+n*.18
def hdr(p,n): d=np.zeros_like(p); d[:,1]=-.8; d[:,2]=-.65; return d+n*.1
a=scatter(beard,12000); strands(*a,bd,lambda p:.10+.20*sm(mth[1]+.05,mth[1]-.45,p[:,1])*sm(ey[2]-1.0,ey[2]-.3,p[:,2]),.0085,lambda p,n:grey(p,n))
a=scatter(stache,1900); strands(*a,sd,lambda p:.17+0*p[:,0],.0085,lambda p,n:grey(p,n,.25))
a=scatter(hairm,5000); strands(*a,hdr,lambda p:.17+0*p[:,0],.010,lambda p,n:grey(p,n,.4),lift=.12)
for s in (1,-1):
    e=ey*[s,1,1]
    def brow(p):
        x=(p[:,0]*s-.17)/.62; yc=ey[1]+.135+.10*np.sin(np.clip(x,0,1)*2.2)-.05*x; hh=.075*(1-.55*np.clip(x,0,1)); return ((x>0)&(x<1)&(abs(p[:,1]-yc)<hh)&(p[:,2]>ey[2]-.35))*1.
    def bdir(p,n):
        x=np.clip((p[:,0]*s-.17)/.62,0,1); d=np.zeros_like(p); d[:,0]=s*(.35+.65*x); d[:,1]=.75-1.05*x; return d+n*.12
    a=scatter(brow,520); strands(*a,bdir,lambda p:.12+0*p[:,0],.007,lambda p,n:grey(p,n,.15,(.07,.045,.03)),lift=.15)
H=dict(p=np.concatenate(hairs['p']),n=np.concatenate(hairs['n']),w=np.concatenate(hairs['w']),c=np.concatenate(hairs['c']),i=np.concatenate(hairs['i']).ravel()); H['n']/=np.linalg.norm(H['n'],axis=1,keepdims=True); H['uv']=np.zeros((len(H['p']),2)); parts['hair']=H
# --- baret: kafa elipsoidinden
hp_=P['p'][P['p'][:,1]>ey[1]+.45]; mn,mx=hp_.min(0),hp_.max(0); c0=np.array([0,ey[1]+.52,(mn[2]+mx[2])/2]); rad=np.array([(mx[0]-mn[0])/2+.17,mx[1]-c0[1]+.24,(mx[2]-mn[2])/2+.17]); print('helmet',c0,rad)
nu,nv=72,26; hv=[];hi=[];huv=[];hc=[]
prof=[]
for j in range(nv+1):
    th=j/nv*np.pi/2; prof.append((np.cos(th)**.86,np.sin(th)**.94))
rows=[(1.0,-.13),(1.0,-.06)]+[(r,y) for r,y in prof]
def rowpt(a,r,y,brim=0):
    x,z=np.sin(a),np.cos(a); p=np.array([x*r*rad[0],y*rad[1],z*r*rad[2]])
    ridge=np.exp(-(x*r/.13)**2)+.55*np.exp(-((abs(x*r)-.40)/.075)**2)
    if y>0: p*=1+.045*ridge*min(1,y*3)*(1 if r>.02 else 1)
    p+=np.array([x,0,z])*brim; return p+c0
for r,y in rows:
    for u in range(nu+1): hv.append(rowpt(u/nu*2*np.pi,r,y)); huv.append([u/nu*4,y*2])
nr=len(rows)
for j in range(nr-1):
    for u in range(nu):
        a=j*(nu+1)+u;b=a+nu+1; hi+=[a,a+1,b,a+1,b+1,b]
# siperlik: önde uzun kenar
st0=len(hv); rings=[(1.0,-.06,0),(1.0,-.085,1),(1.0,-.14,1.03),(1.0,-.13,.0)]
for r,y,k in rings:
    for u in range(nu+1):
        a=u/nu*2*np.pi; f=.10+.42*max(0,np.cos(a))**2.2; p=rowpt(a,r,y,f*k); p[1]-=.10*k*max(0,np.cos(a))**2; hv.append(p);huv.append([u/nu*4,k])
for j in range(3):
    for u in range(nu):
        a=st0+j*(nu+1)+u;b=a+nu+1; hi+=[a,b,a+1,a+1,b,b+1]
hv=np.array(hv);hi=np.array(hi); hn=norms(hv,hi.reshape(-1,3)); hn[:,:]=hn
# dikişte normalleri birleştir
hb_=np.zeros((len(hv),len(names)));hb_[:,names.index('mixamorig:Head')]=1
parts['helmet']=dict(p=hv,n=hn,uv=np.array(huv),w=hb_,i=hi)
meta=dict(bones=bones,parts={},eye=ey.tolist(),helmet=[c0.tolist(),rad.tolist()],mouth=mth.tolist(),ankle=float(ank))
buf=b''
def put(a):
    global buf
    a=np.ascontiguousarray(a);o=len(buf);buf+=a.tobytes();buf+=b'\0'*(-len(buf)%4);return [o,a.size]
for k,p in parts.items():
    w=p['w'];ix=np.argsort(-w,1)[:,:4];ww=np.take_along_axis(w,ix,1);ww/=np.maximum(ww.sum(1,keepdims=True),1e-6);wi=np.round(ww*255).astype(int);wi[:,0]+=255-wi.sum(1)
    lo=p['p'].min(0);sc=p['p'].max(0)-lo
    d=dict(lo=lo.tolist(),sc=sc.tolist(),p=put(np.round((p['p']-lo)/sc*65535).astype('<u2')),n=put(np.round(np.clip(p['n'],-1,1)*127).astype('i1')),si=put(ix.astype('u1')),sw=put(wi.astype('u1')),i=put(p['i'].astype('<u4' if len(p['p'])>65535 else '<u2')),big=len(p['p'])>65535)
    if k!='hair': d['uv']=put(p['uv'].astype('<f4'))
    else: d['c']=put((np.clip(p['c'],0,1)**.5*255).astype('u1'))
    meta['parts'][k]=d; print(k,len(p['p']),len(p['i'])//3)
j=json.dumps(meta).encode();j+=b' '*(-len(j)%4)
open(OUT+'/hero.bin','wb').write(struct.pack('<I',len(j))+j+buf); print('bytes',len(buf))
