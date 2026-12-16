# Draws header.svg and search.svg for the App Store creative assets.
# Run it in a folder that also holds 02-route-map.png and 04-team-chat.png from
# ../screenshots/iphone-1290x2796, then: rsvg-convert -w 3840 search.svg -o search.png
import math, random
PAW='<g id="paw"><ellipse cx="0" cy="6" rx="9" ry="7.5"/><circle cx="-12" cy="-3" r="4"/><circle cx="-5" cy="-11" r="4.4"/><circle cx="5" cy="-11" r="4.4"/><circle cx="12" cy="-3" r="4"/></g>'
FONT='font-family="Helvetica Neue, Helvetica, Arial, sans-serif"'
def defs():
    return f'''<defs>
<linearGradient id="bg" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#073b37"/><stop offset=".55" stop-color="#0f766e"/><stop offset="1" stop-color="#17a394"/></linearGradient>
<radialGradient id="glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#5eead4" stop-opacity=".30"/><stop offset="1" stop-color="#5eead4" stop-opacity="0"/></radialGradient>
<filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="16"/></filter>
<filter id="drop" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="40"/></filter>
{PAW}</defs>'''
def bez(p0,p1,p2,p3,t):
    u=1-t
    return (u**3*p0[0]+3*u*u*t*p1[0]+3*u*t*t*p2[0]+t**3*p3[0], u**3*p0[1]+3*u*u*t*p1[1]+3*u*t*t*p2[1]+t**3*p3[1])
def backdrop(W,H,seed):
    random.seed(seed); o=[f'<rect width="{W}" height="{H}" fill="url(#bg)"/>']
    for (fx,fy,rx,ry,rot,fill,op) in [(.13,.2,.25,.24,-18,'#fff',.045),(.82,.78,.29,.27,-12,'#fff',.04),(.48,.98,.32,.18,6,'#042f2c',.30),(.9,.1,.21,.18,20,'#042f2c',.20),(.06,.78,.17,.17,30,'#042f2c',.22)]:
        o.append(f'<ellipse cx="{fx*W:.0f}" cy="{fy*H:.0f}" rx="{rx*W:.0f}" ry="{ry*H:.0f}" transform="rotate({rot} {fx*W:.0f} {fy*H:.0f})" fill="{fill}" opacity="{op}"/>')
    for i in range(7):
        y0=random.uniform(0,H); a=[random.uniform(-.18,.18)*H for _ in range(3)]
        o.append(f'<path d="M -50 {y0:.0f} C {W*.25:.0f} {y0+a[0]:.0f}, {W*.5:.0f} {y0+a[1]:.0f}, {W*.75:.0f} {y0+a[2]:.0f} S {W:.0f} {y0:.0f}, {W+50} {y0+a[0]:.0f}" fill="none" stroke="#fff" stroke-opacity=".06" stroke-width="12"/>')
    for i in range(6):
        x0=random.uniform(0,W); a=[random.uniform(-.08,.08)*W for _ in range(3)]
        o.append(f'<path d="M {x0:.0f} -50 C {x0+a[0]:.0f} {H*.3:.0f}, {x0+a[1]:.0f} {H*.6:.0f}, {x0+a[2]:.0f} {H+50}" fill="none" stroke="#fff" stroke-opacity=".05" stroke-width="12"/>')
    for _ in range(22):
        o.append(f'<circle cx="{random.uniform(0,W):.0f}" cy="{random.uniform(0,H):.0f}" r="{random.choice([9,11,14])}" fill="#fff" opacity=".13"/>')
    return o
