"""Cycles ile maden sahnesi, kapı, pres ve taş görselleri. Kullanım: python scene.py <plate|gate|press|gems> <çıktı> [ölçek] [spp]"""
import bpy, sys, math, random
import numpy as np
from mathutils import Vector, noise as mn
mode,out=sys.argv[1],sys.argv[2]; SC=float(sys.argv[3]) if len(sys.argv)>3 else 1; SPP=int(sys.argv[4]) if len(sys.argv)>4 else 96
bpy.ops.wm.read_factory_settings(use_empty=True); S=bpy.context.scene; random.seed(4)
S.render.engine='CYCLES'; S.cycles.samples=SPP; S.cycles.use_denoising=True; S.cycles.device='CPU'; S.cycles.max_bounces=8; S.render.threads_mode='AUTO'
S.view_settings.view_transform='AgX'; S.view_settings.look='AgX - Medium High Contrast'
P=lambda x,y,z:(x,-z,y)
def mat(name,build):
    m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; b=nt.nodes['Principled BSDF'] if 'Principled BSDF' in nt.nodes else [n for n in nt.nodes if n.type=='BSDF_PRINCIPLED'][0]; build(nt,b); return m
def N(nt,t,**k):
    n=nt.nodes.new(t)
    for a,v in k.items():
        if a.startswith('i_'): n.inputs[a[2:].replace('_',' ')].default_value=v
        else: setattr(n,a,v)
    return n
def tex(nt,kind,scale,detail=6,rough=.6,**k):
    g=N(nt,'ShaderNodeNewGeometry'); n=N(nt,'ShaderNodeTexNoise' if kind=='n' else 'ShaderNodeTexVoronoi'); n.inputs['Scale'].default_value=scale
    if kind=='n': n.inputs['Detail'].default_value=detail;n.inputs['Roughness'].default_value=rough
    nt.links.new(g.outputs['Position'],n.inputs['Vector']); return n.outputs['Fac' if kind=='n' else 'Distance'] if kind!='n' else (n.outputs.get('Fac') or n.outputs[0])
def ramp(nt,src,stops):
    r=N(nt,'ShaderNodeValToRGB'); e=r.color_ramp.elements
    while len(e)<len(stops): e.new(.5)
    for q,(p,c) in zip(e,stops): q.position=p;q.color=(*c,1) if not isinstance(c,(int,float)) else (c,c,c,1)
    nt.links.new(src,r.inputs[0]); return r.outputs[0]
def mix(nt,f,a,b,mode='MIX'):
    m=N(nt,'ShaderNodeMix',data_type='RGBA',blend_type=mode); 
    (nt.links.new(f,m.inputs[0]) if not isinstance(f,(int,float)) else setattr(m.inputs[0],'default_value',f))
    for s,i in((a,6),(b,7)):
        if isinstance(s,tuple): m.inputs[i].default_value=(*s,1)
        else: nt.links.new(s,m.inputs[i])
    return m.outputs[2]
def bump(nt,b,src,st,dist=.05,prev=None):
    q=N(nt,'ShaderNodeBump'); q.inputs['Strength'].default_value=st;q.inputs['Distance'].default_value=dist; nt.links.new(src,q.inputs['Height'])
    if prev: nt.links.new(prev,q.inputs['Normal'])
    nt.links.new(q.outputs[0],b.inputs['Normal']); return q.outputs[0]
def edge(nt):
    """köşe aşınması"""
    bv=N(nt,'ShaderNodeBevel',samples=6); bv.inputs['Radius'].default_value=.035; g=N(nt,'ShaderNodeNewGeometry'); d=N(nt,'ShaderNodeVectorMath',operation='DOT_PRODUCT'); nt.links.new(bv.outputs[0],d.inputs[0]);nt.links.new(g.outputs['Normal'],d.inputs[1])
    mm=N(nt,'ShaderNodeMath',operation='MULTIPLY_ADD'); nt.links.new(d.outputs['Value'],mm.inputs[0]); mm.inputs[1].default_value=-7; 
    n=tex(nt,'n',7); a=N(nt,'ShaderNodeMath',operation='MULTIPLY_ADD'); nt.links.new(n,a.inputs[0]);a.inputs[1].default_value=2.4;a.inputs[2].default_value=5.25; nt.links.new(a.outputs[0],mm.inputs[2]); mm.use_clamp=True; return mm.outputs[0]
