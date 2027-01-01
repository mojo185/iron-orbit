import numpy as np
hue=lambda a,w,s=.3,v=.12:(lambda h,S,V,p,y,r:(np.abs((h-a+180)%360-180)<w)&(S>s)&(V>v))
D=dict(h=1.0,topw=90,vox=.006,cx=0,cz=0,round=.9,neck=.85,carve=.006,tris=9000,pw=2,sw=1.0,side=lambda y,arm,p:((y<.42)|(y>.84)|arm),smooth=.8,rows=[(.02,.40),(.62,.97)],armx=lambda y:__import__('numpy').interp(y,[0,.45,.55,.72,.8,.84,1],[.27,.27,.21,.20,.19,.3,.3]))
D.update(handlo=.36,arm_y=.74,armmin=.19,shx=.205,shy=.80,armf=(.24,.60),hip=.515,knee=.285,ankle=.06,kx=0,hx=0,kz=.085,az=None,bz=0.,nz=0.,chest=.63,neckj=.845,pack=-.15,packtop=.93,rad=dict(pelvis=1.5,spine=1.6,chest=2.0,head=1.5,clav=1.0,uparm=1.15,thigh=1.2),extra=None,skirt=None,cloth=lambda x,y,dz:False,wsm=7)
D.update(glow='ffffff',gv=(.55,.75),gs=(.35,.5),gh=26,gr=None,bump=9.,met=.35,gloss=1.,gain=1.,paint=lambda h,S,V,p,y,r:np.zeros(len(h)))
plate=lambda *n,lo=.2,hi=2,s=1:(lambda h,S,V,p,y,r:r(*n)&(V>lo)&(V<hi)&(S<s))
OR='ff5a1f'; RED=hue(8,18,.30,.10)
head=lambda p,y,r:r('head')
C={
'breaker2':dict(glow=OR,gh=22,gv=(.8,.92),gs=(.55,.7),gr=head,paint=RED),
'breaker3':dict(armmin=.27,handlo=.42,glow=OR,gh=30,gv=(.5,.7),gs=(.6,.72),gr=lambda p,y,r:r('head')&(p[:,2]>0)&(np.abs(p[:,0])<.09),paint=RED),
'relay2':dict(skirt=(.28,.07),glow='5cb4ff',gv=(.8,.92),gr=head,paint=hue(212,26,.19,.14)),
'relay3':dict(skirt=(.24,.07),glow='5cb4ff',gv=(.55,.7),gs=(.2,.35),gr=lambda p,y,r:r('head','chest')&(np.abs(p[:,0])<.07)&((p[:,2]<0)|(y>.86)),paint=(lambda h,S,V,p,y,r:hue(212,26,.17,.14)(h,S,V,p,y,r)&((y>.5)|(p[:,2]>0)))),
'vex':dict(armmin=.28,handlo=.42,skirt=(.24,.09),cloth=lambda x,y,dz:(abs(x)<.06),glow='ff1f8f',gh=35,gv=(.6,.75),gs=(.5,.62),paint=hue(325,45,.10,.13)),
'orbis':dict(knee=.30,ankle=.13,hip=.49,chest=.60,neckj=.80,hx=.13,glow='ffb020',gh=20,gv=(.78,.9),gs=(.5,.65),gr=lambda p,y,r:r('head','chest')&(np.abs(p[:,0])<.2)&((y>.8)|(p[:,2]<0)),paint=lambda h,S,V,p,y,r:(hue(160,45,.15,.15)(h,S,V,p,y,r)|(r('uparm','thigh','loarm')&(V>.5)&(S<.38)))),
'spore':dict(knee=.27,ankle=.13,hip=.47,chest=.62,neckj=.79,glow='00f5d4',gh=34,gv=(.5,.65),gs=(.25,.4),paint=hue(14,16,.40,.30)),
'probe':dict(glow='55e6ff',gh=30,gv=(.8,.9),gs=(.2,.32),gr=head,paint=lambda h,S,V,p,y,r:(hue(36,18,.30,.18)(h,S,V,p,y,r)&(r('head','uparm','loarm','shin')|(r('chest')&(y>.66))))),
'apex':dict(glow='ffb000',gh=18,gv=(.8,.9),gs=(.6,.75),gr=lambda p,y,r:r('head','chest')&(p[:,2]>0),paint=hue(355,18,.42,.14)),
'rivet':dict(glow='46ff28',gh=30,gv=(.5,.65),gs=(.5,.65),gr=head,paint=lambda h,S,V,p,y,r:((r('uparmL','loarmL')&(V>.3))|(r('shin')&(V>.25)&(S<.3))|(r('chest')&(V>.2)&(S<.45)&(y>.64)))),
'frame':dict(skirt=(.33,.06),glow='ff6a00',gh=20,gv=(.85,.95),gs=(.6,.75),gr=head,paint=lambda h,S,V,p,y,r:(hue(45,14,.45,.3)(h,S,V,p,y,r)|(r('head','loarm','shin')&(V>.5)&(S<.25)))),
'boiler':dict(skirt=(.30,.07),cloth=lambda x,y,dz:dz>.07,glow='78e6ff',gh=25,gv=(.8,.9),gs=(.14,.25),gr=lambda p,y,r:r('head')&(y>.9),paint=lambda h,S,V,p,y,r:((hue(225,45,.07,.07)(h,S,V,p,y,r)&r('chest','spine','pelvis','thigh')&(p[:,2]>0))|(r('loarm')&(V>.22)&(S<.6)))),
'coil':dict(glow='46ff28',gh=35,gv=(.5,.65),gs=(.5,.65),gr=lambda p,y,r:r('head','chest'),paint=lambda h,S,V,p,y,r:((r('uparm','loarm','shin')&(V>.2))|(r('chest')&(y>.68)&(p[:,2]>0)&(V>.22)))),
'shard':dict(glow='ff1464',gh=30,gv=(.55,.7),gs=(.45,.6),gr=head,paint=lambda h,S,V,p,y,r:(r('uparm','loarm','shin')|(r('head')&(y>.93)))&(V>.35)),
'anvil':dict(glow='ff9a00',gh=20,gv=(.85,.95),gs=(.5,.65),gr=lambda p,y,r:r('head')&(p[:,2]>0),paint=hue(216,26,.16,.12)),
'vect':dict(glow='00e6d2',gh=28,gv=(.6,.75),gs=(.4,.55),paint=lambda h,S,V,p,y,r:hue(28,20,.22,.18)(h,S,V,p,y,r)&(r('head','uparm','loarm','shin')|(r('chest')&(y>.68)))),
'node':dict(glow='8c32ee',gh=30,gv=(.5,.65),gs=(.35,.5),paint=lambda h,S,V,p,y,r:((hue(352,24,.28,.07)(h,S,V,p,y,r)&~r('foot','hand'))|(r('uparm','shin')&(V>.5)&(S<.3)))),
'prism':dict(glow='ffaa00',gh=20,gv=(.75,.88),gs=(.55,.7),gr=lambda p,y,r:r('head','chest'),paint=lambda h,S,V,p,y,r:(r('uparm','loarm','shin')|(r('chest')&(y>.70)&(p[:,2]>0)&(np.abs(p[:,0])<.2)))&(V>.24)),
}
