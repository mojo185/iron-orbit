# fin.py NAAM... : maskers, normalen, texturen en GLB naar /tmp/out
import sys,os,json,struct,colorsys,numpy as np; from PIL import Image; from scipy import ndimage as N
from recon import cfg; from rig import BN
os.makedirs('/tmp/out',exist_ok=True); SZ=1024
ss=lambda x,a,b:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def hsv(c):
    mx=c.max(1); mn=c.min(1); d=mx-mn+1e-6; r,g,b=c.T; h=np.where(mx==r,(g-b)/d%6,np.where(mx==g,(b-r)/d+2,(r-g)/d+4))*60; return h,d/(mx+1e-6),mx
hd=lambda h,a:np.abs((h-a+180)%360-180)
def full(k,x,pad=1):
    A=np.zeros((SZ,SZ)+x.shape[1:],'f4'); A[k]=x; ix=N.distance_transform_edt(~k,return_distances=False,return_indices=True); return A[tuple(ix)]
def fin(s):
    C=cfg(s); d=np.load(f'out/{s}_t.npz'); r=np.load(f'out/{s}_r.npz',allow_pickle=True); J=r['J'].item(); k=d['k']; c=np.clip(d['c'],0,1); p=d['p']; F=d['F']; V=d['V']; VN=d['VN']; uv=d['uv']; ti=d['ti']
    h,S,v=hsv(c); HH=1.85*C['h']
    # welk bot hoort bij elk beeldpunt
    bone=r['o'][F[ti],0]; bone=bone[np.arange(len(bone)),d['bc'].argmax(1)]; reg=lambda *n:np.isin(bone,[i for i,b in enumerate(BN) if b in n or b[:-1] in n])
    # gloed: kleur van het lichtaccent, fel en verzadigd
    ah,_s,_v=hsv(np.array([[int(C['glow'][i:i+2],16)/255 for i in (0,2,4)]])); gk=ss(v,*C['gv'])*ss(S,*C['gs'])*ss(-hd(h,ah[0]),-C['gh'],-C['gh']*.6)
    if C['gr']: gk=gk*C['gr'](p,p[:,1]/HH,reg)
    G=full(k,gk); G=np.maximum(G,N.grey_closing(G,size=7)); gk=np.clip(N.gaussian_filter(np.clip(G*2.2,0,1),.7)*1.15,0,1)[k]
    pk=C['paint'](h,S,v,p,p[:,1]/HH,reg).astype('f4'); P=full(k,pk); P=N.median_filter(P,5); pk=np.clip(N.gaussian_filter(P,.8),0,1)[k]
    al=np.where(gk>.3,.78+.22*gk,.5*pk)
    L=c@np.array([.3,.59,.11])
    # reliëf: vorm van het fijne model plus groeven uit de tekening
    LT=full(k,L[:,None])[...,0]; hgt=np.clip(N.gaussian_filter(LT,1.0)-N.gaussian_filter(LT,5),-.12,.12)
    gy=N.sobel(hgt,0)/8; gx=N.sobel(hgt,1)/8
    e1=V[F[:,1]]-V[F[:,0]]; e2=V[F[:,2]]-V[F[:,0]]; u1=uv[F[:,1]]-uv[F[:,0]]; u2=uv[F[:,2]]-uv[F[:,0]]; det=u1[:,0]*u2[:,1]-u2[:,0]*u1[:,1]; det=np.where(np.abs(det)<1e-12,1e-12,det)
    T=(e1*u2[:,1:]-e2*u1[:,1:])/det[:,None]; B=(e2*u1[:,:1]-e1*u2[:,:1])/det[:,None]; nl=d['nl']; nh=d['nh']
    def ort(t): t=t[ti]; t=t-nl*(t*nl).sum(1)[:,None]; return t/(np.linalg.norm(t,axis=1)[:,None]+1e-9)
    Tn,Bn=ort(T),ort(B); q=np.stack([(nh*Tn).sum(1),-(nh*Bn).sum(1)],1); q=np.clip(q,-.55,.55); kb=C['bump']; q[:,0]-=gx[k]*kb; q[:,1]+=gy[k]*kb; l=np.linalg.norm(q,axis=1); q*=np.minimum(1,.8/np.maximum(l,1e-6))[:,None]
    met=C['met']*ss(L,.10,.30); ro=np.clip(.78-.42*ss(L,.12,.55)*C['gloss'],.3,.95)
    # opgeschilderde glans dempen, want het spel zet er zelf glans op
    mx=c.max(1); kn=.62; cc=c*np.where(mx>kn,(kn+(mx-kn)*.45)/np.maximum(mx,1e-6),1)[:,None]; cc=np.where((gk>.3)[:,None],c,cc)*C['gain']
    a=full(k,np.concatenate([np.clip(cc,0,1),al[:,None]],1)); b=full(k,np.concatenate([q*.5+.5,ro[:,None],met[:,None]],1))
    ix8=lambda x:Image.fromarray((np.clip(x,0,1)*255+.5).astype('u1'),'RGBA'); ix8(a).save(f'/tmp/out/{s}_a.png'); ix8(b).save(f'/tmp/out/{s}_b.png')
    H=np.array([J[b] for b in BN],'f4'); R=lambda q:[round(float(x),4) for x in q]
    json.dump(dict(names=BN,heads=[R(x) for x in H],handTip={q:R(J['tip'+q]) for q in 'LR'},headTop=R(J['top']),toe={q:R(J['toe'+q]) for q in 'LR'}),open(f'/tmp/out/{s}.json','w'))
    bufs=[];views=[];acc=[]
    def add(x,ct,ty,tgt=None,mm=False):
        b=x.tobytes(); o=sum(map(len,bufs)); bufs.append(b+b'\0'*(-len(b)%4)); views.append(dict(buffer=0,byteOffset=o,byteLength=len(b),**({'target':tgt} if tgt else {}))); acc.append(dict(bufferView=len(views)-1,componentType=ct,count=len(x),type=ty,**({'min':x.min(0).tolist(),'max':x.max(0).tolist()} if mm else {}))); return len(acc)-1
    at=dict(POSITION=add(V.astype('<f4'),5126,'VEC3',34962,True),NORMAL=add(VN.astype('<f4'),5126,'VEC3',34962),TEXCOORD_0=add(uv.astype('<f4'),5126,'VEC2',34962),JOINTS_0=add(r['o'].astype('u1'),5121,'VEC4',34962),WEIGHTS_0=add(r['w'].astype('<f4'),5126,'VEC4',34962)); ii=add(F.astype('<u4').ravel(),5125,'SCALAR',34963)
    M=np.tile(np.eye(4,dtype='<f4'),(18,1,1)); M[:,3,:3]=-H; im=add(M,5126,'MAT4'); js=dict(asset=dict(version='2.0'),scene=0,scenes=[dict(nodes=[0,1])],nodes=[dict(mesh=0,skin=0,name=s),dict(name='rig',children=list(range(2,20)))]+[dict(name=b,translation=[float(x) for x in h_]) for b,h_ in zip(BN,H)],skins=[dict(joints=list(range(2,20)),inverseBindMatrices=im)],meshes=[dict(primitives=[dict(attributes=at,indices=ii)])],buffers=[dict(byteLength=sum(map(len,bufs)))],bufferViews=views,accessors=acc)
    j=json.dumps(js).encode(); j+=b' '*(-len(j)%4); bb=b''.join(bufs); open(f'/tmp/out/{s}.glb','wb').write(struct.pack('<4sII',b'glTF',2,28+len(j)+len(bb))+struct.pack('<I4s',len(j),b'JSON')+j+struct.pack('<I4s',len(bb),b'BIN\0')+bb)
    print(s,'gloed %.3f verf %.3f'%(gk.mean(),pk.mean()),'lum %.3f'%L.mean(),flush=True)
if __name__=='__main__':
    for s in sys.argv[1:]: fin(s)