def rock(nt,b):
    c=ramp(nt,tex(nt,'n',1.3,9,.62),[(.30,(.050,.043,.038)),(.48,(.13,.112,.095)),(.62,(.235,.198,.160)),(.78,(.36,.30,.235))])
    ore=ramp(nt,tex(nt,'n',.9,4),[(.60,0.),(.68,1.)]); c=mix(nt,ore,c,mix(nt,.6,c,(.20,.105,.052)))
    nt.links.new(c,b.inputs['Base Color']); nt.links.new(ramp(nt,tex(nt,'n',2.2,5),[(.35,.42),(.6,.88)]),b.inputs['Roughness'])
    p=bump(nt,b,tex(nt,'n',5,12,.68),.9,.10); bump(nt,b,tex(nt,'n',34,6,.7),.5,.012,p)
def steel(col,rustamt=.5,metal=.0):
    def f(nt,b):
        r=ramp(nt,tex(nt,'n',9,8,.7),[(.3,(.075,.028,.012)),(.55,(.19,.072,.026)),(.75,(.30,.135,.055))])
        n=tex(nt,'n',1.7,10,.72); rm=ramp(nt,n,[(.62-.22*rustamt,0.),(.70-.18*rustamt,1.)])
        dirt=ramp(nt,tex(nt,'n',2.6,8,.7),[(.35,.45),(.65,1.)]); base=mix(nt,1.0,(*col,),dirt,'MULTIPLY')
        c=mix(nt,rm,base,r); e=edge(nt); c=mix(nt,e,c,(.42,.40,.37)); nt.links.new(c,b.inputs['Base Color'])
        nt.links.new(ramp(nt,rm,[(0,.36),(1,.88)]),b.inputs['Roughness']); mt=N(nt,'ShaderNodeMath',operation='MAXIMUM'); nt.links.new(e,mt.inputs[0]); mt.inputs[1].default_value=metal; nt.links.new(mt.outputs[0],b.inputs['Metallic'])
        p=bump(nt,b,tex(nt,'n',28,8,.7),.22,.012); bump(nt,b,rm,.35,.012,p)
    return f
def concrete(nt,b):
    c=ramp(nt,tex(nt,'n',1.1,10,.66),[(.3,(.065,.060,.054)),(.5,(.150,.138,.124)),(.72,(.24,.222,.196))])
    w=N(nt,'ShaderNodeNewGeometry'); sx=N(nt,'ShaderNodeSeparateXYZ'); nt.links.new(w.outputs['Position'],sx.inputs[0]); 
    st=N(nt,'ShaderNodeTexNoise'); mp=N(nt,'ShaderNodeMapping'); mp.inputs['Scale'].default_value=(4,1,.35); nt.links.new(w.outputs['Position'],mp.inputs[0]); nt.links.new(mp.outputs[0],st.inputs[0]); st.inputs['Detail'].default_value=6
    leak=ramp(nt,st.outputs[0],[(.5,0.),(.66,1.)]); c=mix(nt,leak,c,mix(nt,.62,c,(.055,.038,.026)))
    nt.links.new(c,b.inputs['Base Color']); nt.links.new(ramp(nt,leak,[(0,.85),(1,.35)]),b.inputs['Roughness']); p=bump(nt,b,tex(nt,'n',6,12,.7),.45,.04); bump(nt,b,tex(nt,'n',55,4,.7),.35,.008,p)
def wood(nt,b):
    g=N(nt,'ShaderNodeTexCoord'); mp=N(nt,'ShaderNodeMapping'); mp.inputs['Scale'].default_value=(9,9,.7); nt.links.new(g.outputs['Object'],mp.inputs[0]); t=N(nt,'ShaderNodeTexNoise'); t.inputs['Detail'].default_value=9;t.inputs['Scale'].default_value=2.6; t.inputs['Distortion'].default_value=.6; nt.links.new(mp.outputs[0],t.inputs[0])
    c=ramp(nt,t.outputs[0],[(.3,(.030,.017,.009)),(.5,(.135,.075,.036)),(.7,(.27,.165,.085))]); nt.links.new(c,b.inputs['Base Color']); b.inputs['Roughness'].default_value=.78; bump(nt,b,t.outputs[0],.9,.05)
