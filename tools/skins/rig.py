# rig.py NAAM... : 18 botten en gewichten, plus controlebeeld
import sys,numpy as np; from PIL import Image,ImageDraw; from recon import cfg
from scipy import ndimage as N, sparse
from skimage.graph import MCP_Geometric
BN=['pelvis','spine','chest','head']+[b+s for s in 'LR' for b in ('clav','uparm','loarm','hand','thigh','shin','foot')]
def joints(s,g,C):
    X,Y,M,ZF,ZB=g['X'],g['Y'],g['M'],g['ZF'],g['ZB']; HH=1.85*C['h']; M=N.binary_closing(M,iterations=2)
    lab,_=N.label(M); M=lab==np.bincount(lab[lab>0]).argmax()
    row=lambda y:int(round((y-Y[0])/(Y[1]-Y[0]))); col=lambda x:int(round((x-X[0])/(X[1]-X[0])))
    def runs(y):
        r=np.flatnonzero(np.diff(np.concatenate([[0],M[row(y)].astype(int),[0]]))); return [(X[a],X[b-1]) for a,b in zip(r[::2],r[1::2])]
    zc=lambda x,y:float(np.median(((ZF+ZB)/2)[row(y)-1:row(y)+2,col(x)-1:col(x)+2]))
    J={}
    for sg,sd in ((1,'L'),(-1,'R')):
        out=lambda y:max([(min(a*sg,b*sg),max(a*sg,b*sg)) for a,b in runs(y)],key=lambda q:q[1])
        # hand: laagste rij waarop het buitenste stuk nog los van het been zit
        ys=np.arange(C['handlo']*HH,C['arm_y']*HH,.006); xo=C['armx'](ys/HH)
        tip=None; pts=[]
        for y in ys:
            a,b=out(y)
            if a<max(C['armmin'],0): 
                if pts: break
                continue
            pts.append(((a+b)/2,y))
        sh=np.array([C['shx'],C['shy']*HH]); pts=np.array([p for p in pts if p[1]<sh[1]-.12][::1]); k=5; 
        P=np.concatenate([pts,[sh]]); P[:-1,0]=N.gaussian_filter1d(P[:-1,0],3); L=np.concatenate([[0],np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))]); T=L[-1]
        at=lambda f:np.array([np.interp(f*T,L,P[:,0]),np.interp(f*T,L,P[:,1])])
        fr=C['armf']; w=at(fr[0]); e=at(fr[1]); t=at(.02)
        for n,q in (('uparm',sh),('loarm',e),('hand',w),('tip',t)): J[n+sd]=np.array([q[0]*sg,q[1],zc(q[0]*sg,q[1])])
        J['clav'+sd]=np.array([.07*sg,sh[1]+.03,zc(.07*sg,sh[1]-.05)*.5]); J['uparm'+sd][2]=zc(sh[0]*sg,sh[1]-.06)
        def leg(y,pf=None):
            q=[((a+b)/2*sg,b-a) for a,b in runs(y) if (a+b)/2*sg>.03 and b-a>.03]
            return min(q,key=lambda q:abs(q[0]-.16))[0] if q else .13
        ky,ay=C['knee']*HH,C['ankle']*HH; kx=C['kx'] or leg(ky); axx=leg(ay+.03); hx=C['hx'] or kx*.72
        zl=lambda x,y:float(np.median(ZF[row(y),col(x*sg)-2:col(x*sg)+3]))
        J['thigh'+sd]=np.array([hx*sg,C['hip']*HH,0]); J['shin'+sd]=np.array([kx*sg,ky,zl(kx,ky)-C['kz']]); J['foot'+sd]=np.array([axx*sg,ay,zc(axx*sg,ay+.02) if C['az'] is None else C['az']]); J['toe'+sd]=np.array([axx*sg*1.1,.02,zl(axx,.05)])
    zt=C['bz']; J['pelvis']=np.array([0,(C['hip']+.01)*HH,zt]); J['spine']=J['pelvis'].copy(); J['chest']=np.array([0,C['chest']*HH,zt]); J['head']=np.array([0,C['neckj']*HH,C['nz']]); J['top']=np.array([0,HH,C['nz']])
    for sd in 'LR': J['thigh'+sd][2]=zt
    return J
SEG=lambda J:{'pelvis':[J['pelvis']+[-.06,0,0],J['pelvis']+[.06,0,0]],'spine':[J['pelvis']+[0,.09,0],J['chest']-[0,.03,0]],'chest':[J['chest']+[0,.02,0],J['head']-[0,.06,0]],'head':[J['head']+[0,.04,0],J['top']],
  **{b+s:[J[b+s],J[n+s]] for s in 'LR' for b,n in (('clav','uparm'),('uparm','loarm'),('loarm','hand'),('hand','tip'),('thigh','shin'),('shin','foot'),('foot','toe'))}}
