import sys; from PIL import Image; import numpy as np; from view import shot
O=[]
T=[np.array(x) for x in ([1,.16,.08],[.12,.42,1.])]
for s in sys.argv[2:]:
    d=np.load(f'out/{s}_t.npz'); A=np.asarray(Image.open(f'/tmp/out/{s}_a.png'),'f4')/255; uv=d['uv'];F=d['F']; r=[]
    for tm in (None,0,1):
        X=A[...,:3].copy(); al=A[...,3:]; g=np.clip((al-.72)/.2,0,1); pm=np.clip(1-abs(al-.5)/.3,0,1)*(al<.74)
        if tm is not None: L=(X@np.array([.3,.59,.11]))[...,None]; X=X*(1-pm)+pm*T[tm]*(L*1.5+.06); X=X*(1-g)+g*(T[tm]*.9+.25)
        X=X+g*X
        def col(f,W): q=(uv[F[f]]*W[...,None]).sum(1)*1024-.5; q=np.clip(np.round(q).astype(int),0,1023); return X[q[:,1],q[:,0]]*1.5
        r+=[shot(d['V'],F,col,a) for a in ((.5,) if tm is not None else (0.,))]+([shot(d['V'],F,col,3.5)] if tm==0 else [])
    O.append(np.concatenate(r,1))
n=len(O); rows=[np.concatenate(O[i:i+2]+[np.zeros_like(O[0])]*(2-len(O[i:i+2])),1) for i in range(0,n,2)]; Image.fromarray((np.clip(np.concatenate(rows),0,1)*255).astype('u1')).save(sys.argv[1])
