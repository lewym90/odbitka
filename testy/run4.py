import subprocess,time,base64,sys,numpy as np
from playwright.sync_api import sync_playwright
from PIL import Image
F=sys.argv[1]
srv=subprocess.Popen(['python3','-m','http.server','8123','-d','app'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(1)
subprocess.run(['pdftoppm','-r','203.2','-gray',F,'/tmp/ref']); import glob; ref=sorted(glob.glob('/tmp/ref-*.pgm'))
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    for k in ('a4r','a4k'):
        cx=b.new_context(viewport={'width':440,'height':860},service_workers='block'); cx.add_init_script(open('test/mock.js').read()); g=cx.new_page(); g.goto('http://localhost:8123/'); g.click(f'[data-k={k}]'); g.set_input_files('#file',F); g.wait_for_timeout(2500); g.click('#print')
        if k=='a4r': g.wait_for_timeout(300); g.screenshot(path='test/out/h1.png'); g.click('[data-a=go]'); g.click('[data-a=next]',timeout=60000)
        g.wait_for_function("document.querySelector('#toast').textContent==='Wydrukowane'",timeout=90000)
        js=g.evaluate("()=>__log.jobs.map(j=>{let s='';const d=new Uint8Array(j.data);for(let i=0;i<d.length;i+=8192)s+=String.fromCharCode(...d.subarray(i,i+8192));return [j.rows,btoa(s)]})")
        for n,(r,d) in enumerate(js):
            a=np.unpackbits(np.frombuffer(base64.b64decode(d),np.uint8)).reshape(r,1648)
            lead=20 if k=='a4r' else 0
            page=np.zeros((2376,1680),np.uint8); m=min(r,2376-lead); page[lead:lead+m,16:16+1648]=a[:m]
            o=(np.array(Image.open(ref[n]).convert('L'))<165).astype(np.uint8); o=np.pad(o,((0,8),(0,8)))[:2376,:1680]
            box=lambda q:[round(v/8,1) for v in (np.where(q.any(1))[0][0],np.where(q.any(1))[0][-1],np.where(q.any(0))[0][0],np.where(q.any(0))[0][-1])]
            best=max((( np.sum(page[60:2300,60:1600]&o[60+dy:2300+dy,60+dx:1600+dx]),dy,dx) for dy in range(-6,7) for dx in range(-6,7)))
            print(k,'str',n+1,'wydruk g/d/l/p',box(page),'dokument',box(o),'przesuniecie mm',best[1]/8,best[2]/8)
finally: srv.terminate()