def weights(V,F,VN,J,g,C):
    X,Y,M=g['X'],g['Y'],g['M']; vx=X[1]-X[0]; HH=1.85*C['h']; cost=np.where(N.binary_dilation(M,iterations=2),1.,60.); S=SEG(J); D=[]
    vi=(np.clip(np.round((V[:,1]-Y[0])/vx).astype(int),0,len(Y)-1),np.clip(np.round((V[:,0]-X[0])/vx).astype(int),0,len(X)-1)); R=C['rad']
    for b in BN:
        a,c=S[b]; n=max(2,int(np.linalg.norm(c-a)/vx)); P=a+(c-a)*np.linspace(0,1,n)[:,None]; st=sorted({(int(np.clip(round((p[1]-Y[0])/vx),0,len(Y)-1)),int(np.clip(round((p[0]-X[0])/vx),0,len(X)-1))) for p in P})
        d2=MCP_Geometric(cost).find_costs(st)[0]*vx; D.append(d2[vi]/R.get(b.rstrip('LR') if b not in('pelvis',) else b,1))
    D=np.stack(D,1); ix={b:i for i,b in enumerate(BN)}; l=D.argmin(1); y=V[:,1]; z=V[:,2]
    # rugzak en alles wat ver achter het lichaam hangt, hoort bij de borst
    bk=(z<C['pack'])&(y>C['hip']*HH+.05)&(y<C['packtop']*HH)&(np.abs(V[:,0])<.30)&~np.isin(l,[ix['loarmL'],ix['handL'],ix['loarmR'],ix['handR']]); l[bk]=ix['chest']
    if C['extra']: l=C['extra'](l,V,ix,HH)
    W=np.eye(18,dtype='f4')[l]
    if C['skirt']:
        hem,zoff=C['skirt']; hipy=C['hip']*HH; leg=np.isin(l,[ix[b+s] for b in('thigh','shin','pelvis') for s in 'LR' if b+s in ix]+[0]); zl=np.interp(y,[J['footL'][1],J['shinL'][1],hipy],[J['footL'][2],J['shinL'][2],J['thighL'][2]])
        cl=leg&(y>hem*HH)&(y<hipy+.02)&((z<zl-zoff)|C['cloth'](V[:,0],y/HH,z-zl)); t=np.clip((V[:,0]+.11)/.22,0,1); t=t*t*(3-2*t); p=.25+.5*np.clip((y-hem*HH)/(hipy-hem*HH),0,1)
        q=np.zeros_like(W); q[:,0]=p; q[:,ix['thighL']]=(1-p)*t; q[:,ix['thighR']]=(1-p)*(1-t); W[cl]=q[cl]
    # gladstrijken over het oppervlak, naden van de uv tellen als één punt
    _,inv=np.unique(np.round(V,5),axis=0,return_inverse=True); inv=inv.ravel(); n=inv.max()+1; w=np.zeros((n,18)); np.add.at(w,inv,W); w/=w.sum(1)[:,None]; f=inv[F]
    i=np.concatenate([f[:,a] for a in(0,1,2,1,2,0)]); j=np.concatenate([f[:,a] for a in(1,2,0,0,1,2)]); A=sparse.csr_matrix((np.ones(len(i)),(i,j)),(n,n)); A=sparse.diags(1/np.maximum(np.asarray(A.sum(1)).ravel(),1))@A
    for _ in range(C['wsm']): w=.45*w+.55*(A@w)
    w=w[inv]; o=np.argsort(-w,1)[:,:4]; q=np.take_along_axis(w,o,1); q[q<.04]=0; q/=q.sum(1)[:,None]; return o.astype('u1'),q.astype('f4'),l
if __name__=='__main__':
    O=[]; rng=np.random.default_rng(3); cols=rng.uniform(.25,1,(18,3))
    from view import shot
    for s in sys.argv[2:]:
        C=cfg(s); g=np.load(f'mesh/{s}.npz',allow_pickle=True)['meta'].item(); d=np.load(f'out/{s}_t.npz'); J=joints(s,g,C); o,w,l=weights(d['V'],d['F'],d['VN'],J,g,C); np.savez(f'out/{s}_r.npz',o=o,w=w,J=np.array(J,dtype=object))
        vc=(cols[o]*w[...,None]).sum(1); col=lambda f,B:(vc[d['F'][f]]*B[...,None]).sum(1)*1.3
        R=[]
        for a in (0,1.57,3.14):
            im=Image.fromarray((np.clip(shot(d['V'],d['F'],col,a),0,1)*255).astype('u1')); dr=ImageDraw.Draw(im); c_,s_=np.cos(a),np.sin(a); pj=lambda p:((p[0]*c_-p[2]*s_)*300+210,600-p[1]*300)
            for b,(p,q) in SEG(J).items(): dr.line([pj(p),pj(q)],fill=(255,255,255),width=2); u=pj(p); dr.ellipse([u[0]-3,u[1]-3,u[0]+3,u[1]+3],outline=(255,255,0))
            R.append(np.asarray(im))
        O.append(np.concatenate(R,1))
    n=len(O); cN=2; rows=[np.concatenate(O[i:i+cN]+[np.zeros_like(O[0])]*(cN-len(O[i:i+cN])),1) for i in range(0,n,cN)]; Image.fromarray(np.concatenate(rows)).save(sys.argv[1])