def hazard(nt,b):
    g=N(nt,'ShaderNodeNewGeometry'); sx=N(nt,'ShaderNodeSeparateXYZ'); nt.links.new(g.outputs['Position'],sx.inputs[0]); a=N(nt,'ShaderNodeMath',operation='ADD'); nt.links.new(sx.outputs[0],a.inputs[0]);nt.links.new(sx.outputs[2],a.inputs[1]); f=N(nt,'ShaderNodeMath',operation='PINGPONG'); nt.links.new(a.outputs[0],f.inputs[0]); f.inputs[1].default_value=.21
    c=ramp(nt,f.outputs[0],[(.10,(.012,.012,.013)),(.112,(.80,.40,.012))]); 
    d=ramp(nt,tex(nt,'n',3,9,.72),[(.35,.4),(.6,1.)]); c=mix(nt,1.,c,d,'MULTIPLY'); chip=ramp(nt,tex(nt,'n',8,9,.75),[(.60,0.),(.64,1.)]); c=mix(nt,chip,c,(.13,.055,.025)); e=edge(nt); c=mix(nt,e,c,(.40,.38,.35)); nt.links.new(c,b.inputs['Base Color']); b.inputs['Roughness'].default_value=.5; bump(nt,b,chip,.4,.01)
def bright(nt,b):
    b.inputs['Metallic'].default_value=1; c=ramp(nt,tex(nt,'n',4,8,.7),[(.35,(.18,.165,.15)),(.65,(.62,.60,.57))]); nt.links.new(c,b.inputs['Base Color']); nt.links.new(ramp(nt,tex(nt,'n',11,8),[(.3,.22),(.7,.5)]),b.inputs['Roughness'])
M=dict(rock=mat('rock',rock),steel=mat('steel',steel((.095,.115,.13),.55)),dark=mat('dark',steel((.034,.040,.047),.12)),rust=mat("rust",steel((.075,.058,.047),.8)),yel=mat('yel',steel((.62,.30,.02),.45)),red=mat('red',steel((.36,.035,.02),.3)),conc=mat('conc',concrete),wood=mat('wood',wood),haz=mat('haz',hazard),bright=mat('bright',bright))
def emit(name,c,s):
    def f(nt,b): b.inputs['Emission Color'].default_value=(*c,1); b.inputs['Emission Strength'].default_value=s; b.inputs['Base Color'].default_value=(0,0,0,1)
    return mat(name,f)
def link(o,m,smooth=False):
    o.data.materials.clear(); o.data.materials.append(M[m] if isinstance(m,str) else m)
    if smooth: 
        for p in o.data.polygons: p.use_smooth=True
    return o
def box(x,y,z,w,h,d,m,bev=.02,rz=0):
    bpy.ops.mesh.primitive_cube_add(size=1,location=P(x,y,z)); o=bpy.context.object; o.scale=(w,d,h); bpy.ops.object.transform_apply(location=False,rotation=False); o.rotation_euler=(0,-rz,0)
    if bev: b=o.modifiers.new('b','BEVEL'); b.width=min(bev,min(w,h,d)*.45); b.segments=3; 
    return link(o,m,True) if bev else link(o,m)
def cyl(p,q,r,m,seg=24):
    a,b=Vector(P(*p)),Vector(P(*q)); bpy.ops.mesh.primitive_cylinder_add(radius=r,depth=(b-a).length,location=(a+b)/2,vertices=seg); o=bpy.context.object; o.rotation_mode='QUATERNION'; o.rotation_quaternion=(b-a).to_track_quat('Z','Y'); bv=o.modifiers.new('b','BEVEL');bv.width=r*.15;bv.segments=2; bv.limit_method='ANGLE'; link(o,m); bpy.ops.object.shade_auto_smooth(angle=.7); return o
def bolt(x,y,z,r=.045,m='steel'):
    cyl((x,y,z-.02),(x,y,z+r*.8),r,m,6); 
def ibeamh(x0,x1,y,z,h,m='steel',d=.32):
    box((x0+x1)/2,y+h/2-.03,z,x1-x0,.06,d,m,.012);box((x0+x1)/2,y-h/2+.03,z,x1-x0,.06,d,m,.012);box((x0+x1)/2,y,z,x1-x0,h-.1,.07,m,.01)
def ibeamv(x,y0,y1,z,w,m='steel',d=.34):
    for s in(-1,1): box(x+s*(w/2-.03),(y0+y1)/2,z,.06,y1-y0,d,m,.012)
    box(x,(y0+y1)/2,z,w-.1,y1-y0,.07,m,.01)
