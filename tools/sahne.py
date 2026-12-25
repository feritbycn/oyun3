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
elif mode in('gem2','beast','spider'):
    which=int(sys.argv[5]); S.view_settings.view_transform='Standard' if mode=='gem2' else 'AgX'
    if mode=='gem2': S.view_settings.look='None'
    world((.6,.7,.9),.3); cam(1.0,(0,0,12))
    nt=S.world.node_tree; bg=[n for n in nt.nodes if n.type=='BACKGROUND'][0]
    if mode=='gem2':
        tc=N(nt,'ShaderNodeTexCoord'); vn=N(nt,'ShaderNodeTexVoronoi'); vn.inputs['Scale'].default_value=2.0; nt.links.new(tc.outputs['Generated'],vn.inputs['Vector']); nt.links.new(ramp(nt,vn.outputs['Distance'],[(.18,(1,1,1)),(.36,(.42,.45,.5)),(.62,(.05,.055,.065))]),bg.inputs[0]); bg.inputs[1].default_value=1.7
    S.cycles.max_bounces=14; S.cycles.transmission_bounces=14
    area((-3,4.4,5.5),(0,0,0),1.7,300,(1,.96,.9)); area((3.5,-1.5,4),(0,0,0),1.2,90,(.7,.84,1)); area((2.4,3.6,3),(0,0,.2),.5,60,(1,1,1)); area((0,-4,3),(0,0,0),2,70,(1,.75,.6))
    def glass(c,ior=1.7):
        def f(nt,b):
            b.inputs['Base Color'].default_value=(*c,1); b.inputs['Transmission Weight'].default_value=.80; b.inputs['Roughness'].default_value=.0; b.inputs['IOR'].default_value=ior; b.inputs['Coat Weight'].default_value=.6
        return mat('g',f)
    def simple(c,r=.4,m=0,coat=0,em=0,sss=0):
        def f(nt,b):
            b.inputs['Base Color'].default_value=(*c,1); b.inputs['Roughness'].default_value=r; b.inputs['Metallic'].default_value=m; b.inputs['Coat Weight'].default_value=coat
            b.inputs['Emission Color'].default_value=(*c,1); b.inputs['Emission Strength'].default_value=em; b.inputs['Subsurface Weight'].default_value=sss; b.inputs['Subsurface Radius'].default_value=(.08,.03,.02)
        return mat('s',f)
    def mesh(vs,fs,m,smooth=False,bev=0):
        me=bpy.data.meshes.new('m');me.from_pydata(vs,[],fs);o=bpy.data.objects.new('m',me);S.collection.objects.link(o);bpy.context.view_layer.objects.active=o;o.select_set(True);bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.mesh.normals_make_consistent(inside=False);bpy.ops.object.mode_set(mode='OBJECT');o.select_set(False)
        if bev: bv=o.modifiers.new('b','BEVEL');bv.width=bev;bv.segments=3;bv.limit_method='ANGLE';bv.angle_limit=.1
        return link(o,m,smooth)
    def gem(outline,m,crown=(1,.985,.80,.60),zc=(.30,.36,.455,.50),pav=((.55,.16),(.03,.02)),bev=.007):
        """dış çizgiden kesme taş: kuşak, taç, tabla; altta pavyon"""
        n=len(outline); rings=[(.03,.0),(.55,.14)]+list(zip(crown,zc)); vs=[P(x*r,y*r,z) for r,z in rings for x,y in outline]; fs=[]
        for k in range(len(rings)-1):
            for i in range(n): fs.append((k*n+i,k*n+(i+1)%n,(k+1)*n+(i+1)%n,(k+1)*n+i))
        fs+= [tuple(range((len(rings)-1)*n,len(rings)*n)),tuple(range(n))]; return mesh(vs,fs,m,bev=bev)
    def poly(n,r,rot=0,sx=1,sy=1): return [(r*math.cos(i/n*2*math.pi+rot)*sx,r*math.sin(i/n*2*math.pi+rot)*sy) for i in range(n)]
    def ball(c,r,m,sub=5):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=sub,radius=1,location=P(*c)); o=bpy.context.object; o.scale=(r[0],r[2],r[1]) if isinstance(r,tuple) else (r,r,r); return link(o,m,True)
    def cone(p,q,r,m,r2=.002,seg=16):
        a,b=Vector(P(*p)),Vector(P(*q)); bpy.ops.mesh.primitive_cone_add(radius1=r,radius2=r2,depth=(b-a).length,location=(a+b)/2,vertices=seg); o=bpy.context.object; o.rotation_mode='QUATERNION'; o.rotation_quaternion=(b-a).to_track_quat('Z','Y'); return link(o,m,True)
