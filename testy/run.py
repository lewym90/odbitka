import subprocess,time,sys,json
from playwright.sync_api import sync_playwright
from PIL import Image
srv=subprocess.Popen(['python3','-m','http.server','8123','-d','app'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(1)
mock=open('test/mock.js').read(); errs=[]
def job(pg,name):
    j=pg.evaluate("()=>{const j=__log.jobs.at(-1);let s='';const d=new Uint8Array(j.data);for(let i=0;i<d.length;i+=8192)s+=String.fromCharCode(...d.subarray(i,i+8192));return {rb:j.rb,rows:j.rows,media:j.media,b:btoa(s)}}")
    import base64; Image.frombytes('1',(j['rb']*8,j['rows']),bytes(255-x for x in base64.b64decode(j['b']))).save(f'test/out/{name}.png'); return j['rb'],j['rows'],j['media']
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    ic=b.new_page(viewport={'width':512,'height':512}); ic.goto('file:///home/claude/odbitka/test/icon.html'); ic.screenshot(path='app/icons/512.png')
    for s in (180,192): Image.open('app/icons/512.png').convert('RGB').resize((s,s),Image.LANCZOS).save(f'app/icons/{s}.png')
    cx=b.new_context(viewport={'width':440,'height':800},device_scale_factor=2,has_touch=True,is_mobile=True,service_workers='block'); cx.add_init_script(mock+"\nif(!localStorage.odbitka)localStorage.odbitka=JSON.stringify({paper:'a4',set:{a4:{feed:'label',density:2,left:null,dy:0,tail:20,trim:true}}})"); pg=cx.new_page()
    pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m:errs.append(m.text) if m.type=='error' else None)
    pg.goto('http://localhost:8123/'); pg.wait_for_timeout(500); shot=lambda n:pg.screenshot(path=f'test/out/{n}.png'); shot('s1_start')
    load=lambda f:(pg.set_input_files('#file',f),pg.wait_for_timeout(1800))
    load('test/orlen.pdf'); shot('s2_orlen')
    pg.click('#tools [data-t=crop]'); pg.wait_for_timeout(300); shot('s3_crop'); pg.click('#cropCancel')
    pg.evaluate("window.__slow=6"); pg.click('#print'); pg.wait_for_timeout(2300); shot('s5_druk'); pg.evaluate("window.__slow=0")
    pg.wait_for_function("document.querySelector('#toast').textContent==='Wydrukowane'",timeout=60000); print('orlen',job(pg,'j_orlen')); print(pg.evaluate('__log.cmds')); 
    for f in ('bezramki','obrocona','a6','cztery'):
        pg.click('#clear'); load(f'test/{f}.pdf'); shot('s6_'+f); print(f, 'stron', pg.evaluate("document.querySelectorAll('.pg').length"))
    # edycja
    pg.click('#tools [data-t=text]'); pg.fill('#panel textarea','Uwaga, szkło! Żółć'); pg.wait_for_timeout(500); shot('s7_tekst'); pg.click('[data-a=done]')
    pg.click('#tools [data-t=erase]'); pg.wait_for_timeout(400); shot('s8_zamaz'); pg.click('[data-a=done]')
    pg.click('#tools [data-t=fit]'); pg.wait_for_timeout(300); shot('s9_wyglad'); pg.click('[data-a=done]')
    pg.click('#clear'); pg.click('#papers [data-k=sti]'); pg.click('#write'); pg.fill('#panel textarea','Klucze\nul. Długa 7'); pg.wait_for_timeout(500); pg.click('[data-a=done]')
    pg.click('#tools [data-t=qr]'); pg.wait_for_timeout(300); pg.fill('#panel input','https://example.com'); pg.wait_for_timeout(600); shot('s10_naklejka'); pg.click('[data-a=del]')
    pg.click('#print'); pg.wait_for_timeout(2500); print('sti',job(pg,'j_sti'))
    pg.click('#setup'); pg.wait_for_timeout(200); shot('s11_ustaw'); pg.click('summary'); pg.click('[data-st=dy][data-d="1"]'); pg.wait_for_timeout(200); shot('s11b'); pg.click('[data-a=cal]'); pg.wait_for_timeout(2500); print('ruler',job(pg,'j_linijka')); shot('s12_linijka'); pg.fill('dialog input','51'); pg.click('[data-a=ok]')
    pg.click('#clear'); pg.click('#papers [data-k=a4k]'); load('test/a4.pdf'); shot('s13_a4'); pg.click('#print'); pg.wait_for_timeout(6000); print('A4 kartka',job(pg,'j_a4'))
    # trzy pojedyncze kartki, po każdej brak papieru
    ok=lambda t='Wydrukowane':pg.wait_for_function("t=>document.querySelector('#toast').textContent===t",arg=t,timeout=90000)
    n=pg.evaluate("__log.jobs.length"); pg.evaluate("window.__single=1"); pg.click('#copies [data-d="1"]'); pg.click('#copies [data-d="1"]'); pg.evaluate("document.querySelector('#toast').textContent=''"); pg.click('#print')
    pg.wait_for_selector('[data-a=next]',timeout=60000); shot('s17_kartka'); pg.click('[data-a=next]'); pg.wait_for_function("/nie widzi/.test(document.querySelector('dialog').textContent)",timeout=9000); pg.wait_for_selector('dialog[open]'); shot('s18_niewidzi')
    pg.evaluate("window.__fault=0"); pg.click('[data-a=next]'); pg.wait_for_function("document.querySelector('dialog').open&&/2 z 3/.test(document.querySelector('dialog p').textContent)",timeout=60000); pg.evaluate("window.__fault=0"); pg.click('[data-a=next]'); ok(); print('kartki pojedynczo:',pg.evaluate("__log.jobs.length")-n); pg.evaluate("window.__single=0;window.__fault=0")
    # składanka: papier jest cały czas, więc bez pytania
    n=pg.evaluate("__log.jobs.length"); pg.evaluate("document.querySelector('#toast').textContent=''"); pg.click('#print'); ok(); print('ciagiem:',pg.evaluate("__log.jobs.length")-n)
    # rolka: za treścią 1..5 cm i całe A4, po każdej stronie oderwanie
    pg.click('#papers [data-k=a4r]'); pg.wait_for_timeout(1500); shot('s19_rolka'); pg.click('#tear button'); pg.wait_for_timeout(300); shot('s20_rolkaust'); pg.click('dialog [data-a=x]')
    def rolka(i,k):
        n=pg.evaluate("__log.jobs.length"); pg.evaluate("document.querySelector('#toast').textContent=''"); pg.click('#print')
        if i.startswith('start'): pg.wait_for_timeout(300); shot('s26_oderwij'); pg.click('[data-a=go]')
        for j in range(k-1): pg.wait_for_function("t=>document.querySelector('dialog').open&&document.querySelector('dialog button').textContent===t",arg=f'Drukuj {j+2} z {k}',timeout=60000); (shot('s21_oderwij') if j==0 else None); pg.click('[data-a=next]')
        ok(); print('rolka',i,pg.evaluate("n=>__log.jobs.slice(n).map(j=>{let a=0,b=j.rows-1;const f=y=>j.data.slice(y*206,y*206+206).some(x=>x);while(!f(a))a++;while(!f(b))b--;return {kartka_mm:j.rows/8+2.5,margines_gora:a/8+2.5,za_trescia:(j.rows-1-b)/8}})",n))
    rolka('start = całe A4',3); pg.click('#setup'); pg.click('[data-full="0"]'); pg.click('dialog [data-a=x]'); rolka('2 cm x3',3); pg.click('#copies [data-d="-1"]'); pg.click('#copies [data-d="-1"]')
    for g in (1,5): pg.click('#setup'); pg.click(f'[data-gap="{g}"]'); pg.click('dialog [data-a=x]'); rolka(f'{g} cm',1)
    pg.click('#setup'); pg.click('[data-full="1"]'); pg.wait_for_timeout(200); pg.click('dialog [data-a=x]'); pg.wait_for_timeout(800); shot('s22_cale'); rolka('całe A4',1)
    pg.click('#setup'); pg.wait_for_timeout(200); shot('s23_ust'); pg.evaluate("document.querySelector('#toast').textContent=''"); pg.click('[data-a=strip]'); ok(); print('podzialka rolka',job(pg,'j_pas'))
    pg.click('#papers [data-k=a4k]'); pg.wait_for_timeout(600); pg.click('#setup'); pg.evaluate("document.querySelector('#toast').textContent=''"); pg.click('[data-a=strip]'); ok(); print('podzialka kartka',job(pg,'j_pas2')); pg.click('#papers [data-k=a4r]'); pg.wait_for_timeout(600)
    pg.click('#papers [data-k=a4k]'); pg.wait_for_timeout(800)
    pg.click('#clear'); load(['test/foto.jpg','test/cztery.pdf','test/orlen.pdf']); pg.wait_for_timeout(800); shot('s14_wiele')
    pg.evaluate("window.__fault=4"); pg.click('#print'); pg.click('[data-e=cut]'); pg.wait_for_timeout(1500); shot('s15_blad'); pg.evaluate("window.__fault=0")
    # przerwanie
    n=pg.evaluate("__log.jobs.length"); pg.evaluate("window.__slow=4"); pg.click('#print'); pg.click('[data-e=cut]'); pg.wait_for_timeout(1500); pg.click('#print'); pg.evaluate("window.__slow=0"); pg.wait_for_function("document.querySelector('#toast').textContent==='Wydruk przerwany'",timeout=60000); print('przerwany, kartek:',pg.evaluate("__log.jobs.length")-n)
    print('over/noCredit',pg.evaluate('[__log.over,__log.noCredit]'), 'nieznane', pg.evaluate("__log.cmds.filter(c=>c.startsWith('?'))"))
    print('szer. strony ok', pg.evaluate("document.documentElement.scrollWidth<=innerWidth"))
    d=b.new_context(viewport={'width':1916,'height':1010},service_workers='block'); d.add_init_script(mock); pg=d.new_page(); pg.on('pageerror',lambda e:errs.append(str(e))); pg.goto('http://localhost:8123/'); pg.set_input_files('#file','test/orlen.pdf'); pg.wait_for_timeout(2000); pg.screenshot(path='test/out/d1.png')
    i=b.new_context(**p.devices['iPhone 15 Pro Max'],service_workers='block'); pg=i.new_page(); pg.add_init_script("delete Navigator.prototype.bluetooth"); pg.goto('http://localhost:8123/'); pg.click('#link'); pg.wait_for_timeout(400); pg.screenshot(path='test/out/i1.png')
    # offline
    o=b.new_context(); pg=o.new_page(); pg.goto('http://localhost:8123/'); pg.evaluate("navigator.serviceWorker.ready"); pg.wait_for_timeout(1500); srv.terminate(); time.sleep(.5); pg.reload(); print('offline', pg.inner_text('#print') if pg.is_visible('#print') else pg.inner_text('#state'))
finally: srv.terminate()
print('BŁĘDY',errs)
