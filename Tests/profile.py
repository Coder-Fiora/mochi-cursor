"""Controlled Mochi sampling on macOS using kernel physical footprint and CPU time."""
import subprocess as sp,sys,time,statistics as stats,pathlib
def webIds():
    return [x.strip().split()[0] for x in sp.check_output(['ps','-A','-o','pid=,comm='],text=True).splitlines() if 'com.apple.WebKit' in x]
def measure(pid,seconds,prior=()):
    ids=sp.check_output(['ps','-A','-o','pid=,comm='],text=True).splitlines()
    ids=[p for p in webIds() if p not in prior]
    owner=int(sp.check_output(['.build/v2/meter',str(pid)],text=True).split()[1]);print('owner:',owner,'candidates:',ids,flush=True)
    def snap():
        rows=sp.check_output(['.build/v2/meter',str(pid),*ids],text=True).splitlines()
        return [(int(a),float(c),float(e)) for a,b,c,d,e in map(str.split,rows) if int(b) in (pid,owner) or int(a)==pid]
    now=time.monotonic()
    samples=[snap()]
    for i in range(seconds*2):
        time.sleep(.5)
        samples.append(snap())
    dt=time.monotonic()-now
    cpu=0
    for a,m,t in samples[0]:
        end=next((r[2] for r in samples[-1] if r[0]==a),t)
        cpu+=(end-t)*100/dt
    print('process',pid,'main MiB',round(stats.mean(a[0][1] for a in samples),2),'total MiB',round(stats.mean(sum(r[1] for r in a) for a in samples),2),'avg CPU %',round(cpu,2),'last',samples[-1],flush=True)
def measure_verify(app):
    """Sample only our own offscreen verification child. No desktop, WebKit or ps."""
    executable=pathlib.Path(app).resolve()/'Contents/MacOS/Mochi'
    samples=[]
    with sp.Popen([str(executable),'--verify','--headless']) as child:
        while child.poll() is None:
            row=sp.check_output(['.build/v2/meter',str(child.pid)],text=True).split()
            if row:
                samples.append(float(row[2]))
            time.sleep(.1)
        if child.returncode:
            raise SystemExit(child.returncode)
    if not samples:
        raise SystemExit('No physical footprint samples from meter')
    print('PASS offscreen verification only, samples',len(samples),
          'mean MiB',round(stats.mean(samples),2),'peak MiB',round(max(samples),2))

if __name__=='__main__':
    if sys.argv[1]=='--headless': measure_verify(sys.argv[2])
    elif sys.argv[1].isdigit(): measure(int(sys.argv[1]),int(sys.argv[2]))
    else:
        for play in (False,True):
            prior=webIds()
            child=sp.Popen([str(pathlib.Path(sys.argv[1]).resolve())+'/Contents/MacOS/Mochi','-seen','YES','-nap','8','-arrow','YES','-sound','NO','-fullscreen','NO']+(['--playground'] if play else []))
            try:
                time.sleep(11)
                print('playground' if play else 'sleep',flush=True)
                measure(child.pid,8,prior)
            finally:
                child.terminate()
                child.wait(timeout=6)