def route(segs,pins,pawts,w=1.0):
    d=f"M {segs[0][0][0]:.0f} {segs[0][0][1]:.0f} "+"".join(f"C {s[1][0]:.0f} {s[1][1]:.0f}, {s[2][0]:.0f} {s[2][1]:.0f}, {s[3][0]:.0f} {s[3][1]:.0f} " for s in segs)
    o=[f'<path d="{d}" fill="none" stroke="#042f2c" stroke-opacity=".35" stroke-width="{56*w:.0f}" stroke-linecap="round"/>',
       f'<path d="{d}" fill="none" stroke="#99f6e4" stroke-opacity=".55" stroke-width="{26*w:.0f}" stroke-linecap="round"/>',
       f'<path d="{d}" fill="none" stroke="#fff" stroke-opacity=".9" stroke-width="{7*w:.0f}" stroke-linecap="round" stroke-dasharray="{30*w:.0f} {40*w:.0f}"/>']
    for i,(si,t) in enumerate(pawts):
        x,y=bez(*segs[si],t); x2,y2=bez(*segs[si],min(t+.01,1)); ang=math.degrees(math.atan2(y2-y,x2-x))+90
        nx,ny=-(y2-y),(x2-x); n=math.hypot(nx,ny) or 1; side=1 if i%2 else -1
        o.append(f'<use href="#paw" fill="#99f6e4" opacity=".6" transform="translate({x+nx/n*side*62*w:.0f} {y+ny/n*side*62*w:.0f}) rotate({ang:.0f}) scale({2.7*w})"/>')
    for (si,t,label,fill,ring) in pins:
        x,y=bez(*segs[si],t); r=52*w
        o.append(f'<circle cx="{x:.0f}" cy="{y+10:.0f}" r="{r+8:.0f}" fill="#042f2c" opacity=".4" filter="url(#soft)"/>')
        o.append(f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{r:.0f}" fill="{fill}" stroke="{ring}" stroke-width="{11*w:.0f}"/>')
        o.append(f'<text x="{x:.0f}" y="{y+r*.36:.0f}" {FONT} font-weight="700" font-size="{r*1.05:.0f}" fill="#fff" text-anchor="middle">{label}</text>')
    return o
def phone(img,x,y,w,rot=0,op=1):
    h=w*2796/1290; b=w*.035; R=w*.16
    cxp,cyp=x+w/2,y+h/2; cid=f"c{abs(hash((img,x,y)))%99999}"
    return [f'<g transform="rotate({rot} {cxp:.0f} {cyp:.0f})" opacity="{op}">',
      f'<rect x="{x-b+20:.0f}" y="{y-b+50:.0f}" width="{w+2*b:.0f}" height="{h+2*b:.0f}" rx="{R+b:.0f}" fill="#021f1d" opacity=".55" filter="url(#drop)"/>',
      f'<rect x="{x-b:.0f}" y="{y-b:.0f}" width="{w+2*b:.0f}" height="{h+2*b:.0f}" rx="{R+b:.0f}" fill="#0b1220"/>',
      f'<rect x="{x-b:.0f}" y="{y-b:.0f}" width="{w+2*b:.0f}" height="{h+2*b:.0f}" rx="{R+b:.0f}" fill="none" stroke="#475569" stroke-width="{w*.006:.1f}"/>',
      f'<clipPath id="{cid}"><rect x="{x:.0f}" y="{y:.0f}" width="{w:.0f}" height="{h:.0f}" rx="{R:.0f}"/></clipPath>',
      f'<image href="{img}" x="{x:.0f}" y="{y:.0f}" width="{w:.0f}" height="{h:.0f}" clip-path="url(#{cid})" preserveAspectRatio="none"/>',
      f'<rect x="{cxp-w*.145:.0f}" y="{y+w*.028:.0f}" width="{w*.29:.0f}" height="{w*.085:.0f}" rx="{w*.0425:.0f}" fill="#000"/>','</g>']
def icon(x,y,s):
    k=s/100
    o=[f'<g transform="translate({x:.0f} {y:.0f}) scale({k})"><rect width="100" height="100" rx="22" fill="#0d6b63" stroke="#5eead4" stroke-opacity=".5" stroke-width="1.5"/>',
       '<use href="#paw" fill="#fbbf24" transform="translate(24 74) rotate(80) scale(0.8)"/>']
    for (px,py,r) in [(44,72,70),(57,61,40),(63,46,15)]: o.append(f'<use href="#paw" fill="#99f6e4" transform="translate({px} {py}) rotate({r}) scale(0.36)"/>')
    o.append('<use href="#paw" fill="#fff" transform="translate(72 25) rotate(20) scale(0.95)"/></g>'); return o
def svg(W,H,body,name):
    open(name,'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 {W} {H}" width="{W}" height="{H}">'+defs()+'\n'.join(body)+'</svg>')

# ---------- Search results 3840x2560; safe area 2168x1030 centred = x 836..3004, y 765..1795
W,H=3840,2560; o=backdrop(W,H,3)
o.append(f'<circle cx="2560" cy="1280" r="1250" fill="url(#glow)"/>')
segs=[((-100,2330),(500,2380),(900,2050),(1500,2080)),((1500,2080),(1800,2095),(1950,2200),(2200,2260))]
o+=route(segs,[(0,.22,'1','#1e293b','#fbbf24'),(0,.78,'2','#1e293b','#fbbf24')],[(0,.05),(0,.11),(0,.36),(0,.44),(0,.52),(0,.60),(1,.1),(1,.3)],.9)
o+=phone('04-team-chat.png',3090,620,700,7)
o+=phone('02-route-map.png',2170,330,860,-3)
tx=880
o+=icon(tx,800,120)
o.append(f'<text x="{tx+150}" y="892" {FONT} font-weight="700" font-size="92" fill="#fff">PetXport</text>')
for i,line in enumerate(["Relay rescue pets","to safety, one leg","at a time."]):
    o.append(f'<text x="{tx}" y="{1120+i*172}" {FONT} font-weight="800" font-size="140" letter-spacing="-3" fill="#fff">{line}</text>')
o.append(f'<text x="{tx}" y="1640" {FONT} font-weight="500" font-size="62" fill="#ccfbf1">For animal rescues and volunteer drivers</text>')
svg(W,H,o,'search.svg')

# ---------- Header 3840x1646; safe area 1646x661 centred = x 1097..2743, y 492..1154
W,H=3840,1646; o=backdrop(W,H,5)
o.append(f'<ellipse cx="1920" cy="823" rx="1500" ry="760" fill="url(#glow)"/>')
segs=[((-100,1500),(500,1560),(900,1280),(1500,1330)),((1500,1330),(2100,1380),(2500,1420),(3000,1250)),((3000,1250),(3350,1130),(3500,700),(3940,560))]
o+=route(segs,[(0,.3,'1','#1e293b','#fbbf24'),(0,.85,'2','#1e293b','#fbbf24'),(1,.6,'3','#1e293b','#fbbf24'),(2,.15,'4','#1e293b','#fbbf24')],
         [(0,.06),(0,.13),(0,.45),(0,.55),(0,.65),(1,.12),(1,.22),(1,.32),(1,.42),(1,.78),(1,.88),(2,.35),(2,.47),(2,.59),(2,.71),(2,.83)],.85)
o.append(f'<use href="#paw" fill="#fbbf24" opacity=".95" transform="translate(250 1220) rotate(70) scale(13)"/>')
o.append(f'<use href="#paw" fill="#fff" opacity=".95" transform="translate(3560 330) rotate(25) scale(15)"/>')
cx=1920
bw=120+30+470
o+=icon(cx-bw/2,520,120)
o.append(f'<text x="{cx-bw/2+150:.0f}" y="612" {FONT} font-weight="700" font-size="100" fill="#fff">PetXport</text>')
o.append(f'<text x="{cx}" y="840" {FONT} font-weight="800" font-size="150" letter-spacing="-3" fill="#fff" text-anchor="middle">Every leg gets them</text>')
o.append(f'<text x="{cx}" y="1010" {FONT} font-weight="800" font-size="150" letter-spacing="-3" fill="#fff" text-anchor="middle">closer to home.</text>')
o.append(f'<text x="{cx}" y="1120" {FONT} font-weight="500" font-size="58" fill="#ccfbf1" text-anchor="middle">Volunteer drivers relaying rescue pets to safety</text>')
svg(W,H,o,'header.svg')

# ---------- Google Play feature graphic, drawn at 3840x1875 and rendered to 1024x500:
#   rsvg-convert -w 1024 -h 500 feature.svg -o feature-1024x500.png
# Needs and-route-map.png and and-team-chat.png: 02-route-map.png and 04-team-chat.png from
# ../screenshots/android-phone-1440x2880.
def aphone(img,x,y,w,rot=0):
    h=w*2; b=w*.035; R=w*.11
    cxp,cyp=x+w/2,y+h/2; cid=f"a{abs(hash((img,x,y)))%99999}"
    return [f'<g transform="rotate({rot} {cxp:.0f} {cyp:.0f})">',
      f'<rect x="{x-b+20:.0f}" y="{y-b+50:.0f}" width="{w+2*b:.0f}" height="{h+2*b:.0f}" rx="{R+b:.0f}" fill="#021f1d" opacity=".55" filter="url(#drop)"/>',
      f'<rect x="{x-b:.0f}" y="{y-b:.0f}" width="{w+2*b:.0f}" height="{h+2*b:.0f}" rx="{R+b:.0f}" fill="#0b1220" stroke="#475569" stroke-width="{w*.006:.1f}"/>',
      f'<clipPath id="{cid}"><rect x="{x:.0f}" y="{y:.0f}" width="{w:.0f}" height="{h:.0f}" rx="{R:.0f}"/></clipPath>',
      f'<image href="{img}" x="{x:.0f}" y="{y:.0f}" width="{w:.0f}" height="{h:.0f}" clip-path="url(#{cid})" preserveAspectRatio="none"/>',
      f'<circle cx="{cxp:.0f}" cy="{y+w*.05:.0f}" r="{w*.022:.0f}" fill="#000"/>','</g>']
W,H=3840,1875; o=backdrop(W,H,7)
o.append(f'<circle cx="2900" cy="940" r="1100" fill="url(#glow)"/>')
segs=[((-100,1690),(500,1760),(1000,1500),(1600,1560)),((1600,1560),(1900,1590),(2100,1680),(2400,1720))]
o+=route(segs,[(0,.2,'1','#1e293b','#fbbf24'),(0,.62,'2','#1e293b','#fbbf24')],[(0,.05),(0,.11),(0,.34),(0,.42),(0,.50),(0,.78),(0,.88),(1,.15)],.9)
o+=aphone('and-team-chat.png',3180,420,640,7)
o+=aphone('and-route-map.png',2360,210,760,-3)
tx=250
o+=icon(tx,300,150)
o.append(f'<text x="{tx+190}" y="415" {FONT} font-weight="700" font-size="116" fill="#fff">PetXport</text>')
for i,line in enumerate(["Relay rescue pets","to safety, one leg","at a time."]):
    o.append(f'<text x="{tx}" y="{720+i*220}" {FONT} font-weight="800" font-size="186" letter-spacing="-4" fill="#fff">{line}</text>')
o.append(f'<text x="{tx}" y="1370" {FONT} font-weight="500" font-size="84" fill="#ccfbf1">For animal rescues and volunteer drivers</text>')
svg(W,H,o,'feature.svg')
