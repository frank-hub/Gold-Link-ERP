"""Invoice PDF. Built with reportlab (pure Python, no system libraries needed on Windows)."""
from io import BytesIO
from pathlib import Path

from django.conf import settings
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Image, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from apps.invoicing.models import InvoiceItem
from apps.invoicing.services import display_status

from .mailer import branding

NAVY = colors.HexColor("#124273")
INK = colors.HexColor("#0F233A")
GREY = colors.HexColor("#64748B")
LINE = colors.HexColor("#E2E8F0")


def kes(value) -> str:
    return f"KES {value:,.2f}"


def render_invoice_pdf(invoice) -> bytes:
    b = branding()
    buf = BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm, topMargin=16 * mm,
                            bottomMargin=16 * mm, title=f"Invoice {invoice.display_number}", author=b["company_name"])
    base = getSampleStyleSheet()["Normal"]
    small = ParagraphStyle("small", parent=base, fontSize=8.5, textColor=GREY, leading=11)
    body = ParagraphStyle("body", parent=base, fontSize=9.5, textColor=INK, leading=13)
    bold = ParagraphStyle("bold", parent=body, fontName="Helvetica-Bold")
    right = ParagraphStyle("right", parent=body, alignment=2)
    title = ParagraphStyle("title", parent=base, fontName="Helvetica-Bold", fontSize=20, textColor=NAVY, alignment=2, leading=24)
    story = []

    logo = None
    logo_path = getattr(settings, "COMPANY_LOGO_PATH", "")
    if logo_path and Path(logo_path).is_file():
        try:
            logo = Image(str(logo_path), width=38 * mm, height=14 * mm, kind="proportional")
            logo.hAlign = "LEFT"
        except Exception:  # noqa: BLE001 - a bad logo file must not stop the invoice
            logo = None
    company = [logo or Paragraph(f"<b>{b['company_name']}</b>", ParagraphStyle("co", parent=body, fontSize=13, textColor=NAVY))]
    for line in (b["company_address"], b["company_phone"], b["company_email"]):
        if line:
            company.append(Paragraph(line, small))
    head = Table([[company, [Paragraph("RECEIPT" if invoice.source == "POS" else "INVOICE", title), Paragraph(invoice.display_number, right),
                             Paragraph(f"Status: {display_status(invoice)}", ParagraphStyle("st", parent=small, alignment=2))]]],
                 colWidths=[95 * mm, 79 * mm])
    head.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP")]))
    story += [head, Spacer(1, 8 * mm)]

    issued = f"{invoice.issue_date:%d %b %Y}" if invoice.issue_date else "Draft"
    billed = [Paragraph("BILLED TO", small), Paragraph(invoice.customer_name, bold)]
    if invoice.customer_email:
        billed.append(Paragraph(invoice.customer_email, body))
    dates = [Paragraph("ISSUED", small), Paragraph(issued, body), Spacer(1, 2 * mm),
             Paragraph("DUE", small), Paragraph(f"{invoice.due_date:%d %b %Y}", body)]
    meta = Table([[billed, dates]], colWidths=[110 * mm, 64 * mm])
    meta.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP")]))
    story += [meta, Spacer(1, 7 * mm)]

    rows = [["SKU", "Description", "Qty", "Unit price", "Line total"]]
    for it in InvoiceItem.objects.filter(invoice=invoice):
        name = it.name + (" (VAT exempt)" if it.vat_exempt else "")
        rows.append([it.sku, Paragraph(name, body), str(it.quantity), kes(it.unit_price), kes(it.line_total)])
    table = Table(rows, colWidths=[28 * mm, 66 * mm, 14 * mm, 32 * mm, 34 * mm], repeatRows=1)
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), NAVY), ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"), ("FONTSIZE", (0, 0), (-1, -1), 8.5),
        ("TEXTCOLOR", (0, 1), (-1, -1), INK), ("ALIGN", (2, 0), (-1, -1), "RIGHT"),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("LINEBELOW", (0, 1), (-1, -1), 0.4, LINE),
        ("TOPPADDING", (0, 0), (-1, -1), 5), ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]))
    story += [table, Spacer(1, 5 * mm)]

    totals = [["Subtotal", kes(invoice.subtotal)], ["Discount", f"- {kes(invoice.discount)}"],
              ["VAT (16%)", kes(invoice.tax)], ["Invoice total", kes(invoice.total)],
              ["Paid to date", kes(invoice.paid_amount)], ["Balance due", kes(invoice.balance)]]
    tt = Table(totals, colWidths=[40 * mm, 38 * mm], hAlign="RIGHT")
    tt.setStyle(TableStyle([
        ("FONTSIZE", (0, 0), (-1, -1), 9), ("TEXTCOLOR", (0, 0), (-1, -1), INK), ("ALIGN", (1, 0), (1, -1), "RIGHT"),
        ("FONTNAME", (0, 3), (-1, 3), "Helvetica-Bold"), ("LINEABOVE", (0, 3), (-1, 3), 0.8, INK),
        ("FONTNAME", (0, 5), (-1, 5), "Helvetica-Bold"), ("TEXTCOLOR", (0, 5), (-1, 5), NAVY),
        ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
    ]))
    story.append(tt)

    if b["payment_instructions"]:
        story += [Spacer(1, 9 * mm), Paragraph("HOW TO PAY", small), Paragraph(b["payment_instructions"].replace("\n", "<br/>"), body)]
    story += [Spacer(1, 10 * mm), Paragraph(f"Thank you for choosing {b['company_name']}.", small)]
    doc.build(story)
    return buf.getvalue()
