#!/usr/bin/env python3
"""Generate SecretGuard Pro Gumroad cover (1280x720), thumbnail (600x600) and quick-start PDF."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from reportlab.lib.pagesizes import A4
from reportlab.lib.colors import HexColor
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "store-assets"
OUT.mkdir(parents=True, exist_ok=True)
FONTS = Path("/workspace/.fonts")

EXTRA = str(FONTS / "Pretendard-ExtraBold.ttf")
BOLD = str(FONTS / "Pretendard-Bold.ttf")
SEMI = str(FONTS / "Pretendard-SemiBold.ttf")
MED = str(FONTS / "Pretendard-Medium.ttf")
REG = str(FONTS / "Pretendard-Regular.ttf")


def font(path, size):
    return ImageFont.truetype(path, size)


def vertical_gradient(w, h, top=(11, 18, 32), bottom=(13, 74, 86)):
    img = Image.new("RGB", (w, h), top)
    px = img.load()
    for y in range(h):
        t = y / max(1, h - 1)
        r = int(top[0] + (bottom[0] - top[0]) * t)
        g = int(top[1] + (bottom[1] - top[1]) * t)
        b = int(top[2] + (bottom[2] - top[2]) * t)
        for x in range(w):
            px[x, y] = (r, g, b)
    return img


def glow(base, center, radius, color=(52, 211, 153), alpha=110):
    layer = Image.new("RGBA", base.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    cx, cy = center
    d.ellipse((cx - radius, cy - radius, cx + radius, cy + radius), fill=(*color, alpha))
    layer = layer.filter(ImageFilter.GaussianBlur(radius // 2))
    base.alpha_composite(layer)


def shield_points(cx, cy, w, h):
    return [
        (cx, cy - h * 0.50),
        (cx + w * 0.46, cy - h * 0.36),
        (cx + w * 0.46, cy + h * 0.06),
        (cx + w * 0.34, cy + h * 0.32),
        (cx, cy + h * 0.50),
        (cx - w * 0.34, cy + h * 0.32),
        (cx - w * 0.46, cy + h * 0.06),
        (cx - w * 0.46, cy - h * 0.36),
    ]


def draw_guard_glyph(draw, cx, cy, size):
    """Shield + keyhole + scan line = the SecretGuard mark."""
    outer = shield_points(cx, cy, size * 0.92, size * 1.06)
    draw.polygon(outer, fill=(248, 250, 252, 255))
    inner = shield_points(cx, cy, size * 0.78, size * 0.92)
    draw.polygon(inner, fill=(15, 23, 42, 255))
    draw.ellipse((cx - size * 0.11, cy - size * 0.22, cx + size * 0.11, cy), fill=(52, 211, 153, 255))
    draw.polygon(
        [(cx - size * 0.06, cy - size * 0.07), (cx + size * 0.06, cy - size * 0.07), (cx + size * 0.09, cy + size * 0.22), (cx - size * 0.09, cy + size * 0.22)],
        fill=(52, 211, 153, 255),
    )
    draw.rectangle((cx - size * 0.38, cy + size * 0.03, cx + size * 0.38, cy + size * 0.09), fill=(56, 189, 248, 235))
    draw.ellipse((cx + size * 0.26, cy + size * 0.24, cx + size * 0.46, cy + size * 0.44), fill=(16, 185, 129, 255))


def draw_code_card(draw, x, y, w, h, size):
    """Small code window with a redacted line."""
    draw.rounded_rectangle((x, y, x + w, y + h), radius=int(size * 0.05), fill=(15, 23, 42, 210), outline=(148, 163, 184, 90), width=max(2, int(size * 0.004)))
    lx = x + w * 0.08
    widths = [0.52, 0.34, 0.44, 0.26]
    colors = [(148, 163, 184, 200), (56, 189, 248, 230), (248, 113, 113, 220), (52, 211, 153, 220)]
    for i, (wf, col) in enumerate(zip(widths, colors)):
        yy = y + h * (0.20 + 0.19 * i)
        draw.rounded_rectangle((lx, yy, lx + w * wf, yy + max(5, int(h * 0.085))), radius=4, fill=col)
    # [REDACTED] pill on the red line
    pill_x = lx + w * 0.44
    pill_y = y + h * 0.495
    pill_f = font(SEMI, int(h * 0.11))
    draw.text((pill_x, pill_y), "[REDACTED]", font=pill_f, fill=(248, 113, 113, 255))


def make_cover():
    W, H = 1280, 720
    base = vertical_gradient(W, H).convert("RGBA")
    glow(base, (1120, 90), 380, (52, 211, 153), 110)
    glow(base, (110, 660), 330, (56, 189, 248), 70)
    glow(base, (1000, 620), 230, (16, 185, 129), 50)

    dots = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dd = ImageDraw.Draw(dots)
    for gx in range(40, W, 40):
        for gy in range(40, H, 40):
            dd.ellipse((gx - 1, gy - 1, gx + 1, gy + 1), fill=(148, 163, 184, 35))
    base.alpha_composite(dots)

    draw = ImageDraw.Draw(base)
    draw.rounded_rectangle((76, 96, 406, 624), radius=36, fill=(15, 23, 42, 150), outline=(148, 163, 184, 70), width=2)
    draw_guard_glyph(draw, 241, 270, 168)
    draw_code_card(draw, 118, 400, 246, 176, 128)

    draw.text((466, 92), "V S   C O D E   /   C U R S O R   /   W I N D S U R F", font=font(SEMI, 22), fill=(147, 197, 253, 255))
    draw.text((466, 136), "SecretGuard Pro", font=font(EXTRA, 92), fill=(255, 255, 255, 255))
    draw.text((470, 258), "Real-time API Key &", font=font(BOLD, 50), fill=(226, 232, 240, 255))
    draw.text((470, 318), "Secret Leak Blocker", font=font(BOLD, 50), fill=(226, 232, 240, 255))

    draw.text((470, 400), "Catch API keys, tokens and secrets as you type —", font=font(REG, 26), fill=(203, 213, 225, 255))
    draw.text((470, 436), "redact in one click, scan the workspace, block leaks in Git.", font=font(REG, 26), fill=(203, 213, 225, 255))

    pills = ["48+ patterns", "Entropy detection", "Pre-commit guard", "Audit reports"]
    px = 470
    py = 500
    for text in pills:
        f = font(SEMI, 21)
        tw = draw.textlength(text, font=f)
        w = int(tw + 34)
        if px + w > W - 44:
            px = 470
            py += 54
        draw.rounded_rectangle((px, py, px + w, py + 44), radius=22, fill=(16, 185, 129, 60), outline=(110, 231, 183, 160), width=2)
        draw.text((px + 17, py + 9), text, font=f, fill=(236, 253, 245, 255))
        px += w + 10

    badge = "$19 one-time lifetime license"
    f = font(BOLD, 24)
    tw = draw.textlength(badge, font=f)
    bx = W - tw - 78
    draw.rounded_rectangle((bx - 20, 628, W - 48, 680), radius=26, fill=(16, 185, 129, 220))
    draw.text((bx, 640), badge, font=f, fill=(6, 40, 28, 255))

    out = OUT / "secretguard-pro-cover-1280x720.png"
    base.convert("RGB").save(out, "PNG", optimize=True)
    print("wrote", out)
    return base.convert("RGB")


def make_thumbnail():
    W = H = 600
    img = vertical_gradient(W, H, (11, 18, 32), (13, 74, 86)).convert("RGBA")
    glow(img, (480, 80), 260, (52, 211, 153), 120)
    glow(img, (100, 540), 240, (56, 189, 248), 75)
    draw = ImageDraw.Draw(img)
    draw_guard_glyph(draw, 300, 210, 210)
    title = "SecretGuard Pro"
    f = font(EXTRA, 58)
    tw = draw.textlength(title, font=f)
    draw.text(((W - tw) / 2, 420), title, font=f, fill=(255, 255, 255, 255))
    sub = "Real-time API Key & Secret Leak Blocker"
    f2 = font(MED, 23)
    tw2 = draw.textlength(sub, font=f2)
    draw.text(((W - tw2) / 2, 502), sub, font=f2, fill=(203, 213, 225, 255))
    out = OUT / "secretguard-pro-thumbnail-600x600.png"
    img.convert("RGB").save(out, "PNG", optimize=True)
    print("wrote", out)


def make_quickstart_pdf():
    out = OUT / "SecretGuard-Pro-Quickstart.pdf"
    doc = SimpleDocTemplate(
        str(out),
        pagesize=A4,
        leftMargin=20 * mm,
        rightMargin=20 * mm,
        topMargin=18 * mm,
        bottomMargin=18 * mm,
        title="SecretGuard Pro — Quick Start & License Activation",
        author="Ohtoson",
    )
    styles = getSampleStyleSheet()
    title = ParagraphStyle("TitleX", parent=styles["Title"], fontName="Helvetica-Bold", fontSize=24, leading=28, textColor=HexColor("#111827"), spaceAfter=4)
    sub = ParagraphStyle("SubX", parent=styles["Normal"], fontName="Helvetica", fontSize=11, leading=15, textColor=HexColor("#4b5563"), spaceAfter=14)
    h2 = ParagraphStyle("H2X", parent=styles["Heading2"], fontName="Helvetica-Bold", fontSize=14, leading=18, textColor=HexColor("#0f766e"), spaceBefore=12, spaceAfter=6)
    body = ParagraphStyle("BodyX", parent=styles["Normal"], fontName="Helvetica", fontSize=10.5, leading=15, textColor=HexColor("#111827"), spaceAfter=6)
    small = ParagraphStyle("SmallX", parent=styles["Normal"], fontName="Helvetica", fontSize=9, leading=12.5, textColor=HexColor("#6b7280"))

    story = []
    story.append(Paragraph("SecretGuard Pro", title))
    story.append(Paragraph("Real-time API Key &amp; Secret Leak Blocker for VS Code, Cursor and Windsurf — Quick Start &amp; License Activation", sub))

    story.append(Paragraph("1. Install the extension", h2))
    story.append(Paragraph(
        "In VS Code (or Cursor / Windsurf) open <b>Extensions</b>, search for <b>SecretGuard</b> and click <b>Install</b> — or download "
        "<b>secretguard-1.0.0.vsix</b> from the GitHub releases (github.com/gaiceson/secretguard-vscode/releases) or use the copy included "
        "with this purchase and install it via <b>Extensions → … → Install from VSIX…</b> "
        "(CLI: <font face='Courier'>code --install-extension secretguard-1.0.0.vsix</font>).", body))

    story.append(Paragraph("2. What works for free", h2))
    story.append(Paragraph(
        "SecretGuard scans as you type, paste and save. Suspected secrets get a squiggle and appear in the Problems panel. "
        "Put the cursor on a finding and open the lightbulb (<font face='Courier'>Ctrl/Cmd + .</font>) to pick a one-click Quick Fix: "
        "<b>Replace with [REDACTED]</b> or <b>Replace with process.env.&lt;NAME&gt;</b>. The variable name is taken from the surrounding "
        "assignment (for example <font face='Courier'>const stripeSecretKey = \"…\"</font> becomes "
        "<font face='Courier'>process.env.STRIPE_SECRET_KEY</font>).", body))
    story.append(Paragraph(
        "Free commands: <b>SecretGuard: Scan Current File</b>, <b>SecretGuard: Scan Open Tabs</b> and "
        "<b>SecretGuard: Fix All Issues in Current File</b>. Detection covers 48 built-in patterns (AI providers, cloud keys, "
        "GitHub/GitLab/npm/PyPI tokens, Stripe/Shopify keys, Slack/Discord/Telegram webhooks, JWTs, private key blocks, database URIs "
        "with passwords and more) plus Shannon-entropy detection for unknown high-entropy strings.", body))

    story.append(Paragraph("3. Activate SecretGuard Pro", h2))
    story.append(Paragraph(
        "Your Gumroad receipt includes a unique license key (format <font face='Courier'>XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX</font>). "
        "In VS Code open the Command Palette and run <b>SecretGuard: Activate Pro License…</b>, paste the key and press Enter. "
        "The status bar switches to <b>SecretGuard Pro</b> and every Pro feature unlocks immediately.", body))
    story.append(Paragraph(
        "SecretGuard verifies the key with Gumroad's License API (api.gumroad.com) at most once every 24 hours using "
        "<font face='Courier'>increment_uses_count=false</font>. A verified license is cached for <b>7 days offline</b>: if Gumroad "
        "cannot be reached, Pro stays active during that grace period. Refunded, disputed or charged-back purchases lock immediately.", body))

    story.append(Paragraph("What your Pro license unlocks", h2))
    features = [
        ["Feature", "What it does"],
        ["Scan Workspace", "Scan every text file in the workspace (respects .secretguardignore) and list findings in the Problems panel"],
        ["Scan Git Staged Changes", "Check exactly what is about to be committed (staged content only)"],
        ["Pre-commit secret guard", "Install a Git pre-commit hook that blocks commits containing secrets; remove it with one command"],
        [".secretguardignore", "gitignore-style ignore patterns plus rule:<id> lines to disable individual rules"],
        ["Custom regex rules", "Add your own secret patterns (name + regex + severity) via command or the secretguard.customRules setting"],
        ["Security audit report", "Export a Markdown or JSON report with summary, per-rule counts, masked previews and recommendations"],
    ]
    table = Table(
        [[Paragraph(f"<b>{a}</b>" if i == 0 else a, body), Paragraph(f"<b>{b}</b>" if i == 0 else b, body)] for i, (a, b) in enumerate(features)],
        colWidths=[42 * mm, 126 * mm],
    )
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), HexColor("#ecfdf5")),
        ("TEXTCOLOR", (0, 0), (-1, 0), HexColor("#065f46")),
        ("GRID", (0, 0), (-1, -1), 0.4, HexColor("#d1d5db")),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]))
    story.append(table)
    story.append(Spacer(1, 8))

    story.append(Paragraph("Quick command reference", h2))
    for cmd, desc in [
        ("SecretGuard: Scan Current File / Scan Open Tabs", "Free — scan the active file or every open tab"),
        ("SecretGuard: Fix All Issues in Current File", "Free — bulk replace findings in the active file"),
        ("SecretGuard: Scan Workspace (Pro)", "Pro — workspace-wide scan"),
        ("SecretGuard: Scan Git Staged Changes (Pro)", "Pro — scan staged changes before committing"),
        ("SecretGuard: Install / Remove Pre-commit Guard (Pro)", "Pro — manage the .git/hooks/pre-commit guard"),
        ("SecretGuard: Open/Create .secretguardignore (Pro)", "Pro — create or edit the ignore file"),
        ("SecretGuard: Manage Custom Regex Rules (Pro)", "Pro — add, list or remove custom patterns"),
        ("SecretGuard: Export Security Audit Report (Pro)", "Pro — write a Markdown or JSON report"),
        ("SecretGuard: Activate Pro License… / Verify License Now / Remove License Key", "Manage your Gumroad license"),
    ]:
        story.append(Paragraph(f"<font face='Helvetica-Bold'>{cmd}</font> — {desc}", body))

    story.append(Paragraph("Using .secretguardignore and custom rules", h2))
    story.append(Paragraph(
        "Create <font face='Courier'>.secretguardignore</font> at the workspace root. Paths use gitignore-style patterns; "
        "<font face='Courier'>rule:&lt;rule-id&gt;</font> lines disable individual rules (the rule id appears in parentheses in "
        "diagnostics and reports):", body))
    story.append(Paragraph("node_modules/\ndist/\n*.lock\nrule:generic-password-assignment", ParagraphStyle("CodeX", parent=body, fontName="Courier", fontSize=9, leading=12.5, leftIndent=8)))
    story.append(Paragraph(
        "Custom regex rules (Pro) live in settings — <font face='Courier'>secretguard.customRules</font> — as objects with "
        "<font face='Courier'>name</font>, <font face='Courier'>pattern</font> (JavaScript regex without slashes; prefix with "
        "<font face='Courier'>(?i)</font> for case-insensitive matching) and <font face='Courier'>severity</font> "
        "(<font face='Courier'>error</font> or <font face='Courier'>warning</font>). The pre-commit guard reads the same rules from "
        "<font face='Courier'>.vscode/settings.json</font>.", body))

    story.append(Paragraph("Troubleshooting", h2))
    story.append(Paragraph(
        "<b>\"That license key was not recognized\"</b> — copy the full key from your Gumroad receipt and check for extra spaces. "
        "Keys look like <font face='Courier'>XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX</font>.", body))
    story.append(Paragraph(
        "<b>Offline for more than 7 days</b> — connect to the internet and run <b>SecretGuard: Verify License Now</b> to refresh the cache.", body))
    story.append(Paragraph(
        "<b>A commit was blocked</b> — open the printed file:line and replace the secret with [REDACTED] or an environment variable, "
        "stage the change and commit again. Add a path or rule to <font face='Courier'>.secretguardignore</font>, or bypass once with "
        "<font face='Courier'>git commit --no-verify</font>.", body))
    story.append(Paragraph(
        "<b>Too many warnings from generic rules?</b> — disable a noisy rule with a <font face='Courier'>rule:</font> line in "
        "<font face='Courier'>.secretguardignore</font> or raise <font face='Courier'>secretguard.entropyThreshold</font>.", body))

    story.append(Spacer(1, 10))
    story.append(Paragraph(
        "SecretGuard is MIT-licensed open source; Pro is a one-time $19 lifetime license that unlocks the Pro features above. "
        "No telemetry. The only network call is Gumroad license verification. "
        "Product page: gaiceson.gumroad.com/l/secretguard-pro · Repository: github.com/gaiceson/secretguard-vscode", small))

    doc.build(story)
    print("wrote", out)


if __name__ == "__main__":
    make_cover()
    make_thumbnail()
    make_quickstart_pdf()
