from reportlab.pdfgen import canvas
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.graphics.barcode import code128, qr
from reportlab.graphics.shapes import Drawing
from reportlab.graphics import renderPDF
import glob
f=[x for x in glob.glob('/usr/share/fonts/**/*.ttf',recursive=True) if 'DejaVuSans.ttf' in x or 'LiberationSans-Regular.ttf' in x][0]
pdfmetrics.registerFont(TTFont('F',f))
def label(c,x,y,w,h,frame=True,name='ORLEN PACZKA'):
    if frame: c.setLineWidth(1.2); c.rect(x,y,w,h); c.setLineWidth(.5); c.line(x,y+h*.8,x+w,y+h*.8); c.line(x,y+h*.35,x+w,y+h*.35)
    c.setFont('F',w/12); c.drawCentredString(x+w/2,y+h*.87,name)
    b=code128.Code128('2103121986500',barWidth=w/200,barHeight=h*.22); b.drawOn(c,x+(w-b.width)/2,y+h*.48)
    c.setFont('F',w/30); c.drawString(x+4*mm,y+h*.28,'Nadawca: Zażółć Gęślą Jaźń, 11-111 Warszawa'); c.drawString(x+4*mm,y+h*.22,'Odbiorca: Łukasz Świątek')
    q=qr.QrCodeWidget('https://example.com/abc'); s=h*.2; bb=q.getBounds(); d=Drawing(s,s,transform=[s/bb[2],0,0,s/bb[3],0,0]); d.add(q); renderPDF.draw(d,c,x+w-s-3*mm,y+3*mm)
def txt(c,x,y,n):
    c.setFont('F',10)
    for i in range(n): c.drawString(x,y-i*14,'%d. Instrukcja: wydrukuj etykietę, naklej na paczkę i zanieś do punktu.'%(i+1))
A=(210*mm,297*mm)
c=canvas.Canvas('test/orlen.pdf',pagesize=A); label(c,12*mm,150*mm,100*mm,135*mm); txt(c,14*mm,90*mm,6); c.showPage(); c.showPage(); c.save()
c=canvas.Canvas('test/bezramki.pdf',pagesize=A); label(c,55*mm,140*mm,100*mm,145*mm,False,'PACZKOMAT KRA01M'); txt(c,14*mm,80*mm,4); c.save()
c=canvas.Canvas('test/obrocona.pdf',pagesize=A); c.saveState(); c.translate(200*mm,170*mm); c.rotate(90); label(c,0,0,90*mm,180*mm*.98 if False else 130*mm); c.restoreState(); txt(c,14*mm,90*mm,5); c.save()
c=canvas.Canvas('test/cztery.pdf',pagesize=A)
for i in range(4): label(c,(6+101*(i%2))*mm,(10+145*(i//2))*mm,94*mm,130*mm,True,'PACZKA %d'%(i+1))
c.save()
c=canvas.Canvas('test/a4.pdf',pagesize=A); c.setFont('F',22); c.drawString(20*mm,270*mm,'Umowa pośrednictwa'); txt(c,20*mm,255*mm,40); c.setFillGray(.8); c.rect(20*mm,20*mm,80*mm,40*mm,fill=1); c.save()
c=canvas.Canvas('test/a6.pdf',pagesize=(105*mm,148*mm)); label(c,4*mm,4*mm,97*mm,140*mm,False,'INPOST A6'); c.save()
from PIL import Image
im=Image.new('RGB',(900,1200)); 
for y in range(1200):
    for x in range(900): im.putpixel((x,y),((x*255)//900,(y*255)//1200,140))
im.save('test/foto.jpg')
