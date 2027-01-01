import numpy as np,onnxruntime as ort,sys,time
from PIL import Image
from boxes import B
so=ort.SessionOptions(); so.intra_op_num_threads=4
m=ort.InferenceSession('/tmp/dl/isnet-general-use.onnx',so)
for s in (sys.argv[1:] or B):
    for v in 'fsb':
        c=Image.open(f'up/{s}_{v}.png'); W,H=c.size; S=max(W,H); q=Image.new('RGB',(S,S),(20,21,25)); q.paste(c,((S-W)//2,0))
        a=(np.asarray(q.resize((1024,1024),3),'f4')/255-.5); o=m.run(None,{m.get_inputs()[0].name:a.transpose(2,0,1)[None]})[0].squeeze()
        o=(o-o.min())/(o.max()-o.min()); M=Image.fromarray((o*255).astype('u1')).resize((S,S),3).crop(((S-W)//2,0,(S-W)//2+W,H)); M.save(f'mask/{s}_{v}.png')