def rockwall(x0,x1,y0,y1,z,amp,res=.045,seed=0,hole=None):
    nx,ny=int((x1-x0)/res),int((y1-y0)/res); vs=[];
    for j in range(ny+1):
        for i in range(nx+1):
            x=x0+(x1-x0)*i/nx;y=y0+(y1-y0)*j/ny; p=Vector((x*.75+seed,y*.75,seed*1.7))
            d=mn.voronoi(p*1.5+Vector((mn.noise(p*2)*.35,mn.noise(p*2+Vector((5,5,5)))*.35,0)))[0]; c=min(1,(d[1]-d[0])*2.2)
            h=mn.fractal(p,1.,2.,6)*.45+c*.42+mn.noise(p*5)*.10+mn.noise(p*13)*.045
            zz=z+h*amp
            if hole: zz+=hole(x,y)
            vs.append(P(x,y,zz))
    f=[(j*(nx+1)+i,j*(nx+1)+i+1,(j+1)*(nx+1)+i+1,(j+1)*(nx+1)+i) for j in range(ny) for i in range(nx)]
    me=bpy.data.meshes.new('r');me.from_pydata(vs,[],f);o=bpy.data.objects.new('r',me);S.collection.objects.link(o);return link(o,'rock',True)
def boulder(x,y,z,r,seed):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=5,radius=1,location=P(x,y,z)); o=bpy.context.object; sd=Vector((seed*3.1,seed*1.7,seed)); pl=[(Vector((random.gauss(0,1),random.gauss(0,1),random.gauss(0,1))).normalized(),random.uniform(.66,.9)) for _ in range(9)]
    for v in o.data.vertices:
        n=v.co.normalized(); k=1.
        for a,d in pl:
            q=n.dot(a)
            if q>0: k=min(k,d/q)
        v.co=n*r*(k+mn.fractal(n*1.6+sd,1,2,5)*.10)
    o.rotation_euler=(random.random()*6,random.random()*6,0); return link(o,'rock',True)
def area(p,t,size,e,c):
    l=bpy.data.lights.new('a','AREA'); l.energy=e;l.color=c;l.size=size; o=bpy.data.objects.new('a',l); o.location=P(*p); o.rotation_euler=(Vector(P(*t))-Vector(P(*p))).to_track_quat('-Z','Y').to_euler(); S.collection.objects.link(o); return o
def point(p,e,c,r=.1):
    l=bpy.data.lights.new('p','POINT'); l.energy=e;l.color=c;l.shadow_soft_size=r;o=bpy.data.objects.new('p',l);o.location=P(*p);S.collection.objects.link(o)
def world(c,s):
    w=bpy.data.worlds.new('w');S.world=w;w.use_nodes=True;b=[n for n in w.node_tree.nodes if n.type=='BACKGROUND'][0];b.inputs[0].default_value=(*c,1);b.inputs[1].default_value=s
def cam(ortho=None,loc=(0,0,26.265),shift=None):
    c=bpy.data.cameras.new('c');o=bpy.data.objects.new('c',c);o.location=P(*loc);o.rotation_euler=(math.pi/2,0,0);S.collection.objects.link(o);S.camera=o;c.clip_end=200
    if ortho: c.type='ORTHO';c.ortho_scale=ortho
    return c
def shoot(w,h,alpha):
    S.render.resolution_x=int(w*SC);S.render.resolution_y=int(h*SC);S.render.film_transparent=alpha;S.render.image_settings.file_format='PNG';S.render.image_settings.color_mode='RGBA' if alpha else 'RGB';S.render.filepath=out;bpy.ops.render.render(write_still=True)
def lampfix(x,y,z):
    box(x,y+.10,z,1.15,.09,.30,'dark',.03); cyl((x-.5,y,z+.02),(x+.5,y,z+.02),.055,emit('tube',(1,.80,.52),26))
    for i in range(6): 
        a=x-.5+i*.2; bpy.ops.mesh.primitive_torus_add(major_radius=.105,minor_radius=.011,location=P(a,y,z+.02),rotation=(0,math.pi/2,0)); link(bpy.context.object,'steel',True)
    for s in(-1,1): box(x+s*.54,y+.02,z,.07,.2,.26,'steel',.02)
