from reportlab.pdfgen import canvas
from reportlab.lib.units import mm
from reportlab.graphics.barcode import code128
c=canvas.Canvas('test/inpost.pdf',pagesize=(210*mm,297*mm)); x,y,w,h=10*mm,140*mm,98*mm,139*mm
c.setLineWidth(1); c.roundRect(x,y,w,h,3*mm); c.line(x,y+h*.8,x+w,y+h*.8); c.line(x,y+h*.2,x+w,y+h*.2); c.setFont('Helvetica-Bold',22); c.drawCentredString(x+w/2,y+h*.88,'TEST')
c.saveState(); c.translate(x+34*mm,y+32*mm); c.rotate(90); b=code128.Code128('620999663746175677288490',barWidth=1.05,barHeight=23*mm,quiet=0); b.drawOn(c,0,0); c.restoreState()
import zxingcpp
from PIL import Image
m=zxingcpp.write_barcode(zxingcpp.BarcodeFormat.DataMatrix,'ABC1234567',quiet_zone=0); Image.fromarray(m).convert('L').save('test/dm.png'); im=Image.open('test/dm.png'); im.resize((im.width*8,im.height*8),0).save('test/dm.png'); c.drawImage('test/dm.png',x+50*mm,y+32*mm,20*mm,20*mm); c.save()
