# recon.py NAAM... : voor-, zij- en achteraanzicht -> gesloten model (npz)
import sys,numpy as np,cv2
from PIL import Image
from scipy import ndimage as N
from skimage import measure
import fast_simplification as fs
H=1.85
def cfg(s):
    import conf; return {**conf.D,**conf.C.get(s,{})}
def load(s,v):
    m=np.asarray(Image.open(f'mask/{s}_{v}.png').convert('L'),'f4')/255; a=np.asarray(Image.open(f'up/{s}_{v}.png').convert('RGB'),'f4')/255
    bg=np.median(np.concatenate([a[:, :12].reshape(-1,3),a[:,-12:].reshape(-1,3)]),0)
    k=m>.4; L,n=N.label(~k); sz=N.sum_labels(~k,L,range(1,n+1))
    edge=set(np.unique(np.concatenate([L[0],L[-1],L[:,0],L[:,-1]])))
    diff=N.gaussian_filter(np.abs(a-bg).sum(-1),2)
    for i in range(1,n+1):
        if i in edge: continue
        r=L==i
        # een gat is pas een echt gat als het er ook als achtergrond uitziet
        if sz[i-1]<2500 or m[r].mean()>.12 or np.median(diff[r])>.16: k[r]=1
    k=N.binary_opening(k,iterations=2); L,n=N.label(k); sz=N.sum_labels(k,L,range(1,n+1)); k=np.isin(L,1+np.flatnonzero(sz>sz.max()*.004))
    d=np.load(f'dep/{s}_{v}.npy').astype('f4'); d=cv2.resize(d,(k.shape[1],k.shape[0]),interpolation=cv2.INTER_CUBIC)
    # diepte aan de rand van binnenuit doortrekken: het net vervaagt daar naar de achtergrond
    e=N.binary_erosion(k,iterations=7); ix=N.distance_transform_edt(~e,return_distances=False,return_indices=True); d2=d[tuple(ix)]; d=np.where(e,d,d2)
    return a,k,N.gaussian_filter(d,1.5)
