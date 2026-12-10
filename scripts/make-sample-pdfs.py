"""가짜 급여명세서 PDF 3종을 만든다 (업로드·읽기 테스트용, 실제 사람·회사 아님).

  samples/text.pdf  글자를 선택할 수 있는 PDF, 2026년 1~12월 (12쪽)
  samples/scan.pdf  같은 명세서를 이미지로만 담은 스캔본 (3쪽, 글자 없음)
  samples/large.pdf 쪽마다 큰 배경 이미지가 있는 큰 PDF, 2025~2026년 24쪽 (약 30MB)
  samples/large-9mb.pdf  같은 방식, 2026년 12쪽 (10MB 미만)
  samples/many-pages.pdf 글자만 있는 240쪽 (2007~2026년)

실행: python scripts/make-sample-pdfs.py  (reportlab, pillow 필요, Windows 맑은 고딕 사용)
"""
import io
import os

from PIL import Image, ImageDraw, ImageFont
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

FONT = r"C:\Windows\Fonts\malgun.ttf"
OUT = os.path.join(os.path.dirname(__file__), "..", "samples")
W, H = A4
pdfmetrics.registerFont(TTFont("Malgun", FONT))


def slip(year: int, month: int):
    """한 달 명세서의 (글자, x, y, 크기) 목록. 좌표는 PDF 기준(왼쪽 아래 원점)."""
    base = 3_000_000 if (year, month) < (2026, 7) else 3_300_000
    meal, role = 200_000, 100_000
    gross = base + meal + role
    taxable = gross - meal
    health = round(taxable * 0.03595 / 10) * 10
    ltc = round(health * 0.1314 / 10) * 10
    pension = round(taxable * 0.0475 / 10) * 10
    emp = round(taxable * 0.009 / 10) * 10
    tax = 120_000
    ded = health + ltc + pension + emp + tax
    f = lambda n: f"{n:,}"
    t = [(f"{year}년 {month}월 급여명세서", 200, 790, 15)]
    t += [("성명", 50, 760, 9), ("홍길동", 90, 760, 9), ("주민번호", 220, 760, 9), ("900101-1******", 270, 760, 9)]
    t += [("입사일", 50, 744, 9), ("2024.03.02", 90, 744, 9)]
    t += [("지급내역", 50, 725, 10)]
    for i, (k, v) in enumerate([("기본급", base), ("식대", meal), ("직책수당", role), ("지급합계", gross)]):
        t += [(k, 50 + i * 90, 708, 9), (f(v), 50 + i * 90, 693, 9)]
    t += [("공제내역", 50, 670, 10)]
    for i, (k, v) in enumerate([("국민연금", pension), ("건강보험", health), ("장기요양보험", ltc), ("고용보험", emp), ("소득세", tax), ("공제합계", ded)]):
        t += [(k, 50 + i * 85, 653, 9), (f(v), 50 + i * 85, 638, 9)]
    t += [("실수령액", 50, 610, 10), (f(gross - ded), 120, 610, 10)]
    t += [("감사합니다.", 250, 560, 10), ("가나다의원", 255, 544, 10)]
    return t


def text_pdf(path, months, background=None):
    c = canvas.Canvas(path, pagesize=A4)
    for y, m in months:
        if background:
            c.drawImage(ImageReader(background()), 0, 0, W, H)
        for s, x, yy, size in slip(y, m):
            c.setFont("Malgun", size)
            c.drawString(x, yy, s)
        c.showPage()
    c.save()


def scan_pdf(path, months, dpi=200):
    k = dpi / 72
    pages = []
    for y, m in months:
        img = Image.new("L", (int(W * k), int(H * k)), 255)
        d = ImageDraw.Draw(img)
        for s, x, yy, size in slip(y, m):
            d.text((x * k, (H - yy - size) * k), s, fill=0, font=ImageFont.truetype(FONT, int(size * k)))
        img = img.rotate(0.4, fillcolor=255)  # 스캔처럼 살짝 기울임
        pages.append(img.convert("RGB"))
    pages[0].save(path, save_all=True, append_images=pages[1:], resolution=dpi)


def noise_jpeg(quality=95):
    def make():
        img = Image.effect_noise((1240, 1754), 60).convert("RGB")
        img = Image.blend(img, Image.new("RGB", img.size, (255, 255, 255)), 0.85)
        buf = io.BytesIO()
        img.save(buf, "JPEG", quality=quality)
        buf.seek(0)
        return buf
    return make


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    text_pdf(os.path.join(OUT, "text.pdf"), [(2026, m) for m in range(1, 13)])
    scan_pdf(os.path.join(OUT, "scan.pdf"), [(2026, m) for m in range(1, 4)])
    text_pdf(os.path.join(OUT, "large.pdf"), [(y, m) for y in (2025, 2026) for m in range(1, 13)], background=noise_jpeg())
    # 브라우저 자동 업로드(10MB 제한)로도 시험할 수 있는 큰 PDF: 이미지가 무거운 12쪽, 글자만 있는 240쪽(2007~2026년)
    text_pdf(os.path.join(OUT, "large-9mb.pdf"), [(2026, m) for m in range(1, 13)], background=noise_jpeg(88))
    text_pdf(os.path.join(OUT, "many-pages.pdf"), [(y, m) for y in range(2007, 2027) for m in range(1, 13)])
    for n in ("text.pdf", "scan.pdf", "large.pdf", "large-9mb.pdf", "many-pages.pdf"):
        print(n, os.path.getsize(os.path.join(OUT, n)) // 1024, "KB")
