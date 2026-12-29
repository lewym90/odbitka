import subprocess,time,base64,zxingcpp
from playwright.sync_api import sync_playwright
from PIL import Image
srv=subprocess.Popen(['python3','-m','http.server','8123','-d','app'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(1)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); cx=b.new_context(viewport={'width':440,'height':800},device_scale_factor=2,has_touch=True,is_mobile=True,service_workers='block'); cx.add_init_script(open('test/mock.js').read()+"\nlocalStorage.odbitka||=JSON.stringify({paper:'lab',set:{lab:{feed:'label',density:2,left:null,dy:0,tail:20,trim:true}}})"); pg=cx.new_page(); pg.goto('http://localhost:8123/')
    pg.evaluate("window.__slow=60"); pg.set_input_files('#file','test/orlen.pdf'); pg.wait_for_timeout(1500); pg.click('#print'); pg.wait_for_function("/Drukuję/.test(document.querySelector('#state').textContent)"); pg.wait_for_timeout(6500); pg.screenshot(path='test/out/s5_druk.png'); pg.evaluate("window.__slow=0")
    pg.wait_for_function("document.querySelector('#toast').textContent==='Wydrukowane'",timeout=60000)
    for f in ('bezramki','obrocona','cztery','a6'):
        pg.click('#clear'); pg.set_input_files('#file',f'test/{f}.pdf'); pg.wait_for_timeout(1800); n=pg.evaluate('__log.jobs.length'); pg.click('#print'); pg.wait_for_function("document.querySelector('#toast').textContent==='Wydrukowane'",timeout=60000)
    js=pg.evaluate("()=>__log.jobs.map(j=>{let s='';const d=new Uint8Array(j.data);for(let i=0;i<d.length;i+=8192)s+=String.fromCharCode(...d.subarray(i,i+8192));return [j.rows,btoa(s)]})")
    for i,(r,d) in enumerate(js):
        im=Image.frombytes('1',(1648,r),bytes(255-x for x in base64.b64decode(d))).convert('L'); print(i,r,[(c.format.name,c.text) for c in zxingcpp.read_barcodes(im)])
finally: srv.terminate()