def recon(s,out=True):
    C=cfg(s); V={v:load(s,v) for v in 'fsb'}; a,kf,df=V['f']; _,ks,ds=V['s']; _,kb,db=V['b']
    yb=max(np.flatnonzero(kf.sum(1)>40)[-1],0); yt=np.flatnonzero(kf.sum(1)>C['topw'])[0]; S=H*C['h']/(yb-yt)  # meter per beeldpunt
    bt={v:np.flatnonzero(V[v][1].sum(1)>40)[-1] for v in 'fsb'}
    vx=C['vox']; 
    def cx(k): r=k[yt+int((yb-yt)*.02):yt+int((yb-yt)*.5)]; x=np.flatnonzero(r.any(0)); return (x[0]+x[-1])/2
    x0=cx(kf)+C['cx']
    # achteraanzicht spiegelen en op het vooraanzicht leggen
    fb=lambda q:q[:,::-1]
    nx=int(1.5/vx)|1; ny=int((H*C['h']+.45)/vx); X=(np.arange(nx)-nx//2)*vx; Y=(np.arange(ny)+.5)*vx-.03
    def samp(q,x0,yb,X=X,o=1): 
        u=x0+X/S; v=yb-Y/S; U,VV=np.meshgrid(u,v); return N.map_coordinates(q.astype('f4'),[VV,U],order=o,mode='constant',cval=0)
    F=samp(kf,x0,bt['f']); best=None
    kbm=fb(kb); dbm=fb(db)
    for dx in range(-60,61,4):
        xb=cx(kbm)+dx; q=samp(kbm,xb,bt['b'])>.5; sc=(q&(F>.5)).sum()/(q|(F>.5)).sum()
        if best is None or sc>best[0]: best=(sc,xb)
    iou,xb=best; M=F>.5; Mb=samp(kbm,xb,bt['b'])>.5
    DF=samp(df,x0,bt['f']); DB0=samp(dbm,xb,bt['b'])
    # buiten het achteraanzicht: dichtstbijzijnde waarde
    ix=N.distance_transform_edt(~Mb,return_distances=False,return_indices=True); DB=DB0[tuple(ix)]
    # zijaanzicht: kijkt naar links in beeld, dus z = -(u-u0)
    us=np.arange(ks.shape[1]); rows=np.clip(np.round(bt['s']-Y/S).astype(int),0,ks.shape[0]-1); sil=ks[rows]
    lo=np.array([us[r][0] if r.any() else np.nan for r in sil]); hi=np.array([us[r][-1] if r.any() else np.nan for r in sil])
    yr=Y/(H*C['h']); hip=(yr>.50)&(yr<.56); z0=np.nanmedian((lo+hi)[hip]/2)+C['cz']/S
    zmax=-(lo-z0)*S; zmin=-(hi-z0)*S
    # diepte naar meters: midden van het lichaam raakt de voorrand, silhouetranden liggen halverwege
    dt=N.distance_transform_edt(M)*vx
    use=np.zeros(ny,bool)
    for p,q in C['rows']: use|=(yr>p)&(yr<q)
    usef=use; useb=(yr>.02)&(yr<.97)
    def fit(D,ext,sg,Mk):
        use=usef if sg>0 else useb
        A=[];b=[];w=[]
        d2=N.distance_transform_edt(Mk)
        for j in np.flatnonzero(use):
            c=(np.abs(X)<.26)&Mk[j]
            if c.sum()<6 or np.isnan(ext[j]): continue
            t=np.percentile(D[j][c],92); A.append([t,Y[j],1]); b.append(ext[j]); w.append(1)
            e=c&(d2[j]<3)
            if e.any(): A.append([np.median(D[j][e]),Y[j],1]); b.append((zmax[j]+zmin[j])/2+sg*.02); w.append(.5)
        A=np.array(A);b=np.array(b);w=np.array(w); x=None
        for _ in range(12):
            W=w if x is None else w/(1+(np.abs(A@x-b)/.03)**2); x=np.linalg.lstsq(A*W[:,None],b*W,rcond=None)[0]
        if x[0]*sg<=0: print(s,'LET OP omgekeerde diepte',x); x[0]=sg*abs(x[0])
        return x[0]*D+x[1]*Y[:,None]+x[2],x
    ZF,xf=fit(DF,zmax,1,M); ZB,xb2=fit(DB,zmin,-1,Mb)
    # rijgewijs bijstellen naar het zijprofiel, glad over de hoogte
    def corr(Z,ext,sg):
        use=usef if sg>0 else useb
        e=np.full(ny,np.nan)
        for j in range(ny):
            c=(np.abs(X)<.24)&M[j]
            if use[j] and c.sum()>6 and not np.isnan(ext[j]): e[j]=ext[j]-np.percentile(Z[j][c]*sg,96)*sg
        ok=~np.isnan(e); e=np.interp(np.arange(ny),np.flatnonzero(ok),e[ok]); return Z+N.gaussian_filter1d(np.clip(e,-.12,.12),.05/vx)[:,None]
    ZF=corr(ZF,zmax,1); ZB=corr(ZB,zmin,-1)
    th=ZF-ZB; zc=(ZF+ZB)/2
    # plaatselijke dikte uit de breedte: armen en benen zijn ongeveer even diep als breed
    R=N.maximum_filter(dt,size=int(.11/vx)); R=N.gaussian_filter(np.where(M,R,0),2)/np.maximum(N.gaussian_filter(M.astype('f4'),2),.05)
    half=np.sqrt(np.clip(dt*(2*R-dt),0,None)); 
    Rr=np.minimum(np.maximum(R,.012),np.interp(yr,[0,.5,.6,.78,C['neck'],1.1],[.10,.10,.085,.085,.15,.15])[:,None]); q=np.clip(dt/Rr,0,1); shp=np.sqrt(np.clip(1-(1-q)**2,0,1))**C['round']
    arm=(np.abs(X)[None]>C['armx'](yr)[:,None])
    zc=N.gaussian_filter(np.where(M,zc,0),3)/np.maximum(N.gaussian_filter(M.astype('f4'),3),1e-3)
    tmin=np.minimum(half*.75,.05); tmax=np.where(arm,half*1.15+.012,9)
    hF=np.clip(ZF-zc,tmin,tmax)*shp; hB=np.clip(zc-ZB,tmin,tmax)*shp
    ZF2=zc+hF; ZB2=zc-hB
    # veld
    nz=int(1.3/vx)|1; Z=(np.arange(nz)-nz//2)*vx
    # zijprofiel snijdt alles weg wat er van opzij buiten valt
    uu,vv=np.meshgrid(z0-Z/S,bt['s']-Y/S); sm=N.map_coordinates(ks.astype('f4'),[vv,uu],order=1,cval=0)>.5; ss=(N.distance_transform_edt(sm)-N.distance_transform_edt(~sm))*vx
    ss=ss.T[:,:,None]+np.where(arm|(Y[:,None]<.02),9,C['carve'])[None]
    sd=(N.distance_transform_edt(M)-N.distance_transform_edt(~M))*vx
    f=np.minimum(np.minimum(ZF2[None]-Z[:,None,None],Z[:,None,None]-ZB2[None]),np.minimum(sd[None],ss)); f=np.clip(f,-.03,.03)
    f=N.gaussian_filter(f.astype('f4'),C['smooth']); 
    v,t,_,_=measure.marching_cubes(f,0.0,spacing=(vx,vx,vx)); v=np.stack([v[:,2]+X[0],v[:,1]+Y[0],v[:,0]+Z[0]],1); t=t[:,::-1]
    import trimesh; m=trimesh.Trimesh(v,t,process=False); ps=m.split(only_watertight=False); ps=[p for p in ps if len(p.faces)>300]; m=trimesh.util.concatenate(ps)
    if m.volume<0: m.invert()
    print(s,'IoU achter %.3f'%iou,'schaal %.5f'%S,'diepte',np.round(xf,3),np.round(xb2,3),'z0',round(z0),'hoek',len(m.faces),flush=True)
    meta=dict(S=S,x0=x0,xb=xb,z0=z0,by=[bt[v] for v in 'fsb'],wb=kb.shape[1],X=X,Y=Y,ZF=ZF2.astype('f4'),ZB=ZB2.astype('f4'),M=M)
    np.savez(f'mesh/{s}.npz',v=m.vertices.astype('f4'),t=m.faces.astype('i4'),meta=np.array(meta,dtype=object)); return m,meta
if __name__=='__main__':
    for s in sys.argv[1:]: recon(s)
