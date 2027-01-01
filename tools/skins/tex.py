# tex.py NAAM... : licht model, uv en texturen uit de drie aanzichten
import sys,os,numpy as np,cv2,xatlas,trimesh,fast_simplification as fs
from PIL import Image
from scipy import ndimage as N
from scipy.spatial import cKDTree
from recon import cfg
os.makedirs('out',exist_ok=True)
lum=lambda a:a@np.array([.3,.59,.11])
def raster(uv,t,SZ,att):
    ti=np.full((SZ,SZ),-1,'i4'); bc=np.zeros((SZ,SZ,3),'f4'); P=uv*SZ-.5
    for i,(a,b,c) in enumerate(P[t]):
        lo=np.maximum(np.floor(np.minimum(np.minimum(a,b),c)).astype(int),0); hi=np.minimum(np.ceil(np.maximum(np.maximum(a,b),c)).astype(int)+1,SZ)
        d=(b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1])
        if abs(d)<1e-9 or (hi<=lo).any(): continue
        y,x=np.mgrid[lo[1]:hi[1],lo[0]:hi[0]]; u=((x-a[0])*(c[1]-a[1])-(c[0]-a[0])*(y-a[1]))/d; v=((b[0]-a[0])*(y-a[1])-(x-a[0])*(b[1]-a[1]))/d; e=-.02; k=(u>=e)&(v>=e)&(u+v<=1-e)
        ti[y[k],x[k]]=i; bc[y[k],x[k]]=np.stack([1-u-v,u,v],-1)[k]
    k=ti>=0; return k,ti[k],bc[k]
def smooth(v,t,n=2):
    m=trimesh.Trimesh(v,t,process=False); trimesh.smoothing.filter_taubin(m,lamb=.5,nu=.53,iterations=n); return m
def make(s,SZ=1024):
    C=cfg(s); d=np.load(f'mesh/{s}.npz',allow_pickle=True); g=d['meta'].item(); S=g['S']; hi=smooth(d['v'].astype('f8'),d['t'],8)
    v,t=fs.simplify(hi.vertices.astype('f4'),hi.faces.astype('i4'),target_count=C['tris'],agg=3); lo=trimesh.Trimesh(v,t,process=True); lo.update_faces(lo.nondegenerate_faces()); lo.remove_unreferenced_vertices()
    at=xatlas.Atlas(); at.add_mesh(lo.vertices.astype('f4'),lo.faces.astype('u4'),lo.vertex_normals.astype('f4')); co=xatlas.ChartOptions(); co.max_cost=3.; co.normal_deviation_weight=1.; po=xatlas.PackOptions(); po.resolution=SZ; po.padding=4; po.bilinear=True; at.generate(co,po); vm,F,uv=at[0]; 
    uv=uv*np.array([at.width,at.height])/max(at.width,at.height); V=lo.vertices[vm]; VN=lo.vertex_normals[vm]
    k,ti,bc=raster(uv,F,SZ,None); pos=(V[F[ti]]*bc[...,None]).sum(1); nl=(VN[F[ti]]*bc[...,None]).sum(1); nl/=np.linalg.norm(nl,axis=1)[:,None]+1e-9
    kd=cKDTree(hi.vertices); dd,ix=kd.query(pos,k=4,workers=4); w=1/(dd+1e-4); nh=(hi.vertex_normals[ix]*w[...,None]).sum(1); nh/=np.linalg.norm(nh,axis=1)[:,None]+1e-9; p=(hi.vertices[ix]*w[...,None]).sum(1)/w.sum(1)[:,None]
    im={q:np.asarray(Image.open(f'up/{s}_{q}.png').convert('RGB'),'f4')/255 for q in 'fsb'}; wb=im['b'].shape[1]
    mk={q:np.asarray(Image.open(f'mask/{s}_{q}.png').convert('L'),'f4')/255 for q in 'fsb'}
    U={'f':(g['x0']+p[:,0]/S,g['by'][0]-p[:,1]/S),'b':(wb-1-(g['xb']+p[:,0]/S),g['by'][2]-p[:,1]/S),'s':(g['z0']-p[:,2]/S,g['by'][1]-p[:,1]/S)}
    def smp(a,u,o=1): return np.stack([N.map_coordinates(a[...,c],[u[1],u[0]],order=o,mode='nearest') for c in range(a.shape[-1])],-1)
    # wat van voren en van achteren echt zichtbaar is, volgens het fijne model zelf
    qx=np.round(hi.vertices[:,:2]/.006).astype(int)+200; zf=np.full((600,600),-9.); zb=np.full((600,600),9.); np.maximum.at(zf,(qx[:,0],qx[:,1]),hi.vertices[:,2]); np.minimum.at(zb,(qx[:,0],qx[:,1]),hi.vertices[:,2]); zf=N.grey_closing(zf,3); zb=N.grey_opening(zb,3); qp=np.round(p[:,:2]/.006).astype(int)+200; zf=zf[qp[:,0],qp[:,1]]; zb=zb[qp[:,0],qp[:,1]]
    yr=p[:,1]/(1.85*C['h']); arm=np.abs(p[:,0])>C['armx'](yr)
    inside={q:smp((N.gaussian_filter(mk[q],2)**1)[...,None],U[q])[:,0] for q in 'fsb'}
    vf=(p[:,2]>zf-.03)*(inside['f']>.8); vb=(p[:,2]<zb+.03)*(inside['b']>.8)
    # opzij: alleen wat het verst naar buiten zit
    q=np.round(hi.vertices[:,1:]/.008).astype(int)+200; top=np.zeros((2,500,500)); 
    for i,sg in enumerate((1,-1)): np.maximum.at(top[i],(q[:,0],q[:,1]),hi.vertices[:,0]*sg)
    top=np.stack([N.grey_dilation(x,3) for x in top]); qq=np.round(p[:,1:]/.008).astype(int)+200; sx=np.sign(p[:,0]); far=top[(sx<0).astype(int),qq[:,0],qq[:,1]]
    vs=(np.abs(p[:,0])>far-.03)&(inside['s']>.8)&(sx*nh[:,0]>0)&C['side'](yr,arm,p)
    pw=C['pw']; wf=vf*np.clip(nh[:,2]-.12,0,1)**pw; wb_=vb*np.clip(-nh[:,2]-.12,0,1)**pw; ws=vs*np.clip(np.abs(nh[:,0])-.25,0,1)**pw*C['sw']
    W=wf+wb_+ws; c=(smp(im['f'],U['f'])*wf[:,None]+smp(im['b'],U['b'])*wb_[:,None]+smp(im['s'],U['s'])*ws[:,None])/np.maximum(W,1e-9)[:,None]
    bad=W<.004; ok=np.flatnonzero(~bad); ok=ok[::3]; _,j=cKDTree(np.concatenate([p,nh*.03],1)[ok]).query(np.concatenate([p,nh*.03],1)[bad],k=6,workers=4); c[bad]=c[ok[j]].mean(1)
    np.savez(f'out/{s}_t.npz',V=V,VN=VN,F=F,uv=uv,k=k,c=c.astype('f4'),p=p.astype('f4'),nl=nl.astype('f4'),nh=nh.astype('f4'),ti=ti,bc=bc,bad=bad)
    A=np.zeros((SZ,SZ,3),'f4'); A[k]=c; print(s,'driehoeken',len(F),'punten',len(V),'vulling %.2f'%k.mean(),'zonder beeld %.2f'%bad.mean(),flush=True)
    return A
if __name__=='__main__':
    for s in sys.argv[1:]: make(s)