if mode=='plate':
    world((.55,.62,.72),.10)
    c=cam(); c.sensor_fit='VERTICAL'; c.angle=2*math.atan(8/26.265)
    # kaya kütlesi; oyuk ve şaft için derinlik
    def hole(x,y):
        d=0
        if 1.5<y<5.45: d=-1.6
        if y<=1.5 and abs(x)<3.35: d=-1.4
        return d
    rockwall(-4.6,4.6,5.35,8.9,-.75,1.0,.032,1); rockwall(-4.6,4.6,-9,-5.4,-1.7,1.0,.04,7)
    for s in(-1,1): rockwall(min(s*3.2,s*4.6),max(s*3.2,s*4.6),-9,2,-.55,.9,.032,3+s)
    # sol oda
    box(-2.4,3.4,-1.75,3.4,4.3,.2,'conc',0); box(-2.4,1.42,-.55,2.85,.16,2.3,'conc',.02)
    for i in range(4): box(-3.62+i*.86,3.4,-1.62,.10,4.2,.12,'rust',.012)
    for y in(2.55,4.2): box(-2.4,y,-1.58,3.2,.07,.06,'rust',.01)
    # hasır çelik
    for i in range(16): cyl((-3.7+i*.18,1.5,-1.63),(-3.7+i*.18,5.4,-1.63),.011,'rust',6)
    for i in range(22): cyl((-3.8,1.6+i*.18,-1.62),(-1,1.6+i*.18,-1.62),.011,'rust',6)
    box(-2.36,1.57,.10,2.76,.185,.98,'steel',.02); box(-2.36,1.57,.60,2.76,.17,.05,'haz',.012)
    for i in range(6): bolt(-3.4+i*.44,1.57,.63,.028)
    # kablo ve boru
    cyl((-3.9,4.95,-1.45),(-1.2,4.95,-1.45),.075,'red'); cyl((-3.9,4.72,-1.45),(-1.2,4.72,-1.45),.045,'steel')
    for x in(-3.2,-1.7): box(x,4.85,-1.45,.09,.5,.2,'dark',.02)
    # sağ hazne
    box(1.35,3.4,-1.3,4.9,4.3,.12,'rust',0)
    for i in range(5):
        x=-.55+i*1.0; box(x,3.4,-1.18,.13,4.2,.14,'steel',.02)
        for j in range(9): bolt(x,1.75+j*.44,-1.1,.034)
    ibeamv(3.62,1.3,5.6,-.1,.34,'steel',.5)
    # tavan kirişi
    ibeamh(-4,4,5.62,-.05,.42,'steel',.62)
    for i in range(12): 
        for s in(-.1,.1): bolt(-3.7+i*.67,5.62+s,.0,.026)
    box(0,5.40,-.6,8,.05,1.6,'dark',.01)
    lampfix(-2.45,5.22,.05); lampfix(1.75,5.22,.05)
    for x in(-2.45,1.75): area((x,5.12,.12),(x*.95,2,.0),1.0,95,(1,.76,.48))
    # üst kaya: boru hattı, ahşap takoz
    cyl((-4,6.62,.25),(4,6.62,.25),.15,'rust'); cyl((-4,6.98,.15),(4,6.98,.15),.09,'yel')
    for x in(-2.6,0,2.6): 
        box(x,6.78,.28,.12,.78,.40,'dark',.02); cyl((x-.22,6.62,.25),(x-.13,6.62,.25),.2,'steel')
    for x in(-3.1,3.1): ibeamv(x,5.8,9,-.05,.34,'steel',.4)
    # tahta kuyusu
    box(0,-2.05,-.62,6.3,7.2,.2,'dark',0)
    for i in range(7): box(i-3,-2.05,-.46,.05,7.05,.12,'steel',.012)
    for j in range(8): box(0,j-5.55,-.46,6.05,.05,.12,'steel',.012)
    for i in range(6):
        for j in range(7): box(i-2.5,j-5.05,-.50,.80,.80,.06,'dark',.05)
    for s in(-1,1):
        ibeamv(s*3.27,-6.0,1.5 if s<0 else 1.35,-.02,.36,'steel',.52)
        for j in range(12): bolt(s*3.27,-5.75+j*.62,.05,.036)
    box(0,-5.72,-.30,6.2,.14,.55,'haz',.02)
    # alt kuyu
    box(0,-6.0,-1.0,6.4,.1,1.2,'dark',.01); ibeamh(-3.4,3.4,-7.45,-.6,.4,'rust',.4)
    for i in range(16): boulder(random.uniform(-3.4,3.4),-8.0+random.uniform(-.2,.35),random.uniform(-1.1,.1),random.uniform(.25,.5),i+30)
    for i,(x,y,r) in enumerate([(-3.75,-5.9,.4),(3.75,-6.1,.45),(-3.7,-7.0,.35)]): boulder(x,y,-.1,r,i+3)
    # ışık
    area((-7,12,15),(0,0,0),6,5200,(1,.90,.78)); area((9,2,14),(1,0,0),7,1500,(.62,.78,1))
    area((0,-10.5,3),(0,-6,-1),3,190,(1,.52,.22)); point((-1.3,4.6,-1.0),16,(1,.75,.5)); point((0,-6.7,-.4),30,(1,.5,.2),.4)
    shoot(1080,2400,False)
