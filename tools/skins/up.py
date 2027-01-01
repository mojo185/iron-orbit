import sys,time,numpy as np,torch,onnxruntime as ort
from PIL import Image
from spandrel import ModelLoader
from boxes import B
k,n=int(sys.argv[1]),int(sys.argv[2]); torch.set_num_threads(2)
m=ModelLoader().load_from_file('/tmp/dl/RealESRGAN_x4plus.pth').eval()
so=ort.SessionOptions(); so.intra_op_num_threads=2
d=ort.InferenceSession('/tmp/dl/depth_anything_v2_vits.onnx',so)
for i,(s,(im,*bs)) in enumerate(B.items()):
    if i%n!=k: continue
    I=Image.open(f'/mnt/project-files/IMG_1000064{im}.jpg').convert('RGB')
    for v,b in zip('fsb',bs):
        t=time.time(); c=I.crop(b); c.save(f'crop/{s}_{v}.png'); x=torch.from_numpy(np.asarray(c).copy()).permute(2,0,1)[None].float()/255
        with torch.inference_mode(): y=m(x)[0].permute(1,2,0).clamp(0,1).numpy()
        u=Image.fromarray((y*255+.5).astype('u1')); u.save(f'up/{s}_{v}.png')
        W,H=u.size; w=round(W*518/H); px=(518-w)//2; q=Image.new('RGB',(518,518),(18,19,23)); q.paste(u.resize((w,518),3),(px,0)); a=(np.asarray(q,'f4')/255-[.485,.456,.406])/[.229,.224,.225]
        o=d.run(None,{d.get_inputs()[0].name:a.transpose(2,0,1)[None].astype('f4')})[0].squeeze()[:,px:px+w]
        np.save(f'dep/{s}_{v}.npy',o); print(s,v,u.size,o.shape,round(time.time()-t,1),flush=True)
