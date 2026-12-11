"""Export the owner handoff. Optional document tools: python-docx 1.2 and Pillow."""
from io import BytesIO
from pathlib import Path
import re
from docx import Document
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.opc.constants import RELATIONSHIP_TYPE as RT
from docx.shared import Inches, Pt, RGBColor
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'REQUIREMENTS_AND_VERIFICATION.md'
OUTPUT = ROOT / 'Greenwork-Requirements.docx'
GREEN, GOLD = '1E4939', '815A31'


def node(name, **attrs):
    element = OxmlElement(name)
    for key, value in attrs.items():
        element.set(qn('w:' + key), value)
    return element


def inline(p, text, bold=False, color=None):
    for part in re.split(r'(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))', text):
        if not part:
            continue
        if part.startswith('[') and '](' in part:
            label, dest = part[1:-1].split('](', 1)
            link = OxmlElement('w:hyperlink')
            link.set(qn('r:id'), p.part.relate_to(dest, RT.HYPERLINK, is_external=True))
            r = node('w:r'); props = node('w:rPr'); props.append(node('w:color', val=GREEN)); props.append(node('w:u', val='single')); r.append(props)
            t = node('w:t'); t.text = label; r.append(t); link.append(r); p._p.append(link)
        else:
            strong, code = part.startswith('**'), part.startswith('`')
            r = p.add_run(part[2:-2] if strong else part[1:-1] if code else part)
            r.bold = bold or strong
            if code:
                r.font.name = 'Consolas'; r.font.size = Pt(9)
            if color:
                r.font.color.rgb = RGBColor.from_string(color)


doc = Document(); sec = doc.sections[0]
sec.page_width, sec.page_height = Inches(8.27), Inches(11.69)
sec.left_margin = sec.right_margin = Inches(.72)
sec.top_margin, sec.bottom_margin = Inches(.85), Inches(.75)
normal = doc.styles['Normal']; normal.font.name = 'Calibri'; normal.font.size = Pt(10.5)
normal.paragraph_format.space_after = Pt(6); normal.paragraph_format.line_spacing = 1.12
for style, size in [('Title',30),('Heading 1',20)]:
    s=doc.styles[style]; s.font.name='Georgia'; s.font.size=Pt(size); s.font.color.rgb=RGBColor.from_string(GREEN)
    s.paragraph_format.keep_with_next=True
doc.styles['Header'].font.size=Pt(9); doc.styles['Footer'].font.size=Pt(9)
header = sec.header.paragraphs[0]; header.add_run().add_picture(str(ROOT/'public/apple-touch-icon.png'), width=Inches(.32))
inline(header,'   GREEN PACKAGING ETHIOPIA   /   PRODUCT OPERATIONS',True,GREEN)
footer=sec.footer.paragraphs[0];footer.alignment=WD_ALIGN_PARAGRAPH.RIGHT
inline(footer,'GREENWORK    ·    REQUIREMENTS & VERIFICATION    /    ',color=GOLD);footer._p.append(node('w:fldSimple',instr='PAGE'))
doc.core_properties.title='Greenwork: product requirements and verification';doc.core_properties.author='Green Packaging Ethiopia';doc.core_properties.subject='Owner and engineering handoff'


def render_table(lines):
    values=[[c.strip() for c in line.strip('|').split('|')] for line in lines if not re.fullmatch(r'[\s|:\-]+',line)]
    widths=([2.05,.75,4.03] if values[0][0]=='Area' else [1.3,3.60,1.93] if values[0][0]=='Person' else [1.8,2.65,2.38])
    t=doc.add_table(rows=0,cols=3);t.autofit=False
    for col,w in zip(t.columns,widths):col.width=Inches(w)
    for i,values_row in enumerate(values):
        row=t.add_row(); trpr=row._tr.get_or_add_trPr();trpr.append(node('w:cantSplit'))
        if not i:trpr.append(node('w:tblHeader',val='1'))
        for j,(cell,txt) in enumerate(zip(row.cells,values_row)):
            cell.width=Inches(widths[j]);cell.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.CENTER
            cell._tc.get_or_add_tcPr().append(node('w:shd',fill=GREEN if i==0 else 'F4F2E9' if i%2 else 'FFFFFF'))
            p=cell.paragraphs[0];pf=p.paragraph_format;pf.space_before=Pt(4);pf.space_after=Pt(4);pf.line_spacing=1.07
            inline(p,txt,bold=(i==0 or j==0),color='FFFFFF' if i==0 else GREEN if j==0 else '302F2A')
    doc.add_paragraph().paragraph_format.space_after=Pt(1)


def render_images(images):
    t=doc.add_table(rows=1,cols=len(images));t.rows[0]._tr.get_or_add_trPr().append(node('w:cantSplit'))
    for cell,(label,src) in zip(t.rows[0].cells,images):
        p=cell.paragraphs[0];p.alignment=WD_ALIGN_PARAGRAPH.CENTER
        with Image.open(ROOT/src) as im:
            buf=BytesIO();im.convert('RGB').save(buf,format='PNG');buf.seek(0)
            shape=p.add_run().add_picture(buf,width=Inches(min(2.65,3.9*im.width/im.height)))
            shape._inline.docPr.set('descr',label)
        cap=cell.add_paragraph();cap.alignment=WD_ALIGN_PARAGRAPH.CENTER;inline(cap,label,color=GOLD)


lines=SOURCE.read_text(encoding='utf-8').splitlines();i=0
while i<len(lines):
    text=lines[i].strip();i+=1
    if not text:continue
    if text.startswith('|'):
        group=[text]
        while i<len(lines) and lines[i].startswith('|'):group.append(lines[i]);i+=1
        render_table(group)
    elif text.startswith('!['):
        pics=[re.fullmatch(r'!\[(.*?)\]\((.*?)\)',text).groups()]
        while i<len(lines) and (not lines[i].strip() or lines[i].startswith('![')):
            if lines[i].strip():pics.append(re.fullmatch(r'!\[(.*?)\]\((.*?)\)',lines[i]).groups())
            i+=1
        render_images(pics)
    elif text.startswith('## '):
        h=doc.add_heading(text[3:],level=1)
        if not text.startswith('## 1.'):h.paragraph_format.page_break_before=True
    elif text.startswith('# '):doc.add_paragraph(text[2:],style='Title')
    else:inline(doc.add_paragraph(),text)
doc.save(OUTPUT)

# Reopen the deliverable and ensure every matrix ID survived the export, including images.
check=Document(OUTPUT);cells=' '.join(c.text for t in check.tables for row in t.rows for c in row.cells)
ids=set(re.findall(r'\b[A-Z]+-\d\d\b', SOURCE.read_text(encoding='utf-8')))
assert all(x in cells for x in ids) and '92/100' in cells and len(check.inline_shapes)>=2
print(f'{OUTPUT.name}: {len(ids)} requirement IDs, {len(check.tables)} tables; reopened and verified.')
