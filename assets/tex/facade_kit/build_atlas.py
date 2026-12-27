# Shop-sign / detail atlas 4096x2048 RGBA → atlas.webp. All business names are invented and generic.
# 48 fascia signs 640x160 (4 cols), 24 blade signs 192x576 (8 cols from x=2560), 10 posters 256x128 (y=1920), 6 cells 256x320 (x=2560,y=1728): bush, bougainvillea, hanging fern, laundry, AC front, meters
import random,math,os
from PIL import Image,ImageDraw,ImageFont,ImageFilter
G='/usr/share/fonts/truetype/google-fonts/';import glob
def ff(*n):
    for q in n:
        r=glob.glob(f'/usr/share/fonts/**/{q}',recursive=True)
        if r:return r[0]
AN=ff('Anton*.ttf');MO=ff('Montserrat-*Bold*.ttf','Montserrat*.ttf');IN=ff('InterDisplay-Black.otf');IB=ff('Inter-Bold.otf');LO=ff('Lora-Variable.ttf');KO=ff('NotoSansCJK-Black.ttc')
R=random.Random(11);A=Image.new('RGBA',(4096,2048),(128,128,128,255))
def font(p,s,w=None):
    f=ImageFont.truetype(p,s)
    try:
        if w:f.set_variation_by_axes([w])
    except Exception:pass
    return f
def fit(d,t,p,w,h,wt=None):
    s=int(h*1.25)
    while s>8:
        f=font(p,s,wt);b=d.textbbox((0,0),t,font=f)
        if b[2]-b[0]<=w and b[3]-b[1]<=h:return f,b
        s-=2
    return f,b
def text(d,t,p,box,fill,wt=800,al='c',st=0,sf=None):
    x0,y0,x1,y1=box;f,b=fit(d,t,p,x1-x0,y1-y0,wt);w,h=b[2]-b[0],b[3]-b[1];x=x0 if al=='l' else (x0+x1-w)/2
    d.text((x-b[0],(y0+y1-h)/2-b[1]),t,font=f,fill=fill,stroke_width=st,stroke_fill=sf)
def grad(w,h,a,b):
    g=Image.linear_gradient('L').resize((w,h));return Image.composite(Image.new('RGB',(w,h),b),Image.new('RGB',(w,h),a),g)
