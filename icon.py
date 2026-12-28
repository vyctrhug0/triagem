from PIL import Image, ImageDraw
import os
S=1728
def draw(bg):
    im=Image.new("RGBA",(S,S),bg); 
    def card(cx,cy,ang,col):
        l=Image.new("RGBA",(S,S),(0,0,0,0)); d=ImageDraw.Draw(l)
        w,h=430,570; d.rounded_rectangle((cx-w/2,cy-h/2,cx+w/2,cy+h/2),60,fill=col)
        im.alpha_composite(l.rotate(ang,center=(cx,cy+300),resample=Image.BICUBIC))
    card(864,880,24,"#E5532D"); card(864,880,-24,"#1F9E86"); card(864,850,0,"#F4B81C")
    return im
for n,px in dict(mdpi=48,hdpi=72,xhdpi=96,xxhdpi=144,xxxhdpi=192).items():
    os.makedirs(f"res/mipmap-{n}",exist_ok=True)
    draw((0,0,0,0)).resize((px*108//48,)*2,Image.LANCZOS).save(f"res/mipmap-{n}/ic_fg.png")
    f=draw("#14211F").crop((288,288,1440,1440)).resize((px,px),Image.LANCZOS); f.save(f"res/mipmap-{n}/ic_launcher.png")
os.makedirs("res/mipmap-anydpi-v26",exist_ok=True)
open("res/mipmap-anydpi-v26/ic_launcher.xml","w").write('<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android"><background android:drawable="@color/ic_bg"/><foreground android:drawable="@mipmap/ic_fg"/></adaptive-icon>\n')
