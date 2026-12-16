from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.graphics.shapes import Drawing
from reportlab.graphics.barcode import qr
from reportlab.pdfgen import canvas


OUTPUT = r"C:\Users\elsen\.codex\.chatgpt-projects\g-p-6b18c79f9bfc8191ad94b8165a661107\output\pdf\carnets-qr-prueba-001-004.pdf"
PAGE_W, PAGE_H = A4
BLUE = colors.HexColor("#4043A4")
RED = colors.HexColor("#DC2317")
INK = colors.HexColor("#20235C")
PALE = colors.HexColor("#F5F5FC")


def draw_qr(c, value, x, y, size):
    widget = qr.QrCodeWidget(value)
    bounds = widget.getBounds()
    drawing = Drawing(size, size, transform=[size / (bounds[2] - bounds[0]), 0, 0, size / (bounds[3] - bounds[1]), 0, 0])
    drawing.add(widget)
    drawing.drawOn(c, x, y)


def centered(c, text, y, font="Helvetica", size=18, color=INK):
    c.setFont(font, size)
    c.setFillColor(color)
    c.drawCentredString(PAGE_W / 2, y, text)


c = canvas.Canvas(OUTPUT, pagesize=A4)
for number in range(1, 5):
    code = f"{number:03d}"
    c.setFillColor(colors.white)
    c.rect(0, 0, PAGE_W, PAGE_H, fill=1, stroke=0)

    c.setFillColor(BLUE)
    c.roundRect(18 * mm, PAGE_H - 58 * mm, PAGE_W - 36 * mm, 36 * mm, 8 * mm, fill=1, stroke=0)
    c.setFillColor(colors.white)
    c.setFont("Helvetica-Bold", 13)
    c.drawString(29 * mm, PAGE_H - 34 * mm, "FACDEF · UNT")
    c.setFont("Helvetica-Bold", 28)
    c.drawString(29 * mm, PAGE_H - 48 * mm, "Carnet de asistencia")

    c.setStrokeColor(RED)
    c.setLineWidth(4)
    c.line(29 * mm, PAGE_H - 74 * mm, PAGE_W - 29 * mm, PAGE_H - 74 * mm)
    centered(c, "Cátedra de Entrenamiento", PAGE_H - 92 * mm, "Helvetica-Bold", 22)
    centered(c, "Única comisión · Alumno de prueba", PAGE_H - 103 * mm, "Helvetica", 13, colors.HexColor("#70739A"))

    c.setFillColor(PALE)
    c.setStrokeColor(colors.HexColor("#D8D9EE"))
    c.setLineWidth(1)
    c.roundRect(35 * mm, 55 * mm, PAGE_W - 70 * mm, 105 * mm, 8 * mm, fill=1, stroke=1)
    centered(c, f"Alumno Demo {code}", 142 * mm, "Helvetica-Bold", 24)
    centered(c, f"D.N.I. / L.U.: {code}", 132 * mm, "Helvetica", 16, colors.HexColor("#55566E"))

    qr_size = 68 * mm
    draw_qr(c, code, (PAGE_W - qr_size) / 2, 72 * mm, qr_size)
    centered(c, f"Código QR: {code}", 62 * mm, "Helvetica-Bold", 16, BLUE)
    centered(c, "Mostrá este código frente a la cámara", 39 * mm, "Helvetica", 12, colors.HexColor("#70739A"))
    centered(c, "Prueba local - App Asistencia FACDEF", 22 * mm, "Helvetica", 10, colors.HexColor("#9A9BB6"))
    c.showPage()

c.save()
print(OUTPUT)