elif mode=='gate':
    world((.6,.66,.75),.55); cam(3.9,(0,0,20)); area((-6,8,14),(0,0,0),5,1500,(1,.88,.74)); area((6,0,10),(0,0,0),5,350,(.65,.8,1))
    box(0,0,0,.40,3.72,.4,'steel',.03); box(0,0,.2,.24,3.4,.10,'haz',.02)
    for s in(-1,1):
        for j in range(12): bolt(s*.155,-1.7+j*.309,.2,.026)
    for y in(-1.2,0,1.2): box(0,y,.24,.42,.16,.12,'dark',.025); bolt(-.12,y,.30,.03);bolt(.12,y,.30,.03)
    shoot(140,1000,True)
elif mode=='press':
    world((.6,.66,.75),.55); c=cam(3.7,(0,0,20)); area((-5,8,13),(0,0,0),5,1500,(1,.86,.7)); area((6,-2,10),(0,0,0),5,400,(.65,.8,1))
    box(-.36,0,0,.34,3.5,.5,'dark',.04); box(-.40,0,.26,.18,3.3,.08,'haz',.02)
    for j in range(9): bolt(-.27,-1.6+j*.4,.25,.03)
    for i in range(5):
        y=-1.36+i*.68; cyl((-.2,y,.05),(-.08,y,.05),.19,'yel'); 
        # burgulu matkap ucu
        nt_,nr=90,28; vs=[];fs=[]
        for a in range(nt_+1):
            t=a/nt_; r0=.165*(1-t)**.85+.004
            for b in range(nr):
                th=b/nr*2*math.pi; g=.5+.5*math.cos(2*th-t*21); r=r0*(.66+.40*g**.7); vs.append(P(-.08+t*.62,y+r*math.sin(th),.05+r*math.cos(th)))
        for a in range(nt_):
            for b in range(nr): fs.append((a*nr+b,a*nr+(b+1)%nr,(a+1)*nr+(b+1)%nr,(a+1)*nr+b))
        me=bpy.data.meshes.new('d');me.from_pydata(vs,[],fs);o=bpy.data.objects.new('d',me);S.collection.objects.link(o);link(o,'bright',True); 
    shoot(330,1000,True)
