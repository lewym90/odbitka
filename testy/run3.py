import subprocess,time,base64,zxingcpp
from playwright.sync_api import sync_playwright
from PIL import Image
srv=subprocess.Popen(['python3','-m','http.server','8123','-d','app'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(1)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); cx=b.new_context(viewport={'width':440,'height':880},service_workers='block'); cx.add_init_script(open('test/mock.js').read()); pg=cx.new_page(); pg.goto('http://localhost:8123/'); pg.set_input_files('#file','test/inpost.pdf'); pg.wait_for_timeout(1800)
    for i,f in enumerate(('margin','edge','fill')):
        pg.click('[data-t=fit]'); pg.click(f'[data-v={f}]'); pg.wait_for_timeout(600); pg.screenshot(path=f'test/out/f{i}.png'); pg.click('[data-a=done]'); pg.evaluate("document.querySelector('#toast').textContent=''"); pg.click('#print'); pg.wait_for_function("document.querySelector('#toast').textContent==='Wydrukowane'",timeout=60000)
        r,d=pg.evaluate("()=>{const j=__log.jobs.at(-1);let s='';const d=new Uint8Array(j.data);for(let i=0;i<d.length;i+=8192)s+=String.fromCharCode(...d.subarray(i,i+8192));return [j.rows,btoa(s)]}")
        im=Image.frombytes('1',(1648,r),bytes(255-x for x in base64.b64decode(d))).convert('L'); bb=Image.eval(im,lambda v:255-v).getbbox(); print(f,'mm szer×wys',(bb[2]-bb[0])/8,(bb[3]-bb[1])/8,'lewy/górny',bb[0]/8-53,bb[1]/8,[(c.format.name,c.text) for c in zxingcpp.read_barcodes(im)])
    pg.set_viewport_size({'width':375,'height':667}); pg.wait_for_timeout(300); print('375 miesci sie',pg.evaluate("[...document.querySelectorAll('#tools button')].every(b=>b.scrollWidth<=b.clientWidth+1)"))
    q=b.new_context(viewport={'width':440,'height':880},service_workers='block').new_page(); q.add_init_script("Object.defineProperty(navigator,'standalone',{value:true});Object.defineProperty(navigator,'bluetooth',{value:undefined})"); q.goto('http://localhost:8123/'); q.click('#link'); q.wait_for_timeout(300); q.screenshot(path='test/out/f3.png')
finally: srv.terminate()
c=Image.new('RGB',(452*4,880),(255,0,120)); [c.paste(Image.open(f'test/out/f{i}.png').convert('RGB'),(452*i,0)) for i in range(4)]; c.save('test/out/m1.png')
