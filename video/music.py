import numpy as np, wave
SR=48000; DUR=24.0; BEAT=0.5
N=int(SR*DUR); t=np.arange(N)/SR
L=np.zeros(N); R=np.zeros(N)
def env(n,a,d): 
    x=np.arange(n)/SR; return np.minimum(1,x/a)*np.exp(-x/d)
def add(buf,start,sig,g=1.0):
    i=int(start*SR); j=min(N,i+len(sig))
    if i<N: buf[i:j]+=sig[:j-i]*g
def note(f): return 440*2**((f-69)/12)
def saw(f,n,det=0):
    x=np.arange(n)/SR; s=0
    for d in (-det,0,det): s=s+2*((x*f*(1+d))%1)-1
    return s/3
# chords Am F C G (2 bars each = 4s), midi
prog=[[57,60,64,69],[53,57,60,65],[48,55,60,64],[55,59,62,67]]
bass=[45,41,48,43]
def lp(x,a):  # one-pole lowpass
    y=np.zeros_like(x); acc=0
    from scipy.signal import lfilter
    return lfilter([a],[1,a-1],x)
try:
    import scipy
except ImportError:
    pass
# pad
for k in range(6):
    ch=prog[k%4]; st=k*4; n=int(4*SR)
    s=sum(saw(note(m),n,0.004) for m in ch)/4
    e=np.minimum(1,np.arange(n)/SR/1.2)*np.minimum(1,(4-np.arange(n)/SR)/0.6)
    s=lp(s,0.05)*e
    add(L,st,s,0.22); add(R,st,np.roll(s,300),0.22)
# kick from 2.75 (impact) then on beats from 4.5 until 23
def kick():
    n=int(0.45*SR); x=np.arange(n)/SR
    f=45+110*np.exp(-x*30); ph=2*np.pi*np.cumsum(f)/SR
    return np.sin(ph)*np.exp(-x*7)
K=kick()
b=4.5
while b<23.0:
    if not (8.95<b<9.5): add(L,b,K,0.9); add(R,b,K,0.9)
    b+=BEAT
# hats offbeat, claps on 2 & 4 from 9.5
rng=np.random.default_rng(1)
def noise(n,d,hp=True):
    s=rng.standard_normal(n)*np.exp(-np.arange(n)/SR/d)
    if hp: s=s-lp(s,0.3)
    return s
b=4.75
while b<23: 
    h=noise(int(.08*SR),.02); add(L,b,h,0.12); add(R,b,h,0.16); b+=BEAT
b=10.0
while b<23:
    cl=noise(int(.25*SR),.06); add(L,b,cl,0.25); add(R,b,cl,0.25); b+=1.0
# bass 8ths from 4.5
b=4.5
while b<23:
    k=int(b//4)%4; n=int(0.24*SR)
    s=lp(saw(note(bass[k]),n),0.2)*env(n,0.005,0.15)
    add(L,b,s,0.35); add(R,b,s,0.35); b+=0.25
# arpeggio 16ths from 12 to 21
b=12.0; i=0
while b<21:
    ch=prog[int(b//4)%4]; m=ch[[0,1,2,3,2,1][i%6]]+12
    n=int(0.2*SR); x=np.arange(n)/SR
    s=(np.sign(np.sin(2*np.pi*note(m)*x))*0.5+np.sin(2*np.pi*note(m)*2*x)*0.3)*env(n,0.002,0.08)
    s=lp(s,0.25); pan=0.5+0.4*np.sin(i*0.7)
    add(L,b,s,0.16*(1-pan)*2); add(R,b,s,0.16*pan*2); b+=0.125; i+=1
# riser into impact 1.5-2.75 and 8.2-9.5
for a,z in ((1.3,2.75),(8.0,9.5),(17.5,18.5)):
    n=int((z-a)*SR); x=np.arange(n)/n
    s=rng.standard_normal(n)*x**2; s=lp(s,0.02+0.4*x.mean())*1.5
    add(L,a,s,0.35); add(R,a,s,0.35)
# impacts (boom + shimmer)
def boom():
    n=int(2.5*SR); x=np.arange(n)/SR
    return np.sin(2*np.pi*(38+60*np.exp(-x*8))*x)*np.exp(-x*1.6)+noise(n,0.4)*0.3
for tt,gn in ((2.75,0.9),(9.5,1.0),(11.5,0.6),(21.3,0.9)):
    s=boom(); add(L,tt,s,gn); add(R,tt,s,gn)
# click sound
n=int(.05*SR); add(L,9.0,noise(n,.005,False),0.5); add(R,9.0,noise(n,.005,False),0.5)
# camera shutter at 9.5
n=int(.12*SR); sh=noise(n,.02); add(L,9.5,sh,0.6); add(R,9.5,sh,0.6)
# whoosh 10.4-11.5
n=int(1.1*SR); x=np.arange(n)/n; s=lp(rng.standard_normal(n),0.08)*np.sin(np.pi*x)**2*2
add(L,10.4,s*(1-x),0.7); add(R,10.4,s*x,0.7)
# simple reverb-ish: feedback delay
for buf,d in ((L,int(.31*SR)),(R,int(.37*SR))):
    for _ in range(4):
        buf[d:]+=buf[:-d]*0.18
# master fade + soft clip
fade=np.minimum(1,t/0.5)*np.minimum(1,(DUR-t)/1.0)
st=np.stack([L,R],1)*fade[:,None]
st=np.tanh(st*1.1); st/=np.abs(st).max()*1.05
w=wave.open('music.wav','wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
w.writeframes((st*32767).astype(np.int16).tobytes()); w.close(); print('ok')