if mode=='gem2':
    if which==0: gem(poly(8,.452,math.pi/8),glass((1,.03,.06)))                       # yakut: sekizgen
    if which==1:                                                                       # safir: damla
        o=[(0,.46)]+[(.36*math.cos(a),-.09+.36*math.sin(a)) for a in np.linspace(math.radians(28),math.radians(-208),11)]; gem([(x,y) for x,y in o],glass((.015,.22,1)))
    if which==2: gem([(0,.46),(.25,.23),(.44,0),(.25,-.23),(0,-.46),(-.25,-.23),(-.44,0),(-.25,.23)],glass((1,.47,.0)))   # topaz: baklava
    if which==3: gem([(.27,.45),(.38,.34),(.38,-.34),(.27,-.45),(-.27,-.45),(-.38,-.34),(-.38,.34),(-.27,.45)],glass((.01,.92,.22),1.6)) # zümrüt: basamak
    if which==4: gem([(-.40,.33),(-.31,.42),(.31,.42),(.40,.33),(.07,-.43),(-.07,-.43)],glass((.58,.04,1)))                # ametist: üçgen
    if which==5: # roket
        red=simple((.75,.03,.025),.25,.1,1); wh=simple((.85,.86,.88),.3,.2,1); dk=simple((.05,.055,.065),.3,.9); gd=simple((1,.62,.12),.22,1)
        prof=[(-.40,.10),(-.36,.135),(-.2,.165),(0,.175),(.16,.165),(.28,.125),(.37,.065),(.42,.01)]; 
        vs=[];nr=40
        for x,r in prof:
            for i in range(nr): a=i/nr*2*math.pi; vs.append(P(x,r*math.sin(a),.2+r*math.cos(a)))
        for lo,hi,m in((0,4,wh),(4,7,red)):
            mesh(vs[lo*nr:(hi+1)*nr],[(k*nr+i,k*nr+(i+1)%nr,(k+1)*nr+(i+1)%nr,(k+1)*nr+i) for k in range(hi-lo) for i in range(nr)],m,True)
        for x in(-.27,.155): bpy.ops.mesh.primitive_torus_add(major_radius=.168 if x>0 else .154,minor_radius=.013,major_segments=60,location=P(x,0,.2),rotation=(0,math.pi/2,0)); link(bpy.context.object,gd,True)
        for a in(0,2.1,4.2):
            c,s_=math.cos(a),math.sin(a); th=.014
            q=[(-.18,.15),(-.46,.33),(-.47,.22),(-.36,.12)]; v=[P(x,r*c-e*s_,.2+r*s_+e*c) for e in(-th,th) for x,r in q]; mesh(v,[(0,1,2,3),(4,5,6,7)]+[(i,(i+1)%4,4+(i+1)%4,4+i) for i in range(4)],red,bev=.006)
        ball((.03,.0,.365),(.06,.06,.025),simple((.1,.55,1),.05,.2,1,.6)); cone((-.40,0,.2),(-.48,0,.2),.075,dk,.1)
    if which==6: # bomba
        ball((0,-.05,.2),.355,mat('iron',lambda nt,b:(setattr(b.inputs['Metallic'],'default_value',.75),nt.links.new(ramp(nt,tex(nt,'n',5,8,.7),[(.35,(.018,.02,.026)),(.7,(.07,.075,.09))]),b.inputs['Base Color']),setattr(b.inputs['Roughness'],'default_value',.23),setattr(b.inputs['Coat Weight'],'default_value',.8),bump(nt,b,tex(nt,'n',26,5),.12,.01))))
        hot=simple((1,.16,.01),.4,0,0,7)
        for rot in((math.pi/2,0,0),(math.pi/2,0,math.pi/2.0)): 
            bpy.ops.mesh.primitive_torus_add(major_radius=.352,minor_radius=.013,major_segments=90,location=P(0,-.05,.2),rotation=(rot[0]+.5,rot[2]*.8,0)); link(bpy.context.object,hot,True)
        cyl((.13,.24,.33),(.19,.335,.35),.085,simple((.55,.56,.6),.25,1))
        pr=None
        for i in range(9):
            t=i/8; q=(.19+.17*t,.335+.10*math.sin(t*2.6),.35+.05*t)
            if pr: cyl(pr,q,.018,simple((.62,.45,.26),.9),10)
            pr=q
        ball(pr,.045,simple((1,.75,.2),.5,0,0,16)); ball(pr,.022,simple((1,1,.9),.5,0,0,40))
    if which==7: # renk küresi
        def ir(nt,b):
            g=N(nt,'ShaderNodeNewGeometry'); sx=N(nt,'ShaderNodeSeparateXYZ'); nt.links.new(g.outputs['Position'],sx.inputs[0]); at=N(nt,'ShaderNodeMath',operation='ARCTAN2'); nt.links.new(sx.outputs[2],at.inputs[0]);nt.links.new(sx.outputs[0],at.inputs[1]); n_=N(nt,'ShaderNodeMath',operation='MULTIPLY_ADD'); nt.links.new(at.outputs[0],n_.inputs[0]);n_.inputs[1].default_value=1/(2*math.pi);n_.inputs[2].default_value=.5
            nz=N(nt,'ShaderNodeMath',operation='MULTIPLY_ADD'); nt.links.new(tex(nt,'n',4,3),nz.inputs[0]); nz.inputs[1].default_value=.35; nt.links.new(n_.outputs[0],nz.inputs[2])
            fr=N(nt,'ShaderNodeMath',operation='FRACT'); nt.links.new(nz.outputs[0],fr.inputs[0]); c=N(nt,'ShaderNodeCombineColor',mode='HSV'); nt.links.new(fr.outputs[0],c.inputs[0]); c.inputs[1].default_value=.93; c.inputs[2].default_value=1; nt.links.new(c.outputs[0],b.inputs['Base Color']); nt.links.new(c.outputs[0],b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value=.22; b.inputs['Roughness'].default_value=.06; b.inputs['Metallic'].default_value=.35; b.inputs['Coat Weight'].default_value=1
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3,radius=.43,location=P(0,0,.2)); link(bpy.context.object,mat('ir',ir))
    if which==8: # zincir: kilitli taş
        ch=simple((.62,.65,.70),.22,1)
        for sgn in(-1,1):
            for i in range(9):
                t=(i-4)*.118; x,y=t,sgn*t
                bpy.ops.mesh.primitive_torus_add(major_radius=.062,minor_radius=.019,major_segments=28,location=P(x,y,.62+.02*sgn),rotation=(math.pi/2,0,0)); o=bpy.context.object
                o.scale=(1.35,1,.85); o.rotation_mode='XYZ'; o.rotation_euler=(math.pi/2+(1.1 if i%2 else 0),-sgn*math.pi/4,0); link(o,ch,True)
        box(0,-.03,.74,.23,.20,.10,simple((1,.60,.10),.24,1),.03); bpy.ops.mesh.primitive_torus_add(major_radius=.075,minor_radius=.022,location=P(0,.08,.74),rotation=(math.pi/2,0,0)); link(bpy.context.object,ch,True); ball((0,-.02,.80),(.025,.025,.02),simple((.02,.02,.02),.6))
    shoot(288,288,True)