elif mode=='gems':
    which=int(sys.argv[5])
    world((.62,.72,.9),.30); cam(1.0,(0,0,12)); S.view_settings.view_transform='Standard'; S.view_settings.look='None'
    nt=S.world.node_tree; bg=[n for n in nt.nodes if n.type=='BACKGROUND'][0]; tc=N(nt,'ShaderNodeTexCoord'); vn=N(nt,'ShaderNodeTexVoronoi'); vn.inputs['Scale'].default_value=2.3; nt.links.new(tc.outputs['Generated'],vn.inputs['Vector']); nt.links.new(ramp(nt,vn.outputs['Distance'],[(.16,(1,1,1)),(.30,(.30,.33,.38)),(.55,(.012,.014,.018))]),bg.inputs[0]); bg.inputs[1].default_value=1.5 if which!=2 else .8
    for k in range(9):
        a=k*2.4; q=1.2+.33*k; area((q*math.cos(a),q*math.sin(a),4.3),(0,0,.3),.22+.05*(k%3),16+6*(k%4),[(1,.95,.86),(.8,.9,1),(1,1,1)][k%3])
    S.cycles.max_bounces=14; S.cycles.transmission_bounces=14; S.cycles.caustics_refractive=True
    area((-3.2,4.4,5.5),(0,0,0),1.6,330,(1,.95,.88)); area((3.5,-1.5,4),(0,0,0),1.2,70,(.75,.86,1)); area((-.6,1.2,4.2),(0,0,.2),.35,26,(1,1,1)); area((2.4,3.6,3),(0,0,.2),.5,60,(1,1,1))
    def setm(c1,c2):
        def f(nt,b):
            c=ramp(nt,tex(nt,'n',5,9,.7),[(.32,c1),(.68,c2)]); e=edge(nt); c=mix(nt,e,c,tuple(min(1,v*2.1+.05) for v in c2)); nt.links.new(c,b.inputs['Base Color']); b.inputs['Roughness'].default_value=.55; p=bump(nt,b,tex(nt,'n',10,10,.7),.5,.03); bump(nt,b,tex(nt,'n',60,4),.25,.006,p)
        return mat('plate',f)
    pc=[((.07,.012,.012),(.17,.03,.028)),((.010,.026,.075),(.026,.065,.17)),((.10,.050,.008),(.23,.12,.02)),((.008,.048,.022),(.022,.12,.055)),((.036,.012,.075),(.09,.034,.17))][which] if which<5 else None
    if which<5:
        pm=setm(*pc)
        # oyuk taş yuva
        o=box(0,0,0,.915,.915,.30,pm,.07)
        rim=mat('rim',lambda nt,b:(nt.links.new(ramp(nt,tex(nt,'n',6,8),[(.3,tuple(v*1.3 for v in pc[1])),(.7,tuple(min(1,v*2.3) for v in pc[1]))]),b.inputs['Base Color']),setattr(b.inputs['Metallic'],'default_value',.75),setattr(b.inputs['Roughness'],'default_value',.38),bump(nt,b,tex(nt,'n',22,8),.25,.01)))
        for s in(-1,1): box(s*.395,0,.13,.07,.86,.10,rim,.03); box(0,s*.395,.13,.86,.07,.10,rim,.03)
        for a in(-1,1):
            for d in(-1,1): bolt(a*.395,d*.395,.17,.026,'bright')
    def glass(c,rough=.0,ior=1.75,dens=2.2,em=.0):
        def f(nt,b):
            b.inputs['Base Color'].default_value=(*c,1); b.inputs['Transmission Weight'].default_value=.94; b.inputs['Roughness'].default_value=rough; b.inputs['IOR'].default_value=ior; b.inputs['Coat Weight'].default_value=.3; b.inputs['Emission Color'].default_value=(*c,1); b.inputs['Emission Strength'].default_value=em
        return mat('g',f)
    def facet(rings,n,m,phase=0,sx=1,sy=1,rot=0,sq=False):
        """halkalardan kesme taş: (yarıçap,z,faz)"""
        vs=[];fs=[]
        for r,z,ph in rings:
            for i in range(n):
                a=(i+ph)/n*2*math.pi+rot; q=1. if not sq else 1/max(abs(math.cos(a)),abs(math.sin(a)))**.8*.97; vs.append(P(r*q*math.cos(a)*sx,r*q*math.sin(a)*sy,z))
        for k in range(len(rings)-1):
            d=rings[k+1][2]-rings[k][2]
            for i in range(n):
                a=k*n+i;b_=k*n+(i+1)%n;c=(k+1)*n+i;e=(k+1)*n+(i+1)%n
                if d>=0: fs+= [(a,b_,c),(b_,e,c)]
                else: fs+=[(a,b_,e),(a,e,c)]
        fs.append(tuple(range((len(rings)-1)*n,len(rings)*n))); fs.append(tuple(reversed(range(n))))
        me=bpy.data.meshes.new('gem');me.from_pydata(vs,[],fs);me.validate();o=bpy.data.objects.new('gem',me);S.collection.objects.link(o);bpy.context.view_layer.objects.active=o;o.select_set(True);bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.mesh.normals_make_consistent(inside=False);bpy.ops.object.mode_set(mode='OBJECT');o.select_set(False)
        bv=o.modifiers.new('b','BEVEL');bv.width=.004;bv.segments=2;bv.limit_method='ANGLE';bv.angle_limit=.1; return link(o,m)
    if which==0: # yakut: yuvarlak pırlanta kesim
        facet([(.012,.17,0),(.20,.30,.5),(.335,.41,0),(.342,.435,.0),(.272,.505,.5),(.19,.54,1)],11,glass((1,.05,.075),em=.0))
    if which==1: # safir: yastık kesim
        facet([(.02,.17,0),(.24,.29,0),(.345,.41,0),(.352,.44,0),(.292,.50,.5),(.215,.54,1)],8,glass((.04,.20,1),em=.0),rot=math.pi/8,sq=True)
    if which==2: # altın külçe: doğal topak
        gold=mat('gold',lambda nt,b:(setattr(b.inputs['Metallic'],'default_value',1),nt.links.new(ramp(nt,tex(nt,'n',9,6),[(.3,(.95,.48,.05)),(.7,(1,.72,.20))]),b.inputs['Base Color']),nt.links.new(ramp(nt,tex(nt,'n',16,6),[(.35,.14),(.7,.34)]),b.inputs['Roughness']),bump(nt,b,tex(nt,'n',13,5,.6),.45,.035)))
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=6,radius=1); o=bpy.context.object
        for v in o.data.vertices:
            n=v.co.normalized(); d=mn.voronoi(n*1.75+Vector((3.3,1.2,8.1)))[0]; k=.80+.36*(1-min(1,d[0]*1.25))+mn.fractal(n*2.4,1,2,4)*.10; v.co=Vector((n.x*.345*k,n.y*.2*k,n.z*.325*k))
        o.location=P(0,0,.24); link(o,gold,True)
    if which==3: # zümrüt: basamak kesim
        def oct_(w,h,c,z): return [(x,y,z) for x,y in[(w-c,h),(w,h-c),(w,-h+c),(w-c,-h),(-w+c,-h),(-w,-h+c),(-w,h-c),(-w+c,h)]]
        R=[oct_(.01,.10,.004,.17),oct_(.11,.19,.04,.25),oct_(.20,.28,.07,.33),oct_(.265,.345,.09,.41),oct_(.272,.352,.092,.44),oct_(.232,.312,.078,.485),oct_(.192,.272,.064,.515),oct_(.155,.235,.05,.535)]
        vs=[P(*p) for r in R for p in r];fs=[(k*8+i,k*8+(i+1)%8,(k+1)*8+(i+1)%8,(k+1)*8+i) for k in range(7) for i in range(8)]+[tuple(range(56,64)),tuple(range(8))]
        me=bpy.data.meshes.new('e');me.from_pydata(vs,[],fs);o=bpy.data.objects.new('e',me);S.collection.objects.link(o);bpy.context.view_layer.objects.active=o;o.select_set(True);bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.mesh.normals_make_consistent(inside=False);bpy.ops.object.mode_set(mode='OBJECT');bv=o.modifiers.new('b','BEVEL');bv.width=.005;bv.segments=2;link(o,glass((.06,.95,.34),ior=1.6,em=.0))
    if which==4: # ametist: kristal öbeği
        g=glass((.62,.16,1),ior=1.55,em=.0)
        for a,l,r,x,y in[(.05,.62,.105,.0,-.02),(.62,.46,.085,-.09,-.06),(-.60,.48,.088,.09,-.06),(1.15,.32,.07,-.10,-.12),(-1.15,.33,.07,.11,-.12),(.32,.40,.07,-.04,-.10),(-.28,.38,.07,.06,-.12)]:
            vs=[];nn=6
            for rr,t in((r*.8,0),(r,.72),(.006,1)):
                for i in range(nn): 
                    q=i/nn*2*math.pi; vs.append((rr*math.cos(q),rr*math.sin(q),t*l))
            fs=[(k*nn+i,k*nn+(i+1)%nn,(k+1)*nn+(i+1)%nn,(k+1)*nn+i) for k in range(2) for i in range(nn)]+[tuple(reversed(range(nn))),tuple(range(12,18))]
            me=bpy.data.meshes.new('k');me.from_pydata(vs,[],fs);o=bpy.data.objects.new('k',me);S.collection.objects.link(o);o.location=P(x,y-.17,.26+random.uniform(-.02,.07));o.rotation_euler=(random.uniform(-.25,-.05),-a,0);bv=o.modifiers.new('b','BEVEL');bv.width=.004;bv.segments=2;link(o,g)
    if which==5: # çelik kelepçe
        for s in(-1,1):
            box(0,s*.27,.30,.96,.15,.07,'steel',.02)
            for x in(-.38,0,.38): bolt(x,s*.27,.34,.036,'bright')
        for s in(-1,1): box(s*.455,0,.2,.06,.74,.26,'steel',.02)
    shoot(320,320,True)
