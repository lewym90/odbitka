# Podziałka i druk od świeżego startu, dokładnie w kolejności użytkownika.
import subprocess,time
from playwright.sync_api import sync_playwright
srv=subprocess.Popen(['python3','-m','http.server','8123','-d','app'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(1)
W="document.querySelector('#toast').textContent==='Wydrukowane'"
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    for k,plik,polacz in [(k,f,c) for k in ('a4r','a4k') for f in (0,1) for c in (0,1)]:
        c=b.new_context(viewport={'width':440,'height':860},has_touch=True,is_mobile=True,service_workers='block'); c.add_init_script(open('test/mock.js').read()); g=c.new_page(); e=[]; g.on('pageerror',lambda x:e.append(str(x)))
        g.goto('http://localhost:8123/'); g.tap(f'[data-k={k}]')
        if polacz: g.tap('#link'); g.wait_for_timeout(2500)
        if plik: g.set_input_files('#file','test/marg.pdf'); g.wait_for_timeout(1500)
        g.tap('#setup'); g.wait_for_timeout(300); g.tap('[data-a=strip]')
        try:
            if k=='a4r': g.wait_for_selector('[data-a=go]',timeout=8000); g.wait_for_timeout(600); g.tap('[data-a=go]')
            g.wait_for_function(W,timeout=15000); r='OK'
        except Exception as x: r='NIE DRUKUJE'
        print(k,'plik' if plik else 'bez pliku','polaczona wczesniej' if polacz else 'laczy teraz',r,g.evaluate('__log.jobs.map(j=>[j.rows,j.media])'),e); c.close()
finally: srv.terminate()