if mode=='beast':
    sp,fr=which//2,which%2; random.seed(11+sp)
    base=[((.16,.022,.016),(.42,.085,.045)),((.055,.028,.10),(.20,.09,.30)),((.035,.085,.085),(.13,.30,.27))][sp]
    def skin(nt,b):
        c=ramp(nt,tex(nt,'n',7,8,.65),[(.32,base[0]),(.68,base[1])]); v=tex(nt,'v',22); c=mix(nt,ramp(nt,v,[(.0,0.),(.5,.55)]),c,tuple(x*.35 for x in base[0])); nt.links.new(c,b.inputs['Base Color']); b.inputs['Roughness'].default_value=.42; b.inputs['Coat Weight'].default_value=.35; b.inputs['Coat Roughness'].default_value=.2; b.inputs['Subsurface Weight'].default_value=.12; b.inputs['Subsurface Radius'].default_value=(.06,.02,.01); p=bump(nt,b,v,-.7,.035) if False else bump(nt,b,v,.65,.03); bump(nt,b,tex(nt,'n',40,6),.3,.008,p)
    sk=mat('skin',skin); bone=mat('bone',lambda nt,b:(nt.links.new(ramp(nt,tex(nt,'n',9,6),[(.3,(.42,.30,.16)),(.7,(.86,.76,.55))]),b.inputs['Base Color']),setattr(b.inputs['Roughness'],'default_value',.32),setattr(b.inputs['Coat Weight'],'default_value',.4)))
    mo=.11 if fr==0 else .20; my=-.12
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=7,radius=1); o=bpy.context.object
    for v in o.data.vertices:
        n=v.co.normalized(); x,y,z=n.x,n.z,-n.y; k=.38*(1+mn.fractal(n*2.2+Vector((sp*7,0,0)),1,2,4)*.07)
        k*=1+.10*math.exp(-((y-.42)/.16)**2)*max(0,z)     # kaş çıkıntısı
        # ağız oyuğu ve dudak
        mx=x*.38;yy=y*.38-my+.18*mx*mx*2; e=math.hypot(mx/.255,yy/mo)
        if z>0: k*=1-.34*max(0,1-e**4 if e<1 else 0)+.075*math.exp(-((e-1.13)/.16)**2)
        v.co=n*k
    o.data.materials.append(sk); inside=simple((.10,.004,.006),.25,0,.8); o.data.materials[0]=sk; o.data.materials.append(inside)
    for p_ in o.data.polygons:
        p_.use_smooth=True; c=p_.center; mx,yy=c.x,c.z-my+.36*c.x**2
        if -c.y>0 and math.hypot(mx/.255,yy/mo)<.93: p_.material_index=1
    for i in range(9):
        t=(i-4)/4.6; x=t*.235; h=math.sqrt(max(0,1-t*t)); big=(1.35 if i in(1,7) else .8)*random.uniform(.85,1.1); z=.335-.35*x*x*2
        yb=my-.36*x*x+mo*h
        cone((x,yb+.02,z),(x*.97,yb-.085*big,z+.015),.026*(1.2 if big>1 else 1),bone)
        if i%2==0 or i in(3,5): x2=x*.92; yl=my-.36*x2*x2-mo*h; cone((x2,yl-.02,z),(x2*.97,yl+.062*big,z+.012),.022,bone)
    if fr: ball((0,my-mo*.55,.27),(.12,.05,.10),simple((.50,.05,.07),.25,0,1,0,.3))
    def eye(x,y,z,r,col):
        def f(nt,b):
            tc=N(nt,'ShaderNodeTexCoord'); m=N(nt,'ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['Object'],m.inputs[0]); l=N(nt,'ShaderNodeVectorMath',operation='LENGTH'); cb=N(nt,'ShaderNodeCombineXYZ'); nt.links.new(m.outputs[0],cb.inputs[0]);nt.links.new(m.outputs[2],cb.inputs[1]); nt.links.new(cb.outputs[0],l.inputs[0]); c=ramp(nt,l.outputs['Value'],[(.0,tuple(min(1,q*1.5+.1) for q in col)),(.45,col),(.66,tuple(q*.25 for q in col)),(.74,(.55,.46,.33))])
            sl=N(nt,'ShaderNodeVectorMath',operation='LENGTH'); c2=N(nt,'ShaderNodeCombineXYZ'); a=N(nt,'ShaderNodeMath',operation='MULTIPLY');a.inputs[1].default_value=3.6;nt.links.new(m.outputs[0],a.inputs[0]);nt.links.new(a.outputs[0],c2.inputs[0]);nt.links.new(m.outputs[2],c2.inputs[1]);nt.links.new(c2.outputs[0],sl.inputs[0]); c=mix(nt,ramp(nt,sl.outputs['Value'],[(.50,1.),(.56,0.)]),c,(.004,.003,.003)); nt.links.new(c,b.inputs['Base Color']); nt.links.new(c,b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value=.55; b.inputs['Roughness'].default_value=.04; b.inputs['Coat Weight'].default_value=1
        ball((x,y,z),r,mat('eye',f)); 
        # öfkeli göz kapağı
        bpy.ops.mesh.primitive_uv_sphere_add(segments=40,ring_count=20,radius=r*1.13,location=P(x,y,z-.004)); l=bpy.context.object
        bm=l.data; import bmesh; q=bmesh.new(); q.from_mesh(bm); s_=1 if x>0 else -1; nn=Vector((s_*-.42 if abs(x)>.02 else 0,0,1)).normalized()
        bmesh.ops.bisect_plane(q,geom=q.verts[:]+q.edges[:]+q.faces[:],plane_co=nn*r*.28,plane_no=nn,clear_inner=True); q.to_mesh(bm); link(l,sk,True); sd=l.modifiers.new('s','SOLIDIFY'); sd.thickness=.012
    cols=[(1,.42,.02),(1,.06,.03),(.75,1,.10)][sp]
    if sp==1:
        for x,y,r in((-.135,.135,.066),(.135,.135,.066),(-.045,.225,.040),(.045,.225,.040)): eye(x,y,.33,r,cols)
    else:
        for s_ in(-1,1): eye(s_*.13,.145,.315,.088,cols)
    hr=mat('horn',lambda nt,b:(nt.links.new(ramp(nt,tex(nt,'n',14,6),[(.3,(.025,.018,.014)),(.7,(.16,.11,.075))]),b.inputs['Base Color']),setattr(b.inputs['Roughness'],'default_value',.4)))
    for s_ in(-1,1):
        if sp!=1:
            pr=(s_*.21,.28,.12); d=Vector((s_*.7,.75,.05))
            for i in range(9): 
                q=tuple(pr[j]+d[j]*.028 for j in range(3)); cone(pr,q,.06*(1-i/9.3),hr,.06*(1-(i+1)/9.3)); pr=q; d=(d+Vector((-s_*.17,.05,.03))).normalized()
        for i in range(5 if sp==1 else 3):
            a=math.radians(28+i*(28 if sp==1 else 34)) if sp==1 else math.radians(-35+i*26); c,s2=math.cos(a)*s_,math.sin(a); cone((c*.33,s2*.33,.05),(c*.475,s2*.475,.02),.04,hr)
        # pençeli kollar
        x0=s_*.34; cone((x0,-.16,.15),(s_*.42,-.27,.30),.06,sk,.05); ball((s_*.42,-.28,.31),.062,sk,4)
        for j in(-1,0,1): cone((s_*.42+j*.036,-.31,.33),(s_*.42+j*.055,-.405,.36),.018,bone)
    shoot(256,256,True)
if mode=='spider':
    fr=which
    def fur(nt,b):
        c=ramp(nt,tex(nt,'n',9,8,.7),[(.3,(.012,.009,.008)),(.6,(.075,.045,.028)),(.8,(.18,.10,.055))]); nt.links.new(c,b.inputs['Base Color']); b.inputs['Roughness'].default_value=.6; b.inputs['Sheen Weight'].default_value=.5; p=bump(nt,b,tex(nt,'n',45,8,.8),.9,.02)
    fu=mat('fur',fur); mk=mat('mark',lambda nt,b:(nt.links.new(ramp(nt,tex(nt,'n',12,6),[(.35,(.35,.05,.01)),(.65,(.85,.25,.03))]),b.inputs['Base Color']),setattr(b.inputs['Roughness'],'default_value',.5)))
    ball((0,-.13,.17),(.155,.195,.14),fu); ball((0,.10,.15),(.105,.115,.085),fu)
    for i,(y,w) in enumerate([(-.03,.05),(-.11,.07),(-.19,.055),(-.255,.03)]): ball((0,y,.17+.135*math.sqrt(max(0,1-((y+.13)/.195)**2))),(w,.022,.012),mk,4)
    er=simple((1,.05,.02),.05,0,1,3)
    for x,y,r in((-.032,.19,.017),(.032,.19,.017),(-.06,.165,.012),(.06,.165,.012),(-.022,.155,.012),(.022,.155,.012)): ball((x,y,.215),r,er,3)
    for s_ in(-1,1):
        cone((s_*.03,.20,.15),(s_*.022,.275,.14),.024,simple((.05,.01,.01),.2,0,1))
        for i in range(4):
            a=math.radians([62,24,-16,-54][i]+(9 if (i+(s_>0)+fr)%2 else -9)); c,s2=math.cos(a)*s_,math.sin(a); p0=(c*.08,.09+s2*.08,.15); L=[.40,.36,.37,.43][i]; p1=(c*L*.45,.08+s2*L*.45,.36); p2=(c*L*.92,.06+s2*L*.92,.20); p3=(c*L*1.1,.05+s2*L*1.13-.015,.02)
            cone(p0,p1,.024,fu,.027); cone(p1,p2,.026,fu,.017); cone(p2,p3,.016,fu,.005); ball(p1,.028,mk,3); ball(p2,.018,fu,3)
    shoot(256,256,True)