def hexc(s):return tuple(int(s[i:i+2],16) for i in(1,3,5))
def dk(c,k):return tuple(int(max(0,min(255,v*k))) for v in c)
def grime(im,k=1):
    w,h=im.size;m=Image.new('L',(w//4,h//4),0);d=ImageDraw.Draw(m)
    for _ in range(int(16*k)):
        x=R.random()*w/4;d.line([(x,0),(x+R.uniform(-1,1),R.uniform(.3,1)*h/4)],fill=int(R.uniform(8,34)),width=R.choice([1,1,2,4]))
    m=m.filter(ImageFilter.GaussianBlur(1)).resize((w,h),Image.BICUBIC);im.paste(Image.new('RGB',(w,h),(74,62,46)),(0,0),m);return im
PH=lambda:f'0900 000 {R.randint(100,199)}'
# main, sub, services, bg, fg, accent, icon
OLD=[('PHỞ BÒ','HƯƠNG QUÊ','Tái · Nạm · Gầu · Gân','#b3201c','#fff3c4','#ffd23a','bowl'),('CÀ PHÊ','GÓC PHỐ','Cà phê sữa đá · Sinh tố','#33211a','#f3dcae','#c98b3a','cup'),('TẠP HÓA','CÔ TƯ','Bia · Nước ngọt · Gạo · Gas','#1b62ad','#ffffff','#ffe23c','box'),('NHÀ THUỐC','AN BÌNH','Thuốc tây · Dụng cụ y khoa','#ffffff','#0a8f4a','#0a8f4a','cross'),
('SỬA XE','THÀNH ĐẠT','Vá ép · Thay nhớt · Rửa xe','#f2c316','#151515','#c11','gear'),('CƠM TẤM','BÀ NĂM','Sườn · Bì · Chả · Trứng','#d8481c','#fff6d6','#ffe03c','bowl'),('HỚT TÓC','HOÀNG NAM','Cắt · Gội · Uốn · Nhuộm','#142a45','#ffffff','#e23','sc'),('BÁNH MÌ','SÁU HIỀN','Thịt · Chả · Ốp la · Xíu mại','#f4c81f','#b31a16','#b31a16','bowl'),
('BÚN BÒ HUẾ','MỆ GÁI','Bún giò · Chả cua','#8e1717','#ffe08a','#fff','bowl'),('ĐIỆN THOẠI','MINH KHÔI','Mua bán · Sửa chữa · Sim số','#0d4fb2','#ffffff','#ffd91f','ph'),('THỜI TRANG','THU TRANG','Quần áo nữ · Đầm · Váy','#f7f1ee','#c3285f','#c3285f','box'),('RỬA XE','HAI LÚA','Xe máy · Ô tô · Thay nhớt','#0a7cc0','#fff200','#fff','gear'),
('TRÀ SỮA','MÂY HỒNG','Trà trái cây · Kem cheese','#f6c3d4','#8a2350','#fff','cup'),('HỦ TIẾU','DÌ BA','Nam Vang · Bò kho · Mì','#c4271f','#ffffff','#ffd23a','bowl'),('NHA KHOA','NỤ CƯỜI','Niềng răng · Tẩy trắng · Implant','#eef7fc','#0a6fa5','#19a0d8','cross'),('PHOTOCOPY','SINH VIÊN','In màu · Đóng cuốn · Scan','#ffd400','#101010','#d11','box'),
('KARAOKE','SAO ĐÊM','Phòng lạnh · Âm thanh chuẩn','#250d45','#ff6ad5','#5fe3ff','star'),('VẬT LIỆU XÂY DỰNG','PHƯỚC LỘC','Cát · Đá · Xi măng · Gạch','#22492a','#ffe45c','#fff','box'),('TIỆM VÀNG','KIM PHÁT','Mua bán vàng · Cầm đồ','#a3110f','#ffd75a','#ffd75a','star'),('GIẶT ỦI','SẠCH THƠM','Giặt sấy · Giao tận nơi','#e6f3fd','#1658a8','#19a0d8','box'),
('QUÁN NHẬU','BỜ KÈ','Lẩu · Nướng · Hải sản','#0c5a3b','#ffe169','#fff','bowl'),('NHÀ NGHỈ','HOA MAI','Máy lạnh · Wifi · Theo giờ','#1a2438','#ffd98a','#fff','star'),('MẮT KÍNH','ÁNH SÁNG','Đo mắt miễn phí','#ffffff','#c81e1e','#c81e1e','cross'),('CHÁO LÒNG','CÔ ÚT','Bánh canh · Hột vịt lộn','#dd5a12','#ffffff','#ffe03c','bowl'),
('HOA TƯƠI','VƯỜN NHỎ','Cưới hỏi · Khai trương','#f3faed','#2f7a35','#d6336c','star'),('LẨU DÊ','ĐỒI CỎ','Dê nướng · Lẩu · Cà ri','#7a1212','#ffd34d','#fff','bowl'),('ĐIỆN NƯỚC','HÒA BÌNH','Máy bơm · Ống nhựa · Đèn','#134b8f','#ffef4a','#fff','gear'),('VĂN PHÒNG PHẨM','TUỔI THƠ','Sách vở · Đồ chơi','#e2361f','#ffffff','#ffe03c','box'),
('GẠO SẠCH','ĐỒNG XANH','Gạo các loại · Giao nhanh','#2b8a3e','#ffffff','#ffe03c','box'),('ỐC ĐÊM','DÌ BẢY','Ốc · Sò · Nghêu · Hàu','#0f3c63','#ffd34d','#fff','bowl'),('XE MÁY','TÂN TIẾN','Mua bán xe cũ mới','#c01818','#ffffff','#ffe03c','gear'),('CỬA NHÔM KÍNH','ĐỨC THỊNH','Cửa cuốn · Inox · Mái tôn','#20518c','#ffffff','#ffd91f','box')]
NEW=[('NHÀ HÀNG HÀN QUỐC','한식당 서울집','Korean BBQ','#1d1a19','#f4e7cf','#e0452a','ko'),('미용실','HAIR SALON HANA','cut · perm · color','#f4f1ec','#2a2a2a','#c79a4b','ko'),('Boulangerie Lune','','bakery & coffee','#2e4a42','#f2e7d3','#e0b56b','se'),('Vườn Trên Đồi','','coffee · tea · brunch','#6e1f22','#f7ecdf','#e0b56b','se'),
('Green Leaf Dental','NHA KHOA LÁ XANH','','#ffffff','#1b8f6a','#1b8f6a','sa'),('SAKURA SUSHI','さくら寿司','','#101216','#ffffff','#e64a5e','ko'),('BẤT ĐỘNG SẢN PHÚ NAM','부동산 · Real Estate','Cho thuê · Mua bán','#0a3c7a','#ffffff','#ffc93c','sa'),('Little Oak Kindergarten','MẦM NON SỒI NHỎ','','#f7d446','#21508f','#e4572e','sa'),
('NGÂN HÀNG ĐẠI NAM','DAI NAM BANK','ATM 24/7','#00573d','#ffffff','#f2b01e','sa'),('Mini Mart 24h','한국식품','','#e4432b','#ffffff','#ffe14d','sa'),('SERENE SPA','massage · nails','','#d9cdb9','#574633','#8a6a45','se'),('PET HOUSE','Thú y · Grooming','','#2aa7a0','#ffffff','#ffe14d','sa'),
('NHÀ THUỐC NAM KHANG','PHARMACY · 약국','','#ffffff','#0b7ec1','#18a558','sa'),('Trattoria Verde','','pizza · pasta · wine','#1f3327','#f3ead6','#c7372f','se'),('ANH NGỮ SAO MAI','English Center','','#173f8a','#ffffff','#ff9f1c','sa'),('FITNESS ONE','gym · yoga · pilates','','#15161a','#f6e02c','#f6e02c','an')]
def icon(d,k,x,y,r,c,b):
    d.ellipse([x-r,y-r,x+r,y+r],fill=c)
    if k=='bowl':d.pieslice([x-r*.6,y-r*.6,x+r*.6,y+r*.62],0,180,fill=b);[d.arc([x-r*.4+i*r*.3,y-r*.62,x-r*.15+i*r*.3,y-r*.1],90,270,fill=b,width=4) for i in range(3)]
    elif k=='cup':d.polygon([(x-r*.42,y-r*.4),(x+r*.42,y-r*.4),(x+r*.28,y+r*.55),(x-r*.28,y+r*.55)],fill=b);d.line([(x,y-r*.4),(x+r*.25,y-r*.8)],fill=b,width=5)
    elif k=='cross':d.rectangle([x-r*.2,y-r*.6,x+r*.2,y+r*.6],fill=b);d.rectangle([x-r*.6,y-r*.2,x+r*.6,y+r*.2],fill=b)
    elif k=='gear':
        for i in range(8):a=i*math.pi/4;d.line([(x,y),(x+math.cos(a)*r*.72,y+math.sin(a)*r*.72)],fill=b,width=int(r*.24))
        d.ellipse([x-r*.45,y-r*.45,x+r*.45,y+r*.45],fill=b);d.ellipse([x-r*.2,y-r*.2,x+r*.2,y+r*.2],fill=c)
    elif k=='star':d.polygon([(x+math.cos(-math.pi/2+i*math.pi/5)*r*(.3 if i&1 else .72),y+math.sin(-math.pi/2+i*math.pi/5)*r*(.3 if i&1 else .72)) for i in range(10)],fill=b)
    elif k=='ph':d.rounded_rectangle([x-r*.32,y-r*.62,x+r*.32,y+r*.62],6,fill=b);d.rectangle([x-r*.24,y-r*.46,x+r*.24,y+r*.36],fill=c)
    elif k=='sc':d.line([(x-r*.45,y-r*.5),(x+r*.35,y+r*.4)],fill=b,width=7);d.line([(x+r*.45,y-r*.5),(x-r*.35,y+r*.4)],fill=b,width=7);[d.ellipse([x+s*r*.42-r*.2,y+r*.3,x+s*r*.42+r*.2,y+r*.7],outline=b,width=5) for s in(-1,1)]
    else:d.rectangle([x-r*.5,y-r*.25,x+r*.5,y+r*.5],fill=b);d.polygon([(x-r*.62,y-r*.25),(x+r*.62,y-r*.25),(x+r*.4,y-r*.6),(x-r*.4,y-r*.6)],fill=b)
W,Hh=640,160
for i,s in enumerate(OLD+NEW):
    m,n,sv,bg,fg,ac,k=s;bg,fg,ac=hexc(bg),hexc(fg),hexc(ac if len(ac)==7 else '#'+''.join(c*2 for c in ac[1:]));im=grad(W,Hh,dk(bg,1.08),dk(bg,.86));d=ImageDraw.Draw(im);t=i%5
    if i<32:
        P=[AN,MO,IN][i%3];lum=sum(bg)/3
        if t==0: # logo left, big word, strip with phone
            icon(d,k,76,72,56,ac,bg);text(d,m,P,(150,8,626,76),fg,900,st=3 if lum<150 else 0,sf=dk(bg,.45));text(d,n,P,(150,82,626,120),ac if ac!=bg else fg,800);d.rectangle([0,128,W,160],fill=ac);text(d,sv+'   ĐT: '+PH(),IB,(10,132,630,156),bg if sum(ac)>sum(bg) or lum<150 else (255,255,255))
        elif t==1: # two tone
            d.rectangle([0,0,W,52],fill=ac);text(d,n,P,(20,6,620,46),bg if ac!=fg else (255,255,255),800);text(d,m,P,(16,58,624,126),fg,900);text(d,f'ĐC: {R.randint(12,480)} – ĐT: {PH()}',IB,(40,132,600,154),fg)
        elif t==2: # photo panel right
            g=grad(170,Hh,dk(ac,1.1),dk(ac,.55));im.paste(g,(470,0));
            for _ in range(26):x,y,r=R.randint(480,630),R.randint(20,150),R.randint(8,26);c=dk((210,150,90),R.uniform(.5,1.2));d.ellipse([x-r,y-r*.7,x+r,y+r*.7],fill=c)
            text(d,m,P,(14,10,458,88),fg,900,st=2,sf=dk(bg,.5));text(d,n,P,(14,92,458,126),ac if abs(sum(ac)-sum(bg))>150 else fg,800);text(d,sv,IB,(14,131,458,154),fg)
        elif t==3: # one line, border
            d.rectangle([5,5,W-6,Hh-6],outline=ac,width=5);text(d,m+' '+n if len(m+n)<18 else m,P,(26,16,614,98),fg,900);text(d,(sv if len(m+n)<18 else n+' – '+sv),IB,(26,108,614,142),ac if abs(sum(ac)-sum(bg))>150 else fg)
        else:
            icon(d,k,74,80,58,fg,bg);icon(d,k,W-74,80,58,fg,bg);text(d,m,P,(146,10,494,92),fg,900);text(d,n+' · '+PH(),IB,(146,102,494,146),fg)
        grime(im,1.2)
    else:
        P={'ko':KO,'se':LO,'sa':MO,'an':AN}[k];kr=any(ord(c)>0x3000 for c in m+n);f2=KO if any(ord(c)>0x3000 for c in n) else (IB if k!='se' else LO)
        if k=='sa' or k=='an':
            d.rectangle([0,Hh-14,W,Hh],fill=ac);d.rounded_rectangle([22,30,112,120],18,fill=ac);d.ellipse([44,52,90,98],fill=bg);text(d,m,KO if any(ord(c)>0x3000 for c in m) else P,(132,22,620,88 if n else 120),fg,800,'l')
            if n:text(d,n,f2,(132,96,620,132),fg,600,'l')
        else:
            text(d,m,P if P!=LO else LO,(40,26,600,96 if (n or sv) else 130),fg,700)
            if n:text(d,n,f2,(80,104,560,136),ac,600)
            elif sv:text(d,sv,LO,(120,106,520,136),ac,500)
        grime(im,.3)
    A.paste(im,((i%4)*W,i//4*Hh))
V=[('PHỞ','#b3201c','#fff3c4'),('CÀ PHÊ','#33211a','#f3dcae'),('NHÀ NGHỈ','#14284a','#ffd98a'),('NHÀ THUỐC','#0b8a4a','#ffffff'),('KARAOKE','#2b0f4f','#ff7ad8'),('HỚT TÓC','#17324f','#ffffff'),('NHA KHOA','#eef7fc','#0a6fa5'),('BIDA','#0d5c3f','#ffffff'),('CƠM','#d8481c','#fff6d6'),('ỐC','#0f3c63','#ffd34d'),('LẨU','#7a1212','#ffd34d'),('CHO THUÊ','#ffd400','#b01b17'),('TIN HỌC','#0e4fb0','#ffffff'),('CẦM ĐỒ','#a3110f','#ffd75a'),('BÚN','#c4271f','#ffffff'),('GAME','#15161a','#3cf2ff'),
('HAIR','#f4f1ec','#2a2a2a'),('한식','#1d1a19','#f4e7cf'),('CAFE','#2e4a42','#f2e7d3'),('DENTAL','#ffffff','#1b8f6a'),('寿司','#101216','#ffffff'),('SPA','#d9cdb9','#574633'),('ATM','#00573d','#ffffff'),('GYM','#15161a','#f6e02c')]
for i,(t,bg,fg) in enumerate(V):
    bg,fg=hexc(bg),hexc(fg);im=grad(192,576,dk(bg,1.1),dk(bg,.88));d=ImageDraw.Draw(im);d.rectangle([5,5,186,570],outline=fg,width=5);P=KO if ord(t[0])>0x3000 else [AN,IN,MO][i%3]
    if len(t)<=5:
        h=(540-(60 if i<16 else 0))/len(t)
        for k,c in enumerate(t):text(d,c,P,(30,20+h*k+8,162,20+h*(k+1)-8),fg,900)
        if i<16:text(d,PH(),IB,(18,520,174,552),fg)
    elif ' ' in t:
        for k,w in enumerate(t.split()):text(d,w,P,(18,40+k*170,174,180+k*170),fg,900)
        d.rectangle([5,440,186,570],fill=fg);text(d,PH(),IB,(18,470,174,540),bg)
    else:
        q=Image.new('RGB',(540,160),dk(bg,.98));text(ImageDraw.Draw(q),t,P,(10,14,530,146),fg,900);im.paste(q.rotate(90,expand=True),(16,18))
    A.paste(grime(im,.8 if i<16 else .3),(2560+i%8*192,i//8*576))
PO=[('THỰC ĐƠN','#f6efd9','#b3261e'),('KHUYẾN MÃI -30%','#ffdc1a','#c11515'),('CHO THUÊ NHÀ','#ffffff','#c11515'),('MỞ CỬA 7H–22H','#1b62ad','#ffffff'),('WIFI FREE','#0c5a3b','#ffffff'),('TUYỂN NHÂN VIÊN','#ffffff','#1b62ad'),('NƯỚC MÍA 12K','#2b8a3e','#fff27a'),('GIỮ XE MIỄN PHÍ','#ffffff','#1b62ad'),('KEM · CHÈ · SINH TỐ','#f6c3d4','#8a2350'),('GAS – GẠO – NƯỚC','#d8481c','#ffffff')]
for i,(t,bg,fg) in enumerate(PO):
    im=Image.new('RGB',(256,128),hexc(bg));d=ImageDraw.Draw(im);text(d,t,AN if i&1 else IB,(12,10,244,64),hexc(fg),800)
    for k in range(4):d.rectangle([16,74+k*12,16+R.randint(90,222),80+k*12],fill=dk(hexc(fg),.9))
    A.paste(grime(im,.6),(i*256,1920))
# alpha cells
def cell(k,f,bgc):
    im=Image.new('RGBA',(512,640),(*bgc,0));f(ImageDraw.Draw(im),512,640);im=im.resize((256,320),Image.LANCZOS)
    a=im.getchannel('A');base=Image.new('RGB',im.size,bgc);base.paste(im.convert('RGB'),(0,0),a);base.putalpha(a);A.paste(base,(2560+k*256,1728))
GR=[(60,92,36),(78,114,46),(96,136,56),(44,72,30),(112,150,66)]
def leaf(d,x,y,l,w,a,c):
    ca,sa=math.cos(a),math.sin(a);d.polygon([(x,y),(x+ca*l*.5-sa*w,y+sa*l*.5+ca*w),(x+ca*l,y+sa*l),(x+ca*l*.5+sa*w,y+sa*l*.5-ca*w)],fill=(*c,255))
def bush(d,w,h,fl=None): # several leaning sprigs, ragged outline
    L=[(R.uniform(.2,.8),R.uniform(.22,.62),R.uniform(.10,.24)) for _ in range(11)]+[(.5,.78,.30),(.32,.82,.2),(.68,.82,.2)]
    for i in range(1900):
        cx,cy,r=R.choice(L);a=R.random()*6.28;q=r*math.sqrt(R.random());x=(cx+math.cos(a)*q)*w;y=(cy+math.sin(a)*q*.8)*h
        if not(8<x<w-8 and 8<y<h):continue
        k=.45+.65*(1-y/h)+R.uniform(-.14,.14);leaf(d,x,y,R.uniform(18,40),R.uniform(3.5,7),R.random()*6.28,dk(R.choice(GR),k))
        if fl and R.random()<.26:rr=R.uniform(5,10);d.ellipse([x-rr,y-rr*.8,x+rr,y+rr*.8],fill=(*dk(R.choice(fl),.7+k*.4),255))
def fern(d,w,h):
    for i in range(210):
        t=R.gauss(.5,.2);x=min(.93,max(.07,t))*w;L=R.uniform(.25,.95)*h*(1.1-1.5*abs(x/w-.5));px,py=x,R.uniform(4,50)+abs(x/w-.5)*110;c=R.choice(GR);dx=R.uniform(-.3,.3)
        for s in range(int(L/13)):
            if 6<px<w-20 and py<h-10:leaf(d,px,py,20,5,1.57+dx*2+R.choice([-.8,.8]),dk(c,1.05-.5*py/h+R.uniform(-.1,.1)))
            px+=dx*13;py+=13
def cloth(d,w,h):
    d.line([(0,30),(w,30)],fill=(170,170,170,255),width=7);x=14;CC=[(206,214,224),(52,78,120),(232,226,210),(160,62,60),(92,124,96),(224,190,96),(238,238,236),(70,70,78)]
    while x<w-70:
        ww=R.randint(66,104);hh=R.randint(230,430);c=R.choice(CC);d.polygon([(x+8,30),(x+ww-8,30),(x+ww,hh),(x+ww*.55,hh+12),(x,hh-6)],fill=(*c,255))
        for k in range(3):q=x+ww*(k+1)/4;d.line([(q,60),(q+R.uniform(-5,5),hh-8)],fill=(*dk(c,.8),255),width=5)
        x+=ww+R.randint(4,16)
def ac(d,w,h):
    d.rectangle([0,0,w,h],fill=(222,220,210,255));d.ellipse([26,130,386,490],fill=(34,36,38,255))
    for r in range(20,180,18):d.ellipse([206-r,310-r,206+r,310+r],outline=(176,176,170,255),width=5)
    for a in range(8):d.line([(206,310),(206+math.cos(a*.785)*176,310+math.sin(a*.785)*176)],fill=(176,176,170,255),width=5)
    for k in range(18):d.rectangle([412,120+k*22,492,130+k*22],fill=(150,148,140,255))
    d.rectangle([0,600,w,h],fill=(150,144,130,255));d.rectangle([30,40,190,74],fill=(70,90,130,255))
def meters(d,w,h):
    d.rectangle([0,0,w,h],fill=(188,186,176,255))
    for j in range(2):
        for i in range(2):x,y=24+i*240,24+j*310;d.rounded_rectangle([x,y,x+212,y+280],20,fill=(134,140,136,255),outline=(90,92,90,255),width=6);d.rectangle([x+34,y+34,x+178,y+140],fill=(28,32,30,255));d.rectangle([x+60,y+62,x+152,y+98],fill=(200,200,190,255));d.rectangle([x+44,y+180,x+168,y+220],fill=(206,190,80,255))
BG=[(212,62,110),(236,100,146),(240,160,196),(196,40,96)]
for k,(f,c) in enumerate([(bush,(66,98,40)),(lambda d,w,h:bush(d,w,h,BG),(120,84,60)),(fern,(70,104,44)),(cloth,(170,170,170)),(ac,(222,220,210)),(meters,(188,186,176))]):cell(k,f,c)
H=os.path.dirname(os.path.abspath(__file__));A.save(H+'/atlas.webp',quality=84,method=5,exact=True);print(os.path.getsize(H+'/atlas.webp')//1024,'KB');A.convert('RGB').resize((1600,800),Image.LANCZOS).save('/tmp/atlas.jpg',quality=88)
