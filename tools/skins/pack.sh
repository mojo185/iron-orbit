K=/tmp/ktx/KTX-Software-4.4.0-Linux-x86_64; export LD_LIBRARY_PATH=$K/lib; n=$1
$K/bin/toktx --t2 --encode etc1s --clevel 3 --qlevel 200 --genmipmap /tmp/pk_out/${n}_a.ktx2 /tmp/out/${n}_a.png
[ -f /tmp/out/${n}_b.png ] && $K/bin/toktx --t2 --encode uastc --uastc_quality 1 --uastc_rdo_l 2.2 --uastc_rdo_d 8192 --zcmp 19 --genmipmap --assign_oetf linear /tmp/pk_out/${n}_b.ktx2 /tmp/out/${n}_b.png
cp /tmp/out/$n.json /tmp/pk_out/ 2>/dev/null; true
