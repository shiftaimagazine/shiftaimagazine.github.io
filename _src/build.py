# SHIFT AI 매거진 정적 사이트 빌드.
# 순서: python3 _src/assemble.py → python3 _src/build.py → node _src/prerender.js  (한 번에: sh _src/build.sh)
import json, os, re, html, hashlib, datetime
from PIL import Image, ImageDraw, ImageFont

SRC = os.path.dirname(os.path.abspath(__file__)) + '/'
OUT = os.path.dirname(SRC.rstrip('/')) + '/'
SITE = 'https://shiftaimagazine.com'
IG = 'https://www.instagram.com/shift_ai_magazine/'
D = json.load(open(SRC + 'build/data.json'))
A, T, C, DY, TERMS = D['ARTICLES'], D['TUTORIALS'], D['COLUMNS'], D['DAILY'], D['TERMS']
byId = {a['id']: a for a in A}
esc = lambda s: html.escape(str(s or ''), quote=True)
view = lambda n: open(SRC + 'views/' + n + '.html').read()

# ---- 정적 조각 ----
def fix_links(s):
    s = s.replace('href="#home"', 'href="/"')
    s = re.sub(r'href="#(news|tutorial|column|daily|dict|about)"', r'href="/\1/"', s)
    return s

FOLLOWBOX = view('follow-box').strip()
# 주간 메일 구독(11/4 공지, 시행 11/11): _src/newsletter/config.json. 구독 서버 주소(api)가 있고 시작일(start)이 지났을 때만 구독 칸을 넣는다.
# 구독 칸은 모든 페이지 맨 아래(바닥글 바로 위, page() 가 넣음). 팝업은 app.js 가 이 칸의 양식을 복사해 띄운다. 서버·발송은 _src/newsletter/ (SETUP.md)
NL = json.load(open(SRC + 'newsletter/config.json'))
NL_API = (NL.get('api') or '').rstrip('/')
assert not NL_API or re.fullmatch(r'https://[a-z0-9.-]+(/[A-Za-z0-9._/-]*)?', NL_API), ('newsletter api 주소 형식', NL_API)
NL_LIVE = bool(NL_API) and datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).date() >= datetime.date.fromisoformat(NL['start'])
SUBBOX = view('subscribe-box').strip().replace('{API}', html.escape(NL_API, quote=True)) if NL_LIVE else ''
# 알림 띠(머리말 위, 11/3~): 최근 7일(12/28 전에는 14일) 안에 나온 무료 도구를 알린다. 없으면 띠를 뺀다.
def _josa(w, a, b):  # 받침 있으면 a(과·이), 없으면 b(와·가)
    c = w.strip()[-1:]
    return w + (a if c and '가' <= c <= '힣' and (ord(c) - 0xAC00) % 28 else b)
def _annc():
    tl = json.load(open(SRC + 'news/tools.json')); tl.sort(key=lambda t: t['date'], reverse=True)
    if not tl: return ''
    d0 = tl[0]['date']; now = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).date()
    if (now - datetime.date.fromisoformat(d0)).days > 7: return ''
    new = [t for t in tl if t['date'] == d0]; nm = [re.sub(r'\s*\(.*?\)\s*$', '', t['title']) for t in new]
    if len(new) == 1: msg, href = f'새 무료 도구 {_josa(nm[0], "이", "가")} 나왔습니다', new[0]['href']
    elif len(new) == 2: msg, href = f'새 무료 도구 2개, {_josa(nm[0], "과", "와")} {_josa(nm[1], "이", "가")} 나왔습니다', '/tools/'
    else: msg, href = f'새 무료 도구 {len(new)}개가 나왔습니다', '/tools/'
    return f'<a class="annc bleed" href="{href}" data-ev="annc:{href}"><span class="nb">NEW</span><span>{esc(msg)}</span><span class="go">써 보기 <span class="ar">→</span></span></a>'
header = fix_links(view('header')).replace('<!--ANNC-->', _annc())
# 머리말 '팔로우' 메뉴: 주간 메일이 시작되면(NL_LIVE) 맨 아래에 '주간 메일'을 더한다
_folmail = ('<a role="menuitem" href="/subscribe/" data-ev="follow:mail"><i class="fi fi-ml" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="m3.8 7 8.2 6 8.2-6"/></svg></i>'
            '<span><b>주간 메일</b><small>월요일 아침, 지난주 AI 소식 한 통</small></span></a>') if NL_LIVE else ''
assert '<!--FOLMAIL-->' in header; header = header.replace('<!--FOLMAIL-->', _folmail)
footer = fix_links(view('footer'))
assert '/privacy/' in footer and '<!--ANNC-->' not in header
if NL_LIVE:
    _fg = '<div class="fgrp"><span>팔로우</span>'
    assert _fg in footer; footer = footer.replace(_fg, _fg + '<a href="/subscribe/">주간 메일</a>', 1)

def with_follow(v, before='</main>'):
    i = v.rindex(before); return v[:i] + FOLLOWBOX + '\n' + v[i:]

home = fix_links(view('home'))
# 홈(11/5 리디자인)에는 팔로우 상자를 넣지 않는다(머리말 '팔로우'·바닥 링크로 대신)
_ng = sum(1 for g in json.load(open(SRC + 'news/guides.json'))['guides'] if g.get('page'))
home = home.replace('AI 길잡이 전체 <span class="ar">→</span>', f'AI 길잡이 {_ng}개 <span class="ar">→</span>')
about = fix_links(view('about'))

STATIC = {
    'home': home,
    'news': with_follow(fix_links(view('news'))),
    'tutorial': with_follow(fix_links(view('tutorial'))),
    'daily': with_follow(fix_links(view('daily'))),
    'dict': fix_links(view('dict')),
    'about': about,
    'privacy': view('privacy'),
    'search': view('search'),
    'tools': with_follow(fix_links(view('tools'))),
    'prompts': with_follow(fix_links(view('prompts'))),
}  # 판정 모아보기(/verdict/)는 11/29 뺐다 — 옛 주소는 아래 _goto 로 /news/ 에 넘긴다

# ---- 공유 이미지(og) ----
os.makedirs(OUT + 'og', exist_ok=True)
FONT_B = '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'
FONT_R = '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'
def border(im):
    w, h = im.size; px = []
    for box in [(0, 0, w, 3), (0, h - 3, w, h), (0, 0, 3, h), (w - 3, 0, w, h)]:
        px += list(im.crop(box).getdata())
    px.sort(key=sum); return px[len(px) // 2]
def og_from(src, name):
    out = f'og/{name}.jpg'
    if os.path.exists(OUT + out) and os.path.getmtime(OUT + out) > os.path.getmtime(OUT + src): return out
    im = Image.open(OUT + src).convert('RGB'); W, H = 1200, 630
    r = min(W / im.width, H / im.height); nw, nh = round(im.width * r), round(im.height * r)
    c = Image.new('RGB', (W, H), border(im)); c.paste(im.resize((nw, nh), Image.LANCZOS), ((W - nw) // 2, (H - nh) // 2))
    c.save(OUT + out, 'JPEG', quality=84, optimize=True, progressive=True); return out
def og_brand():
    out = 'og/site.jpg'; W, H = 1200, 630
    c = Image.new('RGB', (W, H), (255, 255, 255)); d = ImageDraw.Draw(c)
    logo = Image.open(OUT + 'img/logo-wide.webp').convert('RGBA'); s = 520 / logo.width
    logo = logo.resize((520, round(logo.height * s)), Image.LANCZOS); c.paste(logo, ((W - 520) // 2, 150), logo)
    fb = ImageFont.truetype(FONT_B, 50, index=1); fr = ImageFont.truetype(FONT_R, 28, index=1)
    t1 = 'AI 소식은 짧게, 쓰는 법은 끝까지'; t2 = '검색 말고 SHIFT · 일하는 사람을 위한 AI 매거진'
    y = 150 + logo.height + 56
    d.text(((W - d.textlength(t1, font=fb)) / 2, y), t1, font=fb, fill=(17, 18, 20))
    d.text(((W - d.textlength(t2, font=fr)) / 2, y + 78), t2, font=fr, fill=(111, 112, 118))
    d.rectangle((0, H - 10, W, H), fill=(162, 59, 44))
    c.save(OUT + out, 'JPEG', quality=86, optimize=True); return out
OG_SITE = og_brand() if os.path.exists(FONT_B) or not os.path.exists(OUT + 'og/site.jpg') else 'og/site.jpg'
img_of = lambda a: (a.get('image') or {}).get('src') or 'img/logo.webp'
def col_img(c):
    if c.get('image') and c['image'].get('src'): return c['image']['src']
    return img_of(byId[c['rel']]) if c.get('rel') in byId else 'img/logo.webp'
def day_img(d):
    its = [byId[i] for i in d['items'] if i in byId]
    lead = byId.get(d.get('lead')) or its[0]
    return img_of(lead)

# favicon
lg = Image.open(OUT + 'img/brand/icon-512.png').convert('RGBA')  # 11/6~ 새 로고(노란 둥근 사각 + 검정 화살표)
for size, name in [(64, 'favicon.png'), (180, 'apple-touch-icon.png')]:
    bg = Image.new('RGBA', lg.size, (255, 255, 255, 255)); bg.alpha_composite(lg)
    bg.convert('RGB').resize((size, size), Image.LANCZOS).save(OUT + name, 'PNG', optimize=True)

# ---- 공유 자산 ----
os.makedirs(OUT + 'assets', exist_ok=True)
data_js = ''.join(f'const {k} = {json.dumps(v, ensure_ascii=False)};\n' for k, v in D.items()) + f'const FOLLOWBOX = {json.dumps(FOLLOWBOX, ensure_ascii=False)};\n'
app_js = open(SRC + 'app.js').read()
css = open(SRC + 'site.css').read()

# 휴대폰 글자 크기(11/3~): 컴퓨터 화면은 그대로 두고, 폭 640px 이하에서만 글자를 한 단계씩 키운다.
# 기준: 보그 코리아 모바일(본문 16px·줄 간격 1.62, 목록 제목 16px, 날짜 12~14px), 구글 뉴스 모바일(제목 16px, 출처·시간 12px).
# 크기 이력: 기사 본문 17(처음) → 18(1차) → 19(2차) → 21.5(3차, 너무 큼) → 18(4차, 현재).
# site.css 의 font-size 규칙을 같은 선택자·같은 순서로 다시 적어 덧붙이므로, 새 규칙을 써도 자동으로 따라간다.
# 11/3 4차(현재): 기사 본문 18px 기준. 컴퓨터 본문 17px → 18px 와 같은 비율(×18/17)로 모두 키우고 0.5px 단위로 맞춤.
# 다만 아주 작은 글자(12px 이하)는 읽히도록 13px 아래로 내려가지 않게 한다.
MOBILE_MAP = {10.5: 13, 11: 13, 11.5: 13, 12: 13, 12.5: 13.5, 13: 14, 13.5: 14.5, 14: 15, 14.5: 15.5, 15: 16, 15.5: 16.5,
              16: 17, 16.5: 17.5, 17: 18, 17.5: 18.5, 18: 19, 18.5: 19.5, 19: 20, 20: 21, 21: 22, 22: 23.5, 23: 24.5,
              24: 25.5, 26: 27.5, 27: 28.5, 28: 29.5}
# 길게 읽는 튜토리얼 설명은 기사 본문 바로 아래 17px, 첫 화면 검색칸 17px
MOBILE_FIX = {'.tcard b': 17, '.article .body': 18, '.tut-page .how': 17, '.tut-page .pr .pt': 17, '.tut-page .quick ol': 17,
              '.tut-page .limits ul': 17, '.hsearch input': 17}
MOBILE_SKIP = re.compile(r'\.annc \.nb|\.tglyph|kbd|\.chev|\.fword|\.hero h1|\.hstats b|\.hsearch kbd|\.sicon|\.cover|\.og-')
def mobile_type(src):
    out, cur, buf = [], None, []
    def flush():
        if buf: out.append('@media (max-width:%spx){%s}' % (cur, ''.join(buf)))
    def walk(text, cond):
        nonlocal cur, buf
        i = 0
        while i < len(text):
            j = text.find('{', i)
            if j < 0: break
            head = text[i:j].strip()
            if head.startswith('@'):  # @media 는 안으로 들어가고, @keyframes 같은 다른 묶음은 통째로 건너뜀
                d, k = 1, j + 1
                while d: d += {'{': 1, '}': -1}.get(text[k], 0); k += 1
                if head.startswith('@media'): walk(text[j + 1:k - 1], head[6:].strip())
                i = k; continue
            k = text.index('}', j); body = text[j + 1:k]; i = k + 1
            m = re.search(r'font-size:\s*([0-9.]+)px', body) or re.search(r'(?:^|;)\s*font:\s*(?:[a-z0-9 ]+\s)?([0-9.]+)px', body)
            if not m or MOBILE_SKIP.search(head): continue
            v = float(m.group(1)); nv = MOBILE_FIX.get(head, MOBILE_MAP.get(v))
            if nv is None or nv == v: continue
            if re.search(r'(?<![-\w])(height|width):\s*\d+px', body): nv = min(nv, v + 1)  # 지름이 정해진 동그라미·작은 칸은 1px만
            # 휴대폰(폭 360~640)에 걸리는 조건만: 조건 없음, max-width, 색·동작 설정. min-width·print 는 건너뜀
            w = 640
            if cond:
                if 'min-width' in cond or 'print' in cond: continue
                mw = re.search(r'max-width:\s*(\d+)px', cond)
                if mw: w = min(640, int(mw.group(1)))
                if 'prefers-' in cond: continue
            if w != cur: flush(); cur, buf = w, []
            buf.append('%s{font-size:%gpx}' % (head, nv))
    walk(re.sub(r'/\*.*?\*/', '', src, flags=re.S), '')
    flush()
    gen = '\n'.join(out)
    assert gen.count('{') == gen.count('}') and not re.search(r'\}[^{}]*[@}][^{}]*\{font-size', gen), '휴대폰 글자 크기 규칙이 깨짐'
    return src + '\n/* ---- 휴대폰 글자 크기: build.py mobile_type() 가 만든 부분 ---- */\n' + gen + '\n'
# '휴대폰 가독성' 묶음(11/4~)은 크기를 직접 정한 것이라, 자동으로 키운 규칙보다 뒤에 와야 한다(같은 선택자면 뒤가 이김)
_m0, _m1 = '/* ---- 휴대폰 가독성(11/4~)', '/* ---- 휴대폰 가독성 끝 ---- */'
if _m0 in css:
    _i, _j = css.index(_m0), css.index(_m1) + len(_m1)
    _late, css = css[_i:_j], css[:_i] + css[_j:]
    css = mobile_type(css) + '\n' + _late + '\n'
else:
    css = mobile_type(css)
open(OUT + 'assets/data.js', 'w').write(data_js)
open(OUT + 'assets/app.js', 'w').write(app_js)
open(OUT + 'assets/site.css', 'w').write(css)
theme_js = open(SRC + 'theme.js').read(); open(OUT + 'assets/theme.js', 'w').write(theme_js)
# 무료 도구 스크립트(_src/widgets/*.js → assets/)
WIDGET_VER = {}
for _f in sorted(os.listdir(SRC + 'widgets')) if os.path.isdir(SRC + 'widgets') else []:
    if _f.endswith('.js'):
        _w = open(SRC + 'widgets/' + _f).read(); open(OUT + 'assets/' + _f, 'w').write(_w); WIDGET_VER[_f] = hashlib.sha1(_w.encode()).hexdigest()[:8]
VER = hashlib.sha1((data_js + app_js + css + theme_js).encode()).hexdigest()[:8]

VERIFY = (open(SRC + 'verify-meta.html').read().strip() + '\n') if os.path.exists(SRC + 'verify-meta.html') else ''
FONTS = '<link rel="preconnect" href="https://fonts.googleapis.com">\n<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n<link rel="stylesheet" id="gfont" media="print" href="https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;700;800&family=Inter:wght@400;500;600;700;800&display=swap">\n<noscript><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;700;800&family=Inter:wght@400;500;600;700;800&display=swap"></noscript>'   # 11/12 속도: 글꼴 CSS(약 92KB, 남의 서버)가 첫 그리기를 막지 않게 media=print 로 받고 theme.js 가 받아지는 순간 화면에 적용(모바일 LCP 6.0초의 원인 둘 중 하나)
# 방문 통계: GoatCounter(쿠키 없음, IP 저장 안 함). 개인정보처리방침 7일 전 공지 약속에 따라 시행일부터 센다. 미리 그리기(prerender)·로컬에서는 안 셈.
GC_CODE, GC_START = 'shiftai', '2026-11-03T00:00:00+09:00'
# 채널 표시(11/3): 주소의 ?from=th|ig|yt 또는 utm_source 가 있으면 들어온 곳을 쓰레드·인스타·유튜브로 센다(앱 안 브라우저는 들어온 곳을 안 넘겨줌).
# 보안 점검(11/2): 통계 스크립트는 우리 서버(/lib/goatcounter/count.js)에서 내려보내고, 불러오는 코드도 바깥 파일로 둔다(페이지 안 스크립트 없음 → CSP 로 막을 수 있게).
GC_URL = f'https://{GC_CODE}.goatcounter.com' if GC_CODE else ''
if GC_CODE:
    open(OUT + 'assets/stats.js', 'w').write('(function(){if(navigator.webdriver||location.hostname!=="shiftaimagazine.com"||Date.now()<Date.parse("' + GC_START + '"))return;'
        'var f=(new URLSearchParams(location.search).get("utm_source")||new URLSearchParams(location.search).get("from")||"").toLowerCase(),M={th:"threads",threads:"threads",ig:"instagram",instagram:"instagram",reels:"instagram",reel:"instagram",yt:"youtube",youtube:"youtube",shorts:"youtube"};'
        'if(M[f])window.goatcounter={referrer:"https://www."+M[f]+".com/"};'
        'var go=function(){var s=document.createElement("script");s.async=true;s.dataset.goatcounter="' + GC_URL + '/count";s.src="/lib/goatcounter/count.js";document.head.appendChild(s)};'
        # 보안 점검(11/29): 구독 확정 링크(/subscribe/?t=…)의 토큰 앞부분은 이메일 주소를 base64 로 담고 있다. count.js 는 주소의 ?뒤(location.search)를 통째로 보내므로,
        # 이 페이지에서는 app.js 가 주소에서 토큰을 지운 뒤(DOMContentLoaded 는 defer 스크립트가 다 돈 다음) 세게 한다 → 이메일이 통계 서버로 가지 않는다.
        'if(location.pathname.indexOf("/subscribe")===0&&new URLSearchParams(location.search).has("t"))document.addEventListener("DOMContentLoaded",go);else go()})();\n')
ANALYTICS = '<script defer src="/assets/stats.js"></script>\n' if GC_CODE else ''
# 콘텐츠 보안 정책(CSP): GitHub Pages 는 응답 머리를 못 바꾸므로 <meta> 로 건다. 우리 서버·구글 글꼴·통계 주소 밖으로는 스크립트를 불러오거나 데이터를 보내지 못한다.
#  'wasm-unsafe-eval' = 글자 인식(tesseract)·HEIC 변환의 WebAssembly, blob: = 그 작업용 워커. 페이지 안 <script> 는 JSON-LD(실행 안 되는 데이터)뿐.
CSP = ("default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; "
       f"img-src 'self' data: blob:{' ' + GC_URL if GC_URL else ''}; connect-src 'self'{' ' + GC_URL if GC_URL else ''}{' ' + re.match(r'https://[^/]+', NL_API).group(0) if NL_LIVE else ''}; worker-src 'self' blob:; media-src 'self' blob:; "
       "object-src 'none'; frame-src 'none'; base-uri 'self'; form-action 'self'; upgrade-insecure-requests")
SECMETA = f'<meta http-equiv="Content-Security-Policy" content="{CSP}">\n<meta name="referrer" content="strict-origin-when-cross-origin">\n'
# HEIC 변환 라이브러리(heic-to, libheif 를 Emscripten 으로 옮긴 것)는 작업용 워커 안에서 문자열을 코드로 바꿔 실행한다 → 그 라이브러리를 쓰는 두 페이지만 'unsafe-eval' 을 연다.
SECMETA_EVAL = SECMETA.replace("script-src 'self' 'wasm-unsafe-eval'", "script-src 'self' 'wasm-unsafe-eval' 'unsafe-eval'")
def kst(date, time='09:00'): return f'{date}T{time}:00+09:00'
# 수정 기록(news/updates.json, 11/3~): 고친 날짜를 dateModified·사이트맵에, 도구 페이지는 페이지 끝에 '수정 기록'
UPD = {k: sorted(v) for k, v in (json.load(open(SRC + 'news/updates.json')) if os.path.exists(SRC + 'news/updates.json') else {}).items() if not k.startswith('_')}
def modd(path, date, time='09:00'):  # 마지막으로 고친 날(없으면 처음 올린 날)
    u = UPD.get(path); return kst(u[-1][0]) if u and u[-1][0] > date else kst(date, time)
def upd_box(path):
    u = UPD.get(path)
    if not u: return ''
    ymd = lambda d: f"{int(d[:4])}년 {int(d[5:7])}월 {int(d[8:])}일"
    return '<div class="upd"><b>수정 기록</b><ul>' + ''.join(f'<li><time datetime="{d}">{ymd(d)}</time> {esc(t)}</li>' for d, t in u) + '</ul></div>\n'
# 구조화 데이터(JSON-LD) 도우미
LD = lambda *xs: ''.join(f'<script type="application/ld+json">{json.dumps(x, ensure_ascii=False)}</script>\n' for x in xs)
def crumbs(*items):  # (이름, 경로) … → BreadcrumbList (첫 화면이 맨 앞)
    its = [('SHIFT AI', '/')] + list(items)
    return {'@context': 'https://schema.org', '@type': 'BreadcrumbList',
            'itemListElement': [{'@type': 'ListItem', 'position': i + 1, 'name': n, 'item': SITE + u} for i, (n, u) in enumerate(its)]}
BRAND_ALT = ['SHIFT AI', 'SHIFT AI 매거진', '시프트 AI 매거진', '시프트 AI', 'SHIFT AI Magazine']
# 12/11 같은 매체 한 이름: 모든 쪽의 발행처가 첫 화면 NewsMediaOrganization 과 같은 @id 를 가리킨다(구글이 한 매체로 묶게).
ORG_ID = SITE + '/#org'
PUBLISHER = {'@type': 'NewsMediaOrganization', '@id': ORG_ID, 'name': 'SHIFT AI MAGAZINE', 'url': SITE + '/', 'logo': {'@type': 'ImageObject', 'url': SITE + '/img/brand/logo-800.png'}}
AUTHOR = {'@type': 'Organization', 'name': 'SHIFT AI 편집부', 'url': SITE + '/about/'}

def page(path, route, title, desc, main, og, typ='website', extra='', robots='index,follow,max-image-preview:large', secmeta=None):
    url = SITE + path
    # 11/12 속도: 본문 끝 스크립트(data·app)는 defer 로 — 글과 그림이 먼저 그려지고 스크립트는 뒤에서 받는다(모바일 첫 그리기·LCP).
    # 도구 페이지처럼 머리에 defer 위젯 스크립트가 있는 페이지는 실행 순서(app.js → 위젯)가 바뀌면 안 되므로 예전 그대로 둔다.
    _df = '' if '<script defer src="/assets/' in extra else ' defer'
    canon = '' if path == '/404-tmp/' else f'<link rel="canonical" href="{url}">\n'   # 12/21: 404 쪽은 canonical 없이(없는 주소 /404-tmp/ 를 가리키던 것)
    doc = f'''<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
{secmeta or SECMETA}<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<base href="/">
<title>{esc(title)}</title>
<meta name="description" content="{esc(desc)}">
{canon}<meta property="og:site_name" content="SHIFT AI MAGAZINE">
<meta property="og:locale" content="ko_KR">
<meta property="og:type" content="{typ}">
<meta property="og:title" content="{esc(title)}">
<meta property="og:description" content="{esc(desc)}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{SITE}/{og}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="{esc(title)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#FFFFFF">
<script src="/assets/theme.js?v={VER}"></script>
<meta name="robots" content="{robots}">
{VERIFY}{extra}{ANALYTICS}<link rel="icon" type="image/png" href="/favicon.png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="alternate" type="application/rss+xml" title="SHIFT AI" href="/feed.xml">
{FONTS}
<link rel="stylesheet" href="/assets/site.css?v={VER}">
</head>
<body data-route="{route}" id="top">
{header}
<div class="wrap">
{main}
{SUBBOX if NL_LIVE and route != 'subscribe' else ''}</div>
{footer}
<div class="toast" id="toast" role="status"></div>
<script src="/assets/data.js?v={VER}"{_df}></script>
<script src="/assets/app.js?v={VER}"{_df}></script>
</body>
</html>
'''
    # 작업 메모(<!-- -->)는 방문자 페이지 소스에 남기지 않는다(11/7~)
    doc = re.sub(r'[ \t]*<!--(?!\[).*?-->[ \t]*\n?', '', doc, flags=re.S)
    d = OUT + path.strip('/'); os.makedirs(d, exist_ok=True) if path != '/' else None
    open((d + '/' if path != '/' else OUT) + 'index.html', 'w').write(doc)
    PAGES.append(path)

PAGES = []
TAG = '검색 말고 SHIFT — AI 소식은 짧게, 쓰는 법은 끝까지'
HOME_LD = [{'@context': 'https://schema.org', '@type': 'WebSite', '@id': SITE + '/#website', 'name': 'SHIFT AI MAGAZINE', 'alternateName': BRAND_ALT, 'url': SITE + '/', 'inLanguage': 'ko',
            'publisher': {'@id': ORG_ID},
            'potentialAction': {'@type': 'SearchAction', 'target': SITE + '/search/?q={search_term_string}', 'query-input': 'required name=search_term_string'}},
           {'@context': 'https://schema.org', '@type': 'NewsMediaOrganization', '@id': ORG_ID, 'name': 'SHIFT AI MAGAZINE', 'alternateName': BRAND_ALT, 'url': SITE + '/', 'logo': SITE + '/img/brand/logo-800.png', 'email': 'shiftai.magazine@gmail.com',
            'description': '일하는 사람을 위한 한국어 AI 매거진. 결과부터 보여 주는 튜토리얼과 가입 없이 쓰는 무료 도구를 만들고, 매주 AI 소식을 원문부터 확인해 전합니다.', 'inLanguage': 'ko', 'foundingDate': '2026-10',
            # 12/11 신뢰 정보: 소개 페이지의 각 절(#principles · #sources · #corrections · #funding · #contact · #team)을 가리킨다. 절 id 를 바꾸면 여기도.
            'publishingPrinciples': SITE + '/about/#principles', 'verificationFactCheckingPolicy': SITE + '/about/#sources', 'correctionsPolicy': SITE + '/about/#corrections',
            'ownershipFundingInfo': SITE + '/about/#funding', 'actionableFeedbackPolicy': SITE + '/about/#contact', 'masthead': SITE + '/about/#team',
            'sameAs': [IG, 'https://www.threads.com/@shift_ai_magazine', 'https://www.youtube.com/channel/UCWzwTQoe0q2IdwZV6BuopVw']}]
HOME_EXTRA = ''.join(f'<script type="application/ld+json">{json.dumps(x, ensure_ascii=False)}</script>\n' for x in HOME_LD)
page('/', 'home', 'SHIFT AI MAGAZINE(시프트 AI 매거진) — 일하는 사람을 위한 AI 매거진', 'AI 소식은 짧게, 쓰는 법은 끝까지. 회의록·메일·엑셀에 바로 쓰는 튜토리얼과 프롬프트, 설치 없이 쓰는 무료 AI 도구, 매주 고른 AI 뉴스를 싣습니다. 챗GPT·클로드·제미나이 소식은 원문부터 확인합니다.', STATIC['home'], OG_SITE, 'website', HOME_EXTRA)
_NPROMPT = sum(1 for t in T for it in t['items'] if it.get('prompt')) + sum(1 for t in T if (t.get('master') or {}).get('prompt'))
LISTS = {'news': ('AI 뉴스 — 이번 주 인공지능 소식', '매주 금요일에 고른 AI 뉴스와 인공지능 기사. 회사 발표·논문·공식 게시물 같은 원문을 읽고 쓰며, 모든 기사 끝에 원문 링크가 있습니다.'),
         'tutorial': ('튜토리얼 — 따라만 하면 되는 챗GPT·AI 활용법', '따라만 하면 되는 순서에 챗GPT·클로드·제미나이에 복사해서 쓰는 프롬프트를 붙였습니다. 메일 답장·회의록 정리·엑셀 수식부터 n8n 업무 자동화·클로드 코드 설정까지, 공식 문서로 확인한 것만 씁니다.'),
         'daily': ('데일리 이슈 — 한 장으로 보는 AI 뉴스', '그 주에 고른 AI 뉴스를 한 장에 모았습니다. 제목 한 줄과 요점 세 줄, 소식 목록과 숫자를 한 번에 봅니다.'),
         'dict': ('AI 사전 — AI 용어 뜻 쉽게 풀이', f'AI 용어 {len(TERMS)}개의 뜻을 쉬운 말로 풀었습니다. 에이전트·RAG·MCP·토큰 같은 AI 용어부터 API·GPU 같은 IT 용어, 클로드·챗GPT·제미나이 같은 제품 이름까지 관련 기사와 함께 봅니다.'),
         'tools': (f"무료 AI 도구 {len(D.get('TOOLS', []))}가지 — 설치·가입 없이 브라우저에서 바로", 'JPG PDF 변환, PDF JPG 변환, 한글 HWP·워드·PPT 텍스트 변환, 표로 차트 만들기, 프롬프트 저장·점검, AI 답변 서식 정리, 사진 위치정보 지우기, 이미지 압축·인스타 사이즈 자르기, PDF 합치기·나누기, 엑셀 마크다운 표 변환, 프롬프트 비교, 유료 프로그램 무료 대체 찾기, 글자 수·토큰 세기, HEIC JPG 변환, 이미지 텍스트 추출(OCR), AI 티 검사기, 프롬프트 생성기, 개인정보 마스킹, AI API 요금 계산기, 실시간 번역 자막을 설치·가입 없이 무료로 씁니다. 넣은 사진과 글은 내 브라우저 안에서만 처리합니다.'),
         'prompts': (f"복붙 프롬프트 모음 {_NPROMPT}개 — 챗GPT·클로드·제미나이에 바로 쓰는 업무 프롬프트", f"메일 답장, 회의록 정리, 긴 자료 요약, 이력서·자기소개서 검토, 엑셀 수식, 공부까지 바로 복사해 쓰는 프롬프트 {_NPROMPT}개를 주제별로 모았습니다. 챗GPT·클로드·제미나이에 그대로 붙여 넣으면 됩니다."),
         'about': ('소개', 'SHIFT AI MAGAZINE은 일하는 사람을 위한 AI 매거진입니다. 결과부터 보여 주는 튜토리얼, 설치 없이 쓰는 무료 도구, 원문으로 확인한 AI 소식을 씁니다.'),
         'privacy': ('개인정보처리방침', 'SHIFT AI 매거진 개인정보처리방침. 회원가입이 없고, 무료 도구에 넣은 파일과 글은 내 브라우저 안에서만 처리합니다. 방문 통계와 주간 메일 구독에 쓰는 정보, 보관 기간, 연락처를 적었습니다.')}
LIST_NAME = {'prompts': '복붙 프롬프트 모음', 'news': 'AI 뉴스', 'tutorial': '튜토리얼', 'daily': '데일리 이슈', 'dict': 'AI 사전', 'tools': '무료 도구', 'about': '소개', 'privacy': '개인정보처리방침'}
TERMSET = {'@type': 'DefinedTermSet', 'name': 'SHIFT AI AI 사전', 'url': SITE + '/dict/', 'inLanguage': 'ko'}
for r, (t, ds) in LISTS.items():
    xs = [crumbs((LIST_NAME[r], f'/{r}/'))]
    if r == 'dict': xs.append({'@context': 'https://schema.org', **TERMSET, 'description': ds,
                               'hasDefinedTerm': [{'@type': 'DefinedTerm', 'name': x['t'], 'url': f"{SITE}/dict/{x['s']}/"} for x in TERMS]})
    if r == 'prompts':
        _pl = [(f"{t['id'][2:]}-all", '통째로 맡기는 프롬프트: ' + t['title']) for t in T if (t.get('master') or {}).get('prompt')] + \
              [(f"{t['id'][2:]}-{i + 1}", it['h']) for t in T for i, it in enumerate(t['items']) if it.get('prompt')]
        xs.append({'@context': 'https://schema.org', '@type': 'CollectionPage', 'name': '복붙 프롬프트 모음', 'url': SITE + '/prompts/', 'inLanguage': 'ko', 'publisher': PUBLISHER,
                   'mainEntity': {'@type': 'ItemList', 'numberOfItems': len(_pl), 'itemListElement': [{'@type': 'ListItem', 'position': i + 1, 'name': n, 'url': f"{SITE}/prompts/#{k}"} for i, (k, n) in enumerate(_pl)]}})
    if r == 'tools': xs.append({'@context': 'https://schema.org', '@type': 'ItemList', 'name': 'SHIFT AI 무료 AI 도구',
                                'itemListElement': [{'@type': 'ListItem', 'position': i + 1, 'url': SITE + x['href'], 'name': x['title']} for i, x in enumerate(D.get('TOOLS', []))]})
    if r == 'about': xs.append({'@context': 'https://schema.org', '@type': 'AboutPage', 'name': 'SHIFT AI 소개', 'url': SITE + '/about/', 'about': {k: v for k, v in PUBLISHER.items()}})
    page(f'/{r}/', r, f'{t} · SHIFT AI', ds, STATIC[r], OG_SITE, 'website', LD(*xs))

ART = '<main id="v-article"></main>'
# 주간 메일 구독 페이지(/subscribe/): 구독 신청 + 확인 메일 링크(?t=)로 들어와 구독을 확정하는 곳. 구독을 열기 전에는 첫 화면으로 넘긴다.
# 메일 견본(11/11~): 실제 발송과 같은 코드(newsletter/send.py)로 가장 최근 한 주(월~일) 기사로 메일을 만들어 구독 페이지에 보여 준다.
#  '보냈다'고 적지 않는다(기사가 적어 건너뛴 주, 편집부가 고른 주가 있을 수 있음). 같은 내용을 메일 모양 그대로 /subscribe/sample/ 에도 둔다(검색 제외).
def _mail_sample():
    import importlib.util
    sp = importlib.util.spec_from_file_location('nl_mail', SRC + 'newsletter/mail.py'); S = importlib.util.module_from_spec(sp); sp.loader.exec_module(S)
    TL = D.get('TOOLS', [])
    today = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).date()
    send = today - datetime.timedelta(days=today.weekday())
    for _ in range(4):
        P_ = S.pick(send, A, DY, T, TL)
        if P_['hot'] and len(P_['week']) >= int(NL.get('min_articles', 4)): break
        send -= datetime.timedelta(days=7)
    else: return ''
    M = S.build_mail(send, A, DY, T, TL)
    subject, body, text, hot, rest, tools, tuts = (M[k] for k in ('subject', 'html', 'text', 'hot', 'rest', 'tools', 'tuts'))
    lab = S.week_label(P_['mon']); intro = text.split('\n')[3]
    def li(i, x):
        return (f'<li><span class="msk">{i:02d} · {esc(x["cat"])}</span>'
                f'<a href="/news/{x["id"]}/">{esc(x["title"])}</a><p>{esc(x["hook"])}</p></li>')
    more = ' · '.join(f'‘{n}’ {len(x)}개' for n, x in (('SHIFT AI 무료 도구', tools), ('따라 해 볼 튜토리얼', tuts), ('한 줄로 보는 다른 소식', rest)) if x)
    box = (f'<section class="mailsample" id="sample" aria-label="주간 메일 견본">\n  <div class="sec"><h2>이런 메일이 갑니다</h2></div>\n'
           f'  <p class="msnote">{lab} 기사로 만든 견본입니다. 실제 메일도 같은 틀로 갑니다.</p>\n'
           f'  <div class="msframe"><div class="mshead"><span>제목</span>{esc(subject)}</div>\n  <p class="msintro">{esc(intro)}</p>\n'
           f'  <ol class="mslist">{"".join(li(i + 1, x) for i, x in enumerate(hot))}</ol>\n'
           + (f'  <p class="msmore">이어서 {more}가 실립니다.</p>\n' if more else '')
           + '  </div>\n  <p class="mslink"><a href="/subscribe/sample/" data-ev="subscribe:sample-full">메일 모양 그대로 보기</a></p>\n</section>')
    full = re.sub(r'\?utm_source=newsletter&amp;utm_medium=email&amp;utm_campaign=weekly-[0-9-]+', '', body).replace('{{{RESEND_UNSUBSCRIBE_URL}}}', '#')
    assert 'utm_' not in full and 'RESEND_' not in full, '메일 견본 정리 실패'
    full = full.replace('<head><meta charset="utf-8">', f'<head><meta charset="utf-8"><meta name="robots" content="noindex,follow"><link rel="canonical" href="{SITE}/subscribe/">', 1)
    full = re.sub(r'<title>.*?</title>', '', full, count=1).replace('</head>', '<title>주간 메일 견본 · SHIFT AI</title></head>', 1)
    full = re.sub(r'(<body[^>]*>)', lambda m: m.group(1) + f'<div style="background:#111214;color:#fff;font-size:14px;line-height:1.6;padding:10px 16px;text-align:center">견본 · {lab} 기사로 만든 메일 모습입니다. <a href="/subscribe/" style="color:#fff;font-weight:700">구독 페이지로 돌아가기</a></div>', full, count=1)
    os.makedirs(OUT + 'subscribe/sample', exist_ok=True); open(OUT + 'subscribe/sample/index.html', 'w').write(full)
    return box
if NL_LIVE:
    _sv = view('subscribe').replace('<!--SUBBOX-->', SUBBOX, 1)
    assert SUBBOX in _sv
    try: _smp = _mail_sample()
    except Exception as e: print('알림: 메일 견본을 못 만듦 →', repr(e)[:200]); _smp = ''
    assert '<!--SAMPLE-->' in _sv; _sv = _sv.replace('<!--SAMPLE-->', _smp, 1)
    page('/subscribe/', 'subscribe', '주간 메일 구독 — 매주 월요일 이번 주 AI 핫 이슈 · SHIFT AI',
         '한 주 동안 나온 AI 소식 중 꼭 볼 것만 골라 매주 월요일 아침 7시에 메일 한 통으로 보냅니다. 기사마다 요약과 원문 링크. 무료이고 언제든 해지할 수 있습니다.',
         _sv.replace('</div>\n</main>', FOLLOWBOX + '\n</div>\n</main>'), OG_SITE, 'website', LD(crumbs(('주간 메일 구독', '/subscribe/'))))
else:
    os.makedirs(OUT + 'subscribe', exist_ok=True)
    open(OUT + 'subscribe/index.html', 'w').write(f'<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>SHIFT AI</title><link rel="canonical" href="{SITE}/"><meta name="robots" content="noindex,follow"><meta http-equiv="refresh" content="0; url=/"><script>location.replace("/")</script></head><body><a href="/">SHIFT AI</a></body></html>\n')
# 칼럼 목록은 AI 뉴스 안의 '칼럼' 분류로 옮김 → 예전 주소 /column/ 은 그쪽으로 넘긴다
_go = '/news/?cat=%EC%B9%BC%EB%9F%BC'
os.makedirs(OUT + 'column', exist_ok=True)
open(OUT + 'column/index.html', 'w').write(f'''<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><title>칼럼 · SHIFT AI</title>
<link rel="canonical" href="{SITE}{_go}"><meta name="robots" content="noindex,follow">
<meta http-equiv="refresh" content="0; url={_go}"><script>location.replace("{_go}")</script></head>
<body><a href="{_go}">칼럼 보기</a></body></html>
''')
# 주소가 바뀐 글: 예전 주소 → 새 주소 (_src/news/redirects.json {"/news/옛-id/": "/news/새-id/"})
_rp = SRC + 'news/redirects.json'
for _old, _new in (json.load(open(_rp)) if os.path.exists(_rp) else {}).items():
    assert _old.startswith('/') and _old.endswith('/') and _new.startswith('/'), ('redirects 형식', _old, _new)
    os.makedirs(OUT + _old.strip('/'), exist_ok=True)
    open(OUT + _old.strip('/') + '/index.html', 'w').write(f'''<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><title>SHIFT AI</title>
<link rel="canonical" href="{SITE}{_new}"><meta name="robots" content="noindex,follow">
<meta http-equiv="refresh" content="0; url={_new}"><script>location.replace("{_new}")</script></head>
<body><a href="{_new}">새 주소로 이동</a></body></html>
''')
for a in A:
    og = og_from(img_of(a), 'a-' + a['id'])
    ld = {'@context': 'https://schema.org', '@type': 'NewsArticle', 'headline': a['title'], 'description': a['hook'],
          'image': [f'{SITE}/{og}'], 'datePublished': kst(a['date'], a.get('time') or '09:00'), 'dateModified': modd(f"/news/{a['id']}/", a['date'], a.get('time') or '09:00'),
          'author': AUTHOR, 'publisher': PUBLISHER, 'isAccessibleForFree': True,
          'mainEntityOfPage': f"{SITE}/news/{a['id']}/", 'articleSection': a['cat'], 'inLanguage': 'ko'}
    if a.get('terms'): ld['keywords'] = ', '.join(a['terms'])
    if a.get('sources'): ld['isBasedOn'] = [u for _, u in a['sources']][:6]
    extra = (f'<meta property="article:published_time" content="{kst(a["date"], a.get("time") or "09:00")}">\n'
             f'<meta property="article:section" content="{esc(a["cat"])}">\n'
             + LD(ld, crumbs(('AI 뉴스', '/news/'), (a['title'], f"/news/{a['id']}/"))))
    page(f"/news/{a['id']}/", 'a-' + a['id'], f"{a['title']} · SHIFT AI", a['hook'], ART, og, 'article', extra)
# 12/8 AI 검색(구글 AI 개요 등): 튜토리얼 화면에 이미 보이는 '필요한 것 · 걸리는 시간 · 왜 필요한가요 · 빠르게 하는 법 · 할 수 없는 것'을
#  질문-답(FAQPage)으로도 낸다. 새 글은 쓰지 않는다(화면과 구조화 데이터가 늘 같게).
def tut_faq(t):
    def _c(x):
        return re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', '', str(x or ''))).strip()
    nm = _c(t['title'])
    qa = []
    need = []
    if t.get('tools'): need.append(f"필요한 것: {_c(t['tools'])}.")
    if t.get('time'): need.append(f"걸리는 시간: {_c(t['time'])}.")
    if need: qa.append((f"{nm}: 무엇이 필요하고 얼마나 걸리나요?", ' '.join(need)))
    if t.get('why'): qa.append((f"{nm}: 왜 필요한가요?", _c(t['why'])))
    ql = (t.get('quick') or {}).get('lines') or []
    if ql: qa.append((f"{nm}: 가장 빨리 하는 방법은?", ' '.join(_c(x) for x in ql)))
    if t.get('limits'): qa.append((f"{nm}: AI로 할 수 없는 것은?", ' '.join(_c(x) for x in t['limits'])))
    qa = [(q, a) for q, a in qa if a]
    if not qa: return []
    return [{'@context': 'https://schema.org', '@type': 'FAQPage',
             'mainEntity': [{'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': a}} for q, a in qa]}]
for t in T:
    og = og_from(t['thumb'], t['id']); u = f"/tutorial/{t['id'][2:]}/"
    ld = {'@context': 'https://schema.org', '@type': 'TechArticle', 'headline': t['title'], 'description': t['deck'], 'image': [f'{SITE}/{og}'],
          'datePublished': kst(t['date']), 'dateModified': modd(u, t['date']), 'author': AUTHOR, 'publisher': PUBLISHER, 'isAccessibleForFree': True,
          'mainEntityOfPage': SITE + u, 'articleSection': '튜토리얼 · ' + (t.get('cat') or ''), 'keywords': ', '.join(t.get('tool') or []), 'inLanguage': 'ko',
          'proficiencyLevel': t.get('level') or '입문'}
    if t.get('sources'): ld['citation'] = [x for _, x in t['sources']][:8]
    page(u, t['id'], f"{t['title']} · SHIFT AI 튜토리얼", t['deck'], ART, og, 'article',
         f'<meta property="article:published_time" content="{kst(t["date"])}">\n' + LD(ld, crumbs(('튜토리얼', '/tutorial/'), (t['title'], u)), *tut_faq(t)))
for c in C:
    og = og_from(col_img(c), c['id']); u = f"/column/{c['id'][2:]}/"
    ld = {'@context': 'https://schema.org', '@type': 'OpinionNewsArticle', 'headline': c['title'], 'description': c['deck'], 'image': [f'{SITE}/{og}'],
          'datePublished': kst(c['date']), 'dateModified': modd(u, c['date']), 'author': AUTHOR, 'publisher': PUBLISHER, 'isAccessibleForFree': True,
          'mainEntityOfPage': SITE + u, 'articleSection': '칼럼', 'inLanguage': 'ko'}
    page(u, c['id'], f"{c['title']} · SHIFT AI 칼럼", c['deck'], ART, og, 'article',
         f'<meta property="article:published_time" content="{kst(c["date"])}">\n' + LD(ld, crumbs(('AI 뉴스', '/news/'), ('칼럼', '/news/?cat=%EC%B9%BC%EB%9F%BC'), (c['title'], u))))
for d in DY:
    og = og_from(day_img(d), 'd-' + d['date']); u = f"/daily/{d['date']}/"
    y, m, dd = d['date'].split('-'); name = f"{int(y)}년 {int(m)}월 {int(dd)}일 AI 데일리 뉴스"
    its = [byId[i] for i in d['items'] if i in byId]
    ld = {'@context': 'https://schema.org', '@type': 'CollectionPage', 'name': f"{name} — {d['title']}", 'description': d.get('summary') or ' / '.join(d['three']),
          'url': SITE + u, 'datePublished': kst(d['date'], '07:00'), 'image': [f'{SITE}/{og}'], 'inLanguage': 'ko', 'publisher': PUBLISHER,
          'mainEntity': {'@type': 'ItemList', 'itemListElement': [{'@type': 'ListItem', 'position': i + 1, 'url': f"{SITE}/news/{a['id']}/", 'name': a['title']} for i, a in enumerate(its)]}}
    ddesc = d.get('summary') or ' / '.join(d['three'])
    if len(ddesc) < 90: ddesc += ' 이날 소식: ' + ' · '.join(a['title'] for a in its[:3])
    page(u, 'd-' + d['date'], f"{name} — {d['title']} · SHIFT AI", ddesc[:300], ART, og, 'article',
         LD(ld, crumbs(('데일리 이슈', '/daily/'), (name, u))))
# AI 사전 용어마다 한 페이지(/dict/<s>/, 10/29~): "RAG 뜻" 같은 검색, 회사·제품 이름은 관련 소식 모음
TERM_START = '2026-10-29'
termLast = {}
for t in TERMS:
    u = f"/dict/{t['s']}/"; arts = [byId[i] for i in t['arts'] if i in byId]; brand = t['g'] == '제품·회사'
    en = f"({t['en']})" if t.get('en') and t['en'] != t['t'] else ''
    # 11/11: 이름에 이미 괄호가 있으면(공익법인(PBC) …) 괄호를 겹치지 않고 영어 이름을 뒤에 둔다. 한글 용어는 설명에 '영어로 …' 를 넣는다("에이전트 영어로" 같은 검색).
    par = '(' in t['t'] and bool(en); ko = bool(en) and bool(re.search('[가-힣]', t['t']))
    ent = '' if t.get('en', '').lower() in t['t'].lower() else t['en'] + ', '   # 린(Lean) 처럼 이름에 영어가 이미 있으면 다시 적지 않는다
    if par: title = (f"{t['t']} — {ent}뜻과 최신 소식" if brand and arts else f"{t['t']} 뜻 — {ent}쉽게 풀이한 AI 용어") + ' · SHIFT AI 사전'
    else: title = (f"{t['t']}{en} — 뜻과 최신 소식" if brand and arts else f"{t['t']}{en} 뜻 — 쉽게 풀이한 AI 용어") + ' · SHIFT AI 사전'
    head = (f"{t['t']}{'' if par else en}: " if brand else f"{t['t']} 뜻(영어로 {t['en']}): " if ko and ent else f"{t['t']}{'' if par else en} 뜻: ")
    desc = head + t['d'] + (f" 관련 기사 {len(arts)}건을 함께 모았습니다." if arts else ' SHIFT AI 사전에서 쉬운 말로 풀었습니다.')
    ld = {'@context': 'https://schema.org', '@type': 'DefinedTerm', 'name': t['t'], 'description': t['d'], 'url': SITE + u, 'inDefinedTermSet': TERMSET, 'inLanguage': 'ko'}
    if t.get('en') and t['en'] != t['t']: ld['alternateName'] = t['en']
    if arts: ld['subjectOf'] = [{'@type': 'NewsArticle', 'headline': a['title'], 'url': f"{SITE}/news/{a['id']}/"} for a in arts[:10]]
    og = og_from(img_of(arts[0]), 'a-' + arts[0]['id']) if arts else OG_SITE
    termLast[u] = max([a['date'] for a in arts] + [TERM_START])
    _fq = (t.get('more') or {}).get('faq') or []
    _fqld = [{'@context': 'https://schema.org', '@type': 'FAQPage', 'mainEntity': [{'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': re.sub(r'href="/', f'href="{SITE}/', x)}} for q, x in _fq]}] if _fq else []
    if t.get('more'): termLast[u] = max(termLast[u], '2026-11-11')
    page(u, 'w-' + t['s'], title, desc, ART, og, 'article' if arts else 'website', LD(ld, crumbs(('AI 사전', '/dict/'), (t['t'], u)), *_fqld))

# 404
nf = '''<main id="v-404"><div class="notfound narrow"><h1>찾는 페이지가 없습니다</h1><p>주소가 바뀌었거나 지워진 글입니다. 아래에서 다시 찾아보세요.</p>
<div class="acts"><a class="btn" href="/">첫 화면</a><a class="ghost" href="/news/">AI 뉴스</a><a class="ghost" href="/daily/">데일리 이슈</a></div></div></main>'''
page('/404-tmp/', '404', '페이지를 찾을 수 없습니다 · SHIFT AI', 'SHIFT AI 매거진', nf, OG_SITE, 'website', '', 'noindex,follow')
PAGES.remove('/404-tmp/')
# 무료 도구: 목록 + 도구마다 한 페이지(검색 노출용 설명·구조화 데이터)
TOOLS = D.get('TOOLS', [])
# 검색 노출(11/2): 도구마다 사람들이 실제로 검색하는 이름(이미지 텍스트 추출, 개인정보 마스킹, 프롬프트 생성기 …)을 제목·설명·다른 이름에 넣는다.
#  자주 묻는 질문은 화면에 보이는 views/tool-<id>.html 의 <section class="tfaq"> 에서 읽어 FAQPage 로도 낸다(화면과 구조화 데이터가 늘 같게).
_NPR = len(json.load(open(SRC + 'news/ai_prices.json'))['models']) if os.path.exists(SRC + 'news/ai_prices.json') else 0
AI_JS = ('asr.js', 'bg-remove.js', 'upscale.js', 'id-photo.js')
TOOL_SEO = {
    # 12/12 파일 변환기 5개: 검색어마다 한 쪽(PNG JPG 변환 · MP4 MP3 변환 · 동영상 GIF · 엑셀 CSV 변환 · 챗GPT 워드 변환)
    'image-convert': dict(js='image-convert.js', title='PNG JPG 변환 무료 — WebP JPG 변환·SVG PNG 변환, 이미지 확장자 여러 장 한 번에(업로드 없이)',
                desc='PNG를 JPG로, JPG를 PNG로, WebP를 JPG·PNG로, SVG를 PNG로 바꾸는 무료 이미지 확장자 변환입니다. 50장까지 넣으면 바로 바뀌고 ZIP으로 한 번에 받으며, 파비콘(ICO)도 만듭니다. 그림은 서버에 올리지 않고 브라우저 안에서만 바꿉니다.',
                alt=['PNG JPG 변환', 'JPG PNG 변환', 'WebP JPG 변환', 'WebP PNG 변환', '이미지 확장자 변환', 'SVG PNG 변환', 'PNG ICO 변환'],
                feat=['PNG·JPG·WebP·GIF·BMP·AVIF·SVG·ICO 열기', 'JPG·PNG·WebP·ICO로 저장', '50장 한 번에·ZIP', 'JPG·WebP 화질 조절', 'JPG로 바꿀 때 투명한 곳 바탕색 고르기', 'SVG를 2배·4배로 선명하게', '파비콘 16·32·48·256픽셀 한 파일', '캡처 붙여 넣기(Ctrl+V)', '사진 정보(EXIF·위치) 빼고 저장']),
    'mp4-to-mp3': dict(js='mp3.js', title='MP4 MP3 변환 무료 — 동영상에서 소리만 추출, M4A·WAV MP3 변환(업로드 없이)',
                desc='MP4·MOV 동영상에서 소리만 뽑아 MP3로 저장하고, 아이폰 음성 메모(M4A)·WAV·AAC·OGG도 MP3로 바꿉니다. 128·192·320kbps와 모노를 고르고 한 시간짜리 강의 녹음도 되며, 파일은 서버에 올리지 않고 브라우저 안에서 바꿉니다.',
                alt=['MP4 MP3 변환', '동영상 MP3 변환', '영상 소리 추출', 'M4A MP3 변환', 'WAV MP3 변환', '아이폰 녹음 MP3 변환'],
                feat=['MP4·MOV·M4A·WAV·AAC·OGG·WebM·FLAC를 MP3로', '동영상에서 소리만 뽑기', '128·192·320kbps', '녹음·강의용 모노', '긴 파일은 조금씩 읽어 바꾸기(크롬·엣지)', '20개 한 번에·ZIP', '바꾼 MP3 바로 들어 보기']),
    'video-to-gif': dict(js='video-gif.js', title='동영상 GIF 변환 무료 — MP4 움짤 만들기, 원하는 구간만 GIF로(업로드 없이)',
                desc='휴대폰 영상·화면 녹화(MP4·MOV·WebM)에서 원하는 몇 초만 골라 움직이는 GIF로 만듭니다. 가로 크기·초당 장면·속도·반복을 고르면 예상 용량을 먼저 알려 주고, 영상은 서버에 올리지 않고 브라우저 안에서 처리합니다.',
                alt=['동영상 GIF 변환', 'MP4 GIF 변환', '움짤 만들기', 'GIF 만들기', '영상 GIF 만들기'],
                feat=['MP4·MOV·WebM을 GIF로', '시작 위치·길이 고르기(20초까지)', '가로 320·480·720', '초당 8·12·20장면', '1배·1.5배·2배 속도', '계속 반복·한 번만', '예상 용량 미리 보기']),
    # 12/14 GIF → MP4(사용자 '파일 변환기에 GIF→MP4 추가')
    'gif-to-mp4': dict(js='gif-mp4.js', title='GIF MP4 변환 무료 — 움짤 동영상 변환, GIF 용량 줄이기(업로드 없이)',
                desc='GIF(움짤)를 넣으면 바로 MP4 동영상으로 바꿔 용량을 몇 분의 일로 줄입니다. 장면 시간을 그대로 옮기고, 짧은 움짤은 3번 반복이나 10초 채우기로 늘리며, 투명한 곳은 흰색·검정으로 채웁니다. 파일은 서버에 올리지 않고 브라우저 안에서 바꿉니다.',
                alt=['GIF MP4 변환', 'GIF 동영상 변환', '움짤 MP4 변환', 'GIF 용량 줄이기', 'GIF를 동영상으로'],
                feat=['GIF → MP4(H.264)', '장면 시간 그대로', '한 번·3번 반복·10초 채우기', '투명한 곳 흰색·검정', '작은 움짤은 또렷하게 키우기', '줄어든 용량 바로 보기', '20개 한 번에·ZIP']),
    'excel-to-csv': dict(js='excel-csv.js', title='엑셀 CSV 변환 무료 — XLSX CSV 변환, CSV 엑셀 변환, JSON 엑셀 변환(한글 깨짐 없이)',
                desc='엑셀(.xlsx)을 CSV로, CSV를 엑셀로, 엑셀·CSV를 JSON으로, JSON을 엑셀·CSV로 바꿉니다. 엑셀용 UTF-8(BOM)·EUC-KR로 저장해 한글이 깨지지 않고, 시트가 여러 장이면 시트마다 파일을 만듭니다. 파일은 서버에 올리지 않습니다.',
                alt=['엑셀 CSV 변환', 'CSV 엑셀 변환', 'XLSX CSV 변환', 'JSON 엑셀 변환', '엑셀 JSON 변환', 'CSV JSON 변환'],
                feat=['XLSX → CSV·TSV·JSON', 'CSV·TSV → 엑셀·JSON', 'JSON(목록·표·JSON Lines) → 엑셀·CSV', '엑셀용 UTF-8(BOM)·UTF-8·EUC-KR(CP949)', '시트마다 파일·첫 시트만', '0으로 시작하는 번호 지키기', '숫자·날짜는 엑셀 값으로', '20개 한 번에·ZIP']),
    'markdown-to-word': dict(js='md-docx.js', title='챗GPT 답변 워드 변환 무료 — 마크다운 DOCX·PDF 변환, 제목·표·목록 서식 그대로',
                desc='챗GPT·클로드·제미나이 답(마크다운)을 붙여 넣으면 제목·번호 목록·표·굵은 글씨·링크를 살린 워드(.docx)나 PDF 파일로 만듭니다. ** # 기호를 지울 필요가 없고, 한글(한컴오피스)·구글 문서에서도 열립니다. 글은 어디에도 보내지 않습니다.',
                alt=['챗GPT 워드 변환', 'AI 답변 워드 변환', '마크다운 워드 변환', '마크다운 DOCX 변환', 'MD DOCX 변환', '마크다운 PDF 변환', '챗GPT PDF 저장'],
                feat=['마크다운 → 워드(.docx)·PDF', '제목 1~4 스타일(목차·탐색 창)', '워드 자동 번호·글머리 목록', '테두리·머리 줄 있는 표', '굵게·기울임·취소선·코드·링크', '출처 표시·이모지 지우기', '맑은 고딕·바탕·나눔고딕, 10~12pt', 'PDF는 프리텐다드 글꼴로', '미리 보기']),
    # 12/12 PDF 양방향(사용자 요청): 워드·한글·엑셀 → PDF 는 한 위젯(doc-pdf.js), 검색어마다 한 쪽
    'word-to-pdf': dict(js='doc-pdf.js', title='워드 PDF 변환 무료 — DOCX PDF 변환, 워드 없이 여러 파일 한 번에(업로드 없이)',
                desc='워드 문서(.docx)를 넣으면 바로 PDF로 바꿉니다. 글자 모양·목록·표·그림을 옮겨 A4 PDF로 만들고, 워드가 없는 컴퓨터·휴대폰에서도 20개까지 한 번에 바꿉니다. 파일은 서버에 올리지 않고 브라우저 안에서 바꿉니다.',
                alt=['워드 PDF 변환', 'DOCX PDF 변환', '워드 파일 PDF로', '워드 없이 PDF 변환', 'DOCX to PDF'],
                feat=['워드(.docx) → PDF', '글자 색·맞춤·번호 목록·표·그림', '각주는 문서 끝에', 'A4 세로·가로, 글자 크기·여백', '한글·엑셀·텍스트 파일도', '20개 한 번에·ZIP', '첫 쪽 미리 보기', '프리텐다드 글꼴로 어느 기기에서나 같게']),
    'hwp-to-pdf': dict(js='doc-pdf.js', title='한글 PDF 변환 무료 — HWP PDF 변환, HWPX PDF 변환(한글 프로그램 없이, 업로드 없이)',
                desc='한글 문서(.hwp·.hwpx)를 넣으면 바로 PDF로 바꿉니다. 한컴오피스가 없는 회사 컴퓨터·맥·휴대폰에서도 되고, 표·번호 목록·문서 속 사진을 옮겨 A4 PDF로 만듭니다. 파일은 서버에 올리지 않고 브라우저 안에서 바꿉니다.',
                alt=['한글 PDF 변환', 'HWP PDF 변환', 'HWPX PDF 변환', '한글 파일 PDF로', '한글 없이 PDF 변환', '맥 HWP PDF'],
                feat=['HWP·HWPX → PDF', '표·번호 목록·각주', 'HWP·HWPX 속 사진', 'A4 세로·가로, 글자 크기·여백', '워드·엑셀·텍스트 파일도', '20개 한 번에·ZIP', '첫 쪽 미리 보기', '한컴오피스 없이']),
    'excel-to-pdf': dict(js='doc-pdf.js', title='엑셀 PDF 변환 무료 — XLSX PDF 변환, 표를 A4 한 장 너비에 맞춰(업로드 없이)',
                desc='엑셀(.xlsx)·CSV 표를 A4 PDF로 바꿉니다. 쉼표·원 표시·날짜 서식과 칸 색·테두리·합친 칸까지 옮기고, 표가 넓으면 가로 용지로 돌리며, 쪽이 넘어가면 제목 줄을 다시 보여 줍니다. 시트가 여러 장이면 한 PDF에 모두 넣고, 파일은 서버에 올리지 않습니다.',
                alt=['엑셀 PDF 변환', 'XLSX PDF 변환', 'CSV PDF 변환', '엑셀 한 장에 PDF', '엑셀 표 PDF로'],
                feat=['XLSX·CSV·TSV → PDF', '숫자 서식·색·테두리·합친 칸', '열 너비 자동', '넓은 표는 가로 용지', '쪽마다 제목 줄 다시', '시트마다 새 쪽', '20개 한 번에·ZIP', '첫 쪽 미리 보기']),
    # PDF → 워드·엑셀·PPT 는 한 위젯(pdf-out.js), 페이지마다 처음 고른 형식만 다름
    'pdf-to-word': dict(js='pdf-out.js', title='PDF 워드 변환 무료 — PDF DOCX 변환, 글자 고칠 수 있게(업로드 없이)',
                desc='PDF를 넣으면 글자를 고칠 수 있는 워드(.docx) 파일로 바꿉니다. 글자 크기로 제목을, 줄 간격으로 문단을, 글자 자리로 표를 다시 짓고, 모양을 지켜야 하면 쪽마다 그림으로 넣습니다. 파일은 서버에 올리지 않고 브라우저 안에서 바꿉니다.',
                alt=['PDF 워드 변환', 'PDF DOCX 변환', 'PDF 워드로 바꾸기', 'PDF 편집 가능하게', 'PDF to Word'],
                feat=['PDF → 워드(.docx)', '제목·문단·표 다시 짓기', '쪽 모양 그대로(쪽 그림) 방식', '머리말·쪽 번호 빼기', '스캔 PDF는 쪽 그림으로', '10개 한 번에·ZIP', '300쪽까지', '한글(HWP)에서도 열림']),
    'pdf-to-excel': dict(js='pdf-out.js', title='PDF 엑셀 변환 무료 — PDF 표 XLSX 변환, 숫자는 계산되게(업로드 없이)',
                desc='PDF 속 표를 엑셀(.xlsx) 칸에 나눠 넣습니다. 글자 자리로 열을 나누고 1,234 같은 숫자는 엑셀 숫자로 바꾸며, 쪽마다 되풀이되는 머리말·쪽 번호는 뺍니다. 거래 내역·견적서·통계표를 다시 입력하지 않아도 되고, 파일은 서버에 올리지 않습니다.',
                alt=['PDF 엑셀 변환', 'PDF XLSX 변환', 'PDF 표 엑셀로', 'PDF 표 추출', 'PDF to Excel'],
                feat=['PDF 표 → 엑셀(.xlsx)', '글자 자리로 열 나누기', '숫자는 계산되는 숫자로', '0으로 시작하는 번호 지키기', '한 시트에 이어서·쪽마다 시트', '머리말·쪽 번호 빼기', '10개 한 번에·ZIP', '첫 줄 미리 보기']),
    'pdf-to-ppt': dict(js='pdf-out.js', title='PDF PPT 변환 무료 — PDF 파워포인트 PPTX 변환, 쪽마다 슬라이드 한 장(업로드 없이)',
                desc='PDF를 넣으면 쪽마다 슬라이드 한 장이 된 파워포인트(.pptx) 파일로 바꿉니다. 슬라이드 크기는 PDF 비율에 맞추고 모양은 PDF와 똑같아서, 받은 발표 자료를 파워포인트·구글 슬라이드·키노트로 바로 띄울 수 있습니다. 파일은 서버에 올리지 않습니다.',
                alt=['PDF PPT 변환', 'PDF 파워포인트 변환', 'PDF PPTX 변환', 'PDF 슬라이드로', 'PDF to PPT'],
                feat=['PDF → 파워포인트(.pptx)', '쪽마다 슬라이드 한 장', '슬라이드 크기는 PDF 비율대로', '구글 슬라이드·키노트에서 열림', '10개 한 번에·ZIP', '300쪽까지']),
    'id-photo':dict(js='id-photo.js', title='증명사진 만들기 무료 — 여권사진 규격 3.5×4.5·반명함 3×4 자르기, 413×531픽셀·인화용까지',
                desc='휴대폰으로 찍은 사진을 여권·주민등록증·운전면허증용 3.5×4.5cm, 이력서용 반명함 3×4cm, 명함판 5×7cm에 맞춰 자릅니다. 정수리·턱 안내선으로 머리 길이(여권 3.2~3.6cm)를 맞추고 300dpi 사진 한 장(여권 413×531픽셀)과 10×15cm 인화용 한 장으로 저장합니다. 사진은 서버에 올리지 않습니다.',
                alt=['증명사진 만들기', '여권사진 규격', '여권사진 만들기', '반명함 사진 크기', '증명사진 사이즈', '증명사진 배경 바꾸기', '증명사진 인화'],
                feat=['여권·주민등록증·운전면허증 3.5×4.5cm', '반명함 3×4cm·명함판 5×7cm·직접 입력', '얼굴 찾아 정수리·턱 자동 맞춤', '머리 길이·여백·가운데 확인표', '끌어서 옮기기·크기·기울기 조절', '반명함·명함판은 흰색·하늘색·연회색 배경(AI)', '300dpi JPG(여권 413×531픽셀)', '10×15cm 인화용 한 장에 여러 장']),
    'qr-code': dict(js='qr-code.js', title='QR 코드 만들기 무료 — 링크·와이파이·연락처 QR, 로고 넣기, 기간 제한 없음(PNG·SVG)',
                desc='링크·글, 와이파이 접속 정보, 연락처(vCard)를 QR 코드로 만듭니다. 색·둥근 점·가운데 로고를 고르고, 만든 QR을 이 브라우저에서 다시 읽어 확인한 뒤 PNG·SVG로 저장합니다. 우리 서버를 거치지 않는 정적 QR이라 기간이 끝나 멈추지 않고, 가입도 없습니다.',
                alt=['QR 코드 만들기', 'QR코드 생성기', '큐알코드 만들기', '와이파이 QR 코드', 'QR 코드 로고 넣기', '무료 QR 코드'],
                feat=['링크·글 QR', '와이파이 접속 QR(WPA·WEP·비밀번호 없음)', '연락처 QR(vCard)', '네모·둥근 점, 색·투명 바탕', '가운데 로고 넣기(오류 복원 가장 높음)', '만든 QR 다시 읽어 확인', 'PNG(512~2048픽셀)·SVG 저장·그림 복사', '기간 제한 없는 정적 QR']),
    'csv-korean': dict(js='csv-korean.js', title='CSV 한글 깨짐 해결 무료 — 엑셀에서 깨진 CSV를 UTF-8(BOM)·EUC-KR로 변환',
                desc='엑셀로 열면 한글이 깨지는 CSV 파일의 글자 방식(UTF-8·EUC-KR·CP949·UTF-16)을 알아내 엑셀에서 바로 열리는 UTF-8(BOM) 파일로 다시 저장합니다. 은행·관공서 업로드용 EUC-KR(CP949)로도 바꾸고, 엑셀이 잘못 저장한 파일도 되살려 봅니다. 파일은 서버에 올리지 않습니다.',
                alt=['CSV 한글 깨짐', '엑셀 CSV 한글 깨짐', 'CSV 인코딩 변환', 'UTF-8 EUC-KR 변환', 'CSV UTF-8 BOM', 'CP949 변환'],
                feat=['글자 방식 자동 알아내기(UTF-8·BOM·EUC-KR·CP949·UTF-16)', '엑셀용 UTF-8(BOM)로 저장', 'EUC-KR(CP949)로 저장(바뀌지 않는 글자 수 알림)', '엑셀이 잘못 저장한 파일 되살리기', '앞 8줄 미리 보기', '구분 기호 쉼표·탭으로 바꾸기', '20개 한 번에·ZIP']),
    'video-subtitle': dict(js='asr.js', title='영상 자막 자동 생성 무료 — AI가 받아써서 SRT 자막·자막 입힌 MP4로(업로드 없이)',
                desc='릴스·쇼츠·유튜브 영상의 말소리를 AI(Whisper)가 받아써서 시간이 맞는 자막을 만듭니다. 화면에서 고친 뒤 SRT 자막 파일로 받거나 자막을 입힌 MP4로 받습니다. 한국어·영어·일본어·중국어를 받아쓰고, 영상은 서버에 올리지 않습니다.',
                alt=['영상 자막 자동 생성', '자동 자막', '자막 만들기', 'SRT 자막 만들기', '릴스 자막', '쇼츠 자막', '동영상 자막 입히기'],
                feat=['AI 받아쓰기(Whisper, 브라우저 안에서)', '빠르게·정확하게 두 가지', '한국어·영어·일본어·중국어 받아쓰기', '자막 글자·시각 고치기', 'SRT 자막 파일 받기', '자막 입힌 MP4(H.264) 만들기', '자막 자리·크기·모양 고르기', '세로 영상 방향 유지']),
    'audio-to-text': dict(js='asr.js', title='음성 텍스트 변환 무료 — 회의 녹음 받아쓰기, 녹음 파일을 글자로(업로드 없이)',
                desc='회의·강의·인터뷰 녹음 파일(M4A·MP3·WAV·MP4)을 AI(Whisper)가 글자로 받아씁니다. 말한 시각을 함께 적고, 텍스트·SRT로 받거나 회의록 정리 프롬프트와 함께 복사합니다. 녹음은 서버에 올리지 않고 브라우저 안에서 받아씁니다.',
                alt=['음성 텍스트 변환', '녹음 텍스트 변환', '회의 녹음 받아쓰기', '녹취록 만들기', '음성 받아쓰기', 'STT'],
                feat=['AI 받아쓰기(Whisper, 브라우저 안에서)', 'M4A·MP3·WAV·AAC·MP4 녹음', '말한 시각 표시', '쉰 곳에서 문단 나누기', '텍스트(.txt)·자막(.srt) 받기', '회의록 정리 프롬프트와 함께 복사', '중간에 멈춰도 받아쓴 만큼 쓰기']),
    'bg-remove': dict(js='bg-remove.js', title='사진 배경 지우기 무료 — 누끼 따기, 배경 제거해 투명 PNG로(AI, 업로드 없이)',
                desc='사람·물건·동물 사진에서 AI가 배경만 지워 투명 PNG로 만듭니다(누끼 따기). 흰색이나 원하는 색 배경으로 바꾸고, 덜 지워진 곳은 붓으로 고칩니다. 20장까지 한 번에 하고, 사진은 서버에 올리지 않습니다.',
                alt=['사진 배경 지우기', '배경 제거', '누끼 따기', '누끼 사이트', '투명 배경 만들기', '이미지 배경 제거'],
                feat=['AI 배경 지우기(BiRefNet, 브라우저 안에서)', '투명 PNG·흰색·원하는 색 배경', '붓으로 더 지우기·되살리기', '원래 사진과 나란히 비교', '대상에 맞춰 여백 자르기', '20장 한 번에·ZIP', 'HEIC 사진 열기', '저장할 때 위치 정보(EXIF) 빼기']),
    'upscale': dict(js='upscale.js', title='사진 화질 올리기 무료 — 이미지 해상도 2배·4배 키우기(AI 업스케일, 업로드 없이)',
                desc='작게 저장된 사진이나 오래된 휴대폰 사진을 AI(Swin2SR)가 2배·4배로 키우면서 흐린 곳과 압축 자국을 다듬습니다. 그냥 늘린 사진과 나란히 비교한 뒤 저장합니다. 상품·문서 사진에는 쓰지 마세요. 사진은 서버에 올리지 않습니다.',
                alt=['사진 화질 올리기', '이미지 화질 개선', '해상도 높이기', '사진 크게 키우기', 'AI 업스케일', '이미지 업스케일링'],
                feat=['AI로 2배·4배 키우기(Swin2SR, 브라우저 안에서)', '휴대폰·웹 사진의 압축 자국 다듬기(4배)', '그냥 늘린 사진과 나란히 비교', '실제 크기로 확대해 보기', 'PNG 투명 배경 유지', 'JPG·PNG로 저장', '상품·문서 사진 사용 주의 안내']),
    'photo-mosaic': dict(js='photo-mosaic.js', title='사진 얼굴 모자이크 무료 — 얼굴 자동으로 찾아 가리기, 번호판 모자이크(업로드 없이)',
                desc='블로그·중고 거래·단톡방에 올리기 전에 사진 속 얼굴을 자동으로 찾아 모자이크·흐림·검은 칸으로 가리고, 차 번호판과 빠진 곳은 끌어서 더 가립니다. 20장까지 한 번에 하고, 저장한 사진에는 위치 정보가 남지 않습니다. 사진은 서버에 올리지 않습니다.',
                alt=['사진 모자이크', '얼굴 모자이크', '사진 얼굴 가리기', '번호판 모자이크', '자동 모자이크', '사진 블러 처리'],
                feat=['얼굴 자동 찾기(정면·옆얼굴)', '번호판 후보 찾기', '끌어서 칸 그리기·옮기기·크기 바꾸기', '모자이크·흐리게·검은 칸', '얼굴은 둥글게 가리기', '20장 한 번에·ZIP', '저장할 때 위치 정보(EXIF) 빼기']),
    'table-ocr': dict(js='table-ocr.js', title='표 사진 엑셀 변환 무료 — 이미지·캡처 속 표를 칸 구조 그대로 엑셀로(한국어 OCR)',
                desc='종이 표를 찍은 사진이나 화면 캡처 속 표를 줄·칸·합친 칸 구조 그대로 읽어 엑셀(.xlsx)로 만듭니다. 한국어·영어 글자를 읽고, 결과를 화면에서 고친 뒤 받으며, 숫자는 계산되는 숫자로 넣습니다. 사진은 서버에 올리지 않습니다.',
                alt=['표 사진 엑셀 변환', '이미지 표 엑셀 변환', '사진 엑셀 변환', '캡처 표 엑셀', '표 OCR'],
                feat=['표 선으로 줄·칸 나누기', '합친 칸(병합 셀) 찾기', '선이 없는 표는 글자 자리로 나누기', '기울어진 사진 바로잡기', '한국어·영어 글자 인식', '화면에서 칸 고치기', '숫자는 계산되는 숫자로', '.xlsx·CSV 받기·표 복사']),
    'video-trim': dict(js='video-trim.js', title='영상 자르기·동영상 용량 줄이기 무료 — MP4 압축, 1080p·720p·25MB 이하로(설치 없이)',
                desc='휴대폰·카메라로 찍은 영상에서 필요한 구간만 잘라 MP4로 저장하고, 해상도(1080p·720p·480p)와 화질, 25MB 같은 목표 용량을 골라 동영상 용량을 줄입니다. 소리는 다시 압축하지 않고 옮기며, 영상은 서버에 올리지 않고 브라우저 안에서 처리합니다.',
                alt=['영상 자르기', '동영상 자르기', '동영상 용량 줄이기', '영상 압축', 'MP4 자르기', '동영상 압축 사이트'],
                feat=['MP4·MOV 구간 자르기(시작·끝 시각 지정)', 'H.264 MP4로 다시 압축', '해상도 원래·1080p·720p·480p', '화질 우선·보통·용량 우선', '목표 용량(100MB~8MB 이하)', '소리 그대로 옮기기·소리 빼기', '세로 영상 방향 유지', 'WebM 등은 실시간 녹화로 만들기']),
    'pdf-compress': dict(js='pdf-compress.js', title='PDF 용량 줄이기 무료 — PDF 압축, 글자는 그대로 사진만 줄이기(10MB 이하로, 업로드 없이)',
                desc='메일·제출 사이트에 안 올라가는 PDF의 용량을 줄입니다. 글자·표·링크는 그대로 두고 PDF 안의 사진만 줄이거나, 스캔본은 쪽을 그림으로 다시 만들어 크게 줄입니다. 10MB·5MB 이하처럼 목표 용량을 정할 수 있고, 파일은 서버에 올리지 않습니다.',
                alt=['PDF 용량 줄이기', 'PDF 압축', 'PDF 파일 크기 줄이기', 'PDF 용량 줄이는 법', 'PDF 10MB 이하로', '스캔 PDF 압축'],
                feat=['PDF 안의 사진만 줄이기(글자·표·링크 그대로)', '사진을 쪽에 보이는 크기에 맞춰 줄이기', '스캔본은 쪽을 그림으로 다시 만들기', '화질 우선·보통·용량 우선', '목표 용량(20MB~1MB 이하)에 맞추기', '흑백으로 줄이기', '원래 PDF와 나란히 비교', '여러 파일 한 번에(20개)·ZIP']),
    'doc-compare': dict(js='doc-compare.js', title='문서 비교 무료 — 한글 HWP·워드·PDF 두 파일 차이 찾기(계약서 수정본 비교)',
                desc='계약서·보고서의 원본과 수정본 두 파일을 넣으면 바뀐 곳을 색으로 표시하고 목록으로 정리합니다. 한글(HWP·HWPX)·워드(DOCX)·PDF·텍스트를 서로 섞어 비교하고, 금액·날짜처럼 숫자가 바뀐 곳은 따로 표시합니다. 파일은 서버에 올리지 않습니다.',
                alt=['문서 비교', '텍스트 비교', '파일 비교', '계약서 비교', 'HWP 비교', '워드 문서 비교', 'PDF 비교'],
                feat=['HWP·HWPX·DOCX·PPTX·PDF·TXT 두 파일 비교', '형식이 다른 파일끼리 비교(한글 ↔ PDF)', '문단·문장 단위로 맞추고 낱말·글자 단위로 표시', '바뀐 곳 목록(더함·뺌·고침)', '숫자 바뀐 곳 따로 표시', '인쇄·PDF로 저장', 'AI 검토 프롬프트 복사']),
    'excel-merge': dict(js='excel-merge.js', title='엑셀 합치기 무료 — 여러 엑셀 파일·시트를 하나로(열 이름 맞춰 취합)',
                desc='엑셀(.xlsx)·CSV 파일 여러 개나 시트 여러 장을 한 시트로 이어 붙이거나 한 파일에 시트로 모읍니다. 열 이름이 같은 칸끼리 맞추고, 어느 파일·시트에서 온 줄인지 열을 붙이며, 빈 줄·겹친 줄을 뺍니다. 파일은 서버에 올리지 않습니다.',
                alt=['엑셀 합치기', '엑셀 파일 합치기', '엑셀 시트 합치기', '엑셀 병합', 'CSV 합치기', '엑셀 취합'],
                feat=['.xlsx·.csv 여러 개 한 번에(50개)', '한 시트로 이어 붙이기·한 파일에 시트로 모으기', '열 이름이 같은 칸끼리 맞추기', '파일 이름·시트 이름 열 붙이기', '빈 줄·겹친 줄 빼기', '날짜·숫자 형식 지키기', '.xlsx·.csv로 저장']),
    # 12/14 두 명단 비교: 엑셀 두 파일·두 시트·붙여 넣은 목록을 기준 열로 맞춰 나눔(VLOOKUP·COUNTIF 대신)
    'excel-compare': dict(js='excel-compare.js', title='엑셀 두 파일 비교 무료 — 두 명단에서 겹치는 사람·빠진 사람·바뀐 값 찾기(VLOOKUP 없이, 업로드 없이)',
                desc='엑셀(.xlsx)·CSV 두 파일이나 한 파일의 두 시트, 붙여 넣은 목록을 이름·사번·연락처 같은 기준 열로 맞춰 양쪽에 다 있는 값, 한쪽에만 있는 값, 바뀐 값을 나눠 줍니다. 띄어쓰기·하이픈 차이는 같은 값으로 보고 한 글자 다른 이름은 따로 알려 주며, 결과는 색을 칠한 엑셀로 받습니다. 파일은 서버에 올리지 않습니다.',
                alt=['엑셀 두 파일 비교', '엑셀 명단 비교', '엑셀 두 시트 비교', '두 목록 비교', '엑셀 중복값 찾기', '엑셀 차이 찾기', '엑셀 대조'],
                feat=['.xlsx·.csv·붙여 넣은 목록 두 개 비교', '한 파일의 두 시트 비교', '기준 열 알아서 고르기(열 이름이 달라도)', '둘 다 있음·한쪽에만·값이 다름·한 명단 안 겹침', '띄어쓰기·전화번호 하이픈·대소문자 무시', '한 글자 다른 값·이름이 든 값 찾아 같음으로 묶기', '기준 열 여러 개(동명이인 가리기)', '색을 칠한 결과 엑셀(.xlsx)·표 복사']),
    'pdf-sign': dict(js='pdf-sign.js', title='PDF 서명 넣기 무료 — 손글씨 서명·이름 도장·도장 사진을 PDF에(배경 제거)',
                desc='PDF에 손으로 그린 서명, 이름으로 만든 도장, 도장 사진, 날짜를 원하는 자리에 끌어다 넣습니다. 도장 사진의 흰 바탕은 지워 주고, 여러 쪽에 한 번에 찍을 수 있습니다. 파일은 서버에 올리지 않고 브라우저 안에서만 처리합니다.',
                alt=['PDF 서명', 'PDF 도장 찍기', 'PDF 사인 넣기', '도장 만들기', '도장 배경 제거', '계약서 서명'],
                feat=['손으로 그려 서명 만들기', '이름으로 원형·사각 도장 만들기', '도장 사진 흰 바탕 지우기', '날짜·이름 글자 넣기', '끌어서 자리 옮기기·크기 바꾸기', '모든 쪽 같은 자리에 찍기', '원본 화질 그대로 PDF 저장']),
    'doc-to-text': dict(js='doc-text.js', title='한글 HWP 텍스트 변환 무료 — HWP·HWPX·워드·PPT 글자와 표 추출(한글 프로그램 없이)',
                desc='한글(HWP·HWPX)·워드(DOCX)·파워포인트(PPTX) 파일 속 글과 표를 텍스트·마크다운으로 바꿉니다. 한글 프로그램 없이 열고, 표는 칸을 지켜 챗GPT·클로드·제미나이에 붙여 넣기 좋습니다. 파일은 서버에 올리지 않습니다.',
                alt=['한글 파일 텍스트 변환', 'HWP 텍스트 추출', 'HWPX 변환', '워드 텍스트 추출', 'PPT 텍스트 추출', 'HWP 마크다운 변환'],
                feat=['HWP(5.0)·HWPX·DOCX·PPTX 읽기', '표를 마크다운 표로(합친 칸 처리)', '자동 문단 번호·글머리표 다시 붙이기', '각주·발표자 메모·머리말 넣기', '여러 파일 한 번에(20개)', 'GPT 토큰 수 표시', '텍스트·마크다운 저장']),
    'jpg-to-pdf': dict(js='img-pdf.js', title='JPG PDF 변환 무료 — 사진 여러 장을 PDF 한 파일로(HEIC·PNG, 업로드 없이)',
                desc='JPG·PNG·WebP 사진과 아이폰 HEIC 사진 여러 장을 고른 순서대로 PDF 한 파일로 묶습니다. A4·여백·화질을 골라 서류 제출용 PDF를 만들고, 사진은 서버에 올리지 않고 브라우저 안에서만 처리합니다.',
                alt=['JPG PDF 변환', '사진 PDF 변환', '이미지 PDF 변환', 'PNG PDF 변환', 'HEIC PDF 변환', '사진 여러장 PDF'],
                feat=['JPG·PNG·WebP·HEIC를 PDF로', '여러 장을 순서대로 한 파일에(100장)', 'A4·레터·사진 비율 쪽', '여백·방향 고르기', '원본 화질·보통·가볍게 용량 조절', '사진 방향 자동 바로잡기·90° 돌리기', '캡처 붙여 넣기(Ctrl+V)']),
    'pdf-to-jpg': dict(js='img-pdf.js', title='PDF JPG 변환 무료 — PDF 쪽을 사진(JPG·PNG)으로, 한 장으로 이어 붙이기까지',
                desc='PDF 쪽을 JPG나 PNG 사진으로 바꿉니다. 필요한 쪽만 고르고 선명도를 정하며, 여러 쪽을 세로로 이어 한 장으로 만들 수 있습니다. 파일은 서버에 올리지 않고 브라우저 안에서만 처리합니다.',
                alt=['PDF JPG 변환', 'PDF 이미지 변환', 'PDF PNG 변환', 'PDF 사진 변환'],
                feat=['PDF 쪽을 JPG·PNG로', '쪽 미리 보기로 골라 바꾸기', '선명도 3단계(약 110·160·300dpi)', '여러 쪽을 세로로 이어 한 장', 'ZIP으로 한 번에 받기']),
    'table-to-chart': dict(js='table-chart.js', title='차트 만들기 무료 — 엑셀 표·AI 표를 막대·꺾은선·원 그래프 그림으로(PPT·보고서용)',
                desc='엑셀·구글 시트에서 복사한 표나 챗GPT가 준 마크다운 표를 붙여 넣으면 막대·꺾은선·누적 막대·도넛 차트 그림을 만듭니다. PPT 16:9·보고서 4:3 크기 PNG로 받거나 복사해 파워포인트·한글에 바로 붙입니다.',
                alt=['차트 만들기', '그래프 만들기', '엑셀 차트 만들기', '막대 그래프 만들기', '원 그래프 만들기', '표 그래프 변환'],
                feat=['엑셀 붙여 넣기·.xlsx·.csv·마크다운 표 읽기', '세로·가로 막대·꺾은선·누적 막대·도넛', '쉼표·원·%·만·억 단위 알아서 읽기', 'PPT 16:9·4:3·정사각형·4:5 크기', 'PNG(2배 크기)·SVG 저장', '그림 복사해 PPT·한글에 붙여 넣기', '흑백 인쇄용 색·투명 배경']),
    'prompt-box': dict(js='prompt-box.js', title='프롬프트 저장·관리 무료 — 내 프롬프트함, [빈칸]만 채워 바로 복사',
                desc='자주 쓰는 챗GPT·클로드·제미나이 프롬프트를 모아 두고 [회사명]·[날짜] 같은 빈칸만 채워 바로 복사합니다. 한 번 적은 값은 기억하고, 가입 없이 이 브라우저에 저장하며 백업 파일로 옮길 수 있습니다.',
                alt=['프롬프트 저장', '프롬프트 관리', '프롬프트 템플릿', '프롬프트 보관함'],
                feat=['프롬프트 저장·분류·검색', '[빈칸]·{{빈칸}} 채워 복사', '채운 값 기억', '즐겨찾기·자주 쓴 순', '백업 파일 받기·불러오기', '프롬프트 모음에서 바로 담기']),
    'prompt-check': dict(js='prompt-check.js', title='프롬프트 점검기 무료 — 챗GPT 프롬프트 빠진 것·흐린 말 찾아 고치기',
                desc='내가 쓴 프롬프트를 붙여 넣으면 역할·맥락·자료·할 일·조건·답 형식·확인 일곱 칸 가운데 빠진 것과 잘·적당히·간단하게 같은 흐린 말, 남은 빈칸, 개인정보를 찾아 표시하고 고친 틀을 만들어 줍니다.',
                alt=['프롬프트 검사', '프롬프트 첨삭', '프롬프트 개선', '프롬프트 평가'],
                feat=['일곱 칸(역할·맥락·자료·할 일·조건·답 형식·확인) 확인', '흐린 말 찾기와 고치는 법', '남은 빈칸·개인정보 표시', '하지 말라는 말·섞인 할 일 알림', '빠진 칸을 붙인 고친 틀', 'AI에게 고쳐 달라는 프롬프트 복사']),
    'ai-format': dict(js='ai-format.js', title='AI 답변 서식 정리기 — 챗GPT 답 카톡·한글에 붙일 때 ** # 마크다운 기호 지우기(무료)',
                desc='챗GPT·클로드·제미나이 답을 카톡이나 한글에 붙이면 생기는 **, #, | 같은 마크다운 기호를 지우고 제목·목록·표를 정리합니다. 카톡용 글자, 한글·워드용 서식 글, 엑셀용 표로 골라 복사하고 글은 어디에도 보내지 않습니다.',
                alt=['마크다운 기호 지우기', '챗GPT 별표 없애기', '마크다운 한글 변환', 'AI 답변 정리'],
                feat=['마크다운 기호(** # - |) 지우기', '카톡·문자용 글자로 정리', '한글·워드·메일에 서식째 복사', 'AI 답 속 표를 엑셀 칸으로 복사', '출처 표시·이모지·구분선 지우기', '간단한 수식 기호 바꾸기']),
    'exif-remove': dict(js='exif.js', title='사진 위치정보 삭제 무료 — EXIF GPS·기종·날짜 확인하고 지우기(화질 그대로)',
                desc='사진에 숨은 GPS 위치, 휴대폰 기종, 찍은 날짜를 보여 주고 화질은 그대로 둔 채 그 정보만 지웁니다. JPG·PNG·WebP 50장까지 한 번에, 사진은 서버로 올리지 않고 브라우저 안에서만 처리합니다.',
                alt=['사진 위치정보 삭제', 'EXIF 삭제', '사진 GPS 지우기', '사진 메타데이터 제거'],
                feat=['GPS 위치·기기·찍은 날짜 등 사진 정보 보기', '다시 압축하지 않고 정보만 지우기', '위치만 지우기(날짜·기종 남김)', '지운 뒤 다시 읽어 확인', '한 번에 50장·ZIP 내려받기']),
    'image-resize': dict(js='image-resize.js', title='이미지 용량 줄이기·인스타 사이즈 자르기 무료 — 1080×1350·1080×1920 한 번에',
                desc='사진 용량을 1MB·500KB 이하로 줄이거나 인스타그램 피드 1080×1350, 스토리·릴스 1080×1920, 정사각형 1080×1080 크기로 여러 장을 한 번에 자릅니다. 자를 자리는 끌어서 고르고 사진은 브라우저 안에서만 바꿉니다.',
                alt=['이미지 용량 줄이기', '사진 압축', '인스타 사진 사이즈', '인스타 4:5 자르기', '사진 크기 줄이기'],
                feat=['인스타 피드 4:5·스토리 9:16·정사각형 1:1', '끌어서 자를 자리 고르기·확대', '흐린 배경·흰 여백으로 자르지 않고 맞추기', '목표 용량(1MB·500KB 등) 이하로 압축', 'JPG·WebP·PNG 저장', '30장 한 번에·ZIP 내려받기']),
    'pdf-merge': dict(js='pdf-merge.js', title='PDF 합치기·나누기 무료 — 페이지 추출·삭제·순서 바꾸기까지 업로드 없이',
                desc='PDF 여러 개를 하나로 합치고, 한 파일을 쪽마다·몇 쪽씩·범위마다 나누고, 필요한 쪽만 골라 새 PDF로 만들고, 쪽 순서를 끌어서 바꿉니다. 쪽 미리 보기로 고르며, 파일은 서버로 올리지 않고 브라우저 안에서 처리합니다.',
                alt=['PDF 합치기', 'PDF 병합', 'PDF 나누기', 'PDF 분할', 'PDF 페이지 추출', 'PDF 페이지 삭제', 'PDF 페이지 순서 바꾸기'],
                feat=['PDF 여러 개 합치기(순서 바꾸기·파일별 쪽 범위)', '쪽마다·몇 쪽씩·범위마다 나누기', '쪽 미리 보기로 골라 뽑기·빼기', '고른 쪽 90° 돌리기', '쪽 순서 끌어서 바꾸기·쪽마다 돌리기·빼기', '화질 그대로', 'ZIP 내려받기']),
    # 12/15 새 도구 7개(도우미 계정, collab/261215-new-tools): 공용 /assets/pdf-kit.js(SHIFT_PK)를 PDF 도구 다섯이 같이 쓴다
    'pdf-page-number': dict(js='pdf-number.js', title='PDF 페이지 번호 넣기 무료 — 쪽 번호 매기기, 표지 빼고 1부터(업로드 없이)',
                desc='PDF 모든 쪽에 페이지 번호를 넣습니다. 위·아래 왼쪽·가운데·오른쪽 여섯 자리와 1, - 1 -, 1 / 10 같은 모양을 고르고, 표지를 건너뛰거나 시작 번호를 바꿀 수 있습니다. 파일은 서버에 올리지 않고 브라우저 안에서 처리합니다.',
                alt=['PDF 페이지 번호 넣기', 'PDF 쪽 번호 넣기', 'PDF 페이지 번호 매기기', 'PDF 쪽수 넣기', '페이지 번호 삽입'],
                feat=['위·아래 여섯 자리', '1 · - 1 - · 1 / 10 · 1쪽 · p. 1 · Page 1 of 10 모양', '시작 번호 바꾸기', '표지 건너뛰기', '번호 넣을 쪽 범위 고르기', '양면 인쇄용 좌우 바꾸기', '돌린 쪽·가로 쪽도 바로 세워 넣기', '원본 화질 그대로']),
    'watermark': dict(js='watermark.js', title='워터마크 넣기 무료 — PDF·사진 워터마크, 신분증 사본 제출용 표시(업로드 없이)',
                desc='PDF와 사진에 대외비·견본·○○은행 제출용 같은 글자나 로고를 비치게 넣습니다. 가운데 대각선·바둑판·모서리 자리와 크기·진하기·각도를 고르고, 사진은 30장까지 한 번에 ZIP으로 받습니다. 파일은 서버에 올리지 않고 브라우저 안에서 처리합니다.',
                alt=['PDF 워터마크', '사진 워터마크', '이미지 워터마크 넣기', '신분증 사본 워터마크', '워터마크 만들기', '사진에 로고 넣기'],
                feat=['글자 워터마크(한국어 글꼴)', '로고·그림 워터마크(투명 PNG)', '가운데 대각선·바둑판·네 모서리', '크기·진하기·각도·색', 'PDF 쪽을 그림으로 굳혀 지우기 어렵게', '사진 30장 한 번에·ZIP', '돌린 쪽도 바로 세워 넣기', '사진 정보(위치) 빼고 저장']),
    'pdf-password': dict(js='pdf-password.js', title='PDF 암호 설정·해제 무료 — 비밀번호 걸기·풀기(AES-256, 업로드 없이)',
                desc='PDF에 열 때 묻는 비밀번호를 AES-256으로 걸고, 인쇄·복사·고치기를 막는 권한 암호도 정합니다. 아는 비밀번호로 잠긴 PDF를 풀어 암호 없는 사본도 만듭니다. 파일과 암호는 서버에 보내지 않고 브라우저 안에서 qpdf로 처리합니다.',
                alt=['PDF 암호 설정', 'PDF 비밀번호 걸기', 'PDF 암호 해제', 'PDF 비밀번호 풀기', 'PDF 잠금 해제', 'PDF 인쇄 금지 설정'],
                feat=['여는 암호 걸기(AES-256)', '인쇄·복사·고치기 막기(권한 암호)', '아는 암호로 암호 없는 사본 만들기', '넣은 PDF의 암호 상태 바로 알려 주기', '권한 제한은 권한 암호로만 풀기', '파일·암호를 어디에도 보내지 않음']),
    'image-crop': dict(js='image-edit.js', title='이미지 크기 조절 무료 — 사진 자르기·회전·픽셀 크기 변경, 여러 장 한 번에(업로드 없이)',
                desc='사진 크기를 픽셀이나 퍼센트로 바꾸고, 1:1·4:3·16:9 같은 비율이나 자유롭게 잘라 내고, 90°씩 돌리거나 좌우·위아래로 뒤집습니다. 가로×세로를 정확히 맞추고 30장까지 한 번에 바꾸며, 사진은 서버에 올리지 않고 브라우저 안에서 처리합니다.',
                alt=['이미지 크기 조절', '사진 크기 줄이기', '이미지 자르기', '사진 회전', '이미지 리사이즈', '사진 픽셀 크기 변경'],
                feat=['픽셀·퍼센트·긴 변으로 크기 바꾸기', '가로×세로 정확히 맞추기', '자유·1:1·4:3·16:9·4:5 비율로 자르기', '끌어서 자를 부분 고르기', '90° 돌리기·좌우·위아래 뒤집기', '30장 한 번에·ZIP', 'JPG·PNG·WebP로 저장', '사진 정보(EXIF) 빼고 저장']),
    'pdf-ocr': dict(js='pdf-ocr.js', title='PDF OCR 무료 — 스캔 PDF 텍스트 추출·글자 검색되는 PDF 만들기(한국어, 업로드 없이)',
                desc='스캔본·사진으로 만든 PDF에서 한국어·영어 글자를 읽어 텍스트로 뽑고, 찾기(Ctrl+F)와 복사가 되는 PDF로 다시 만듭니다. 글자 인식은 tesseract.js로 브라우저 안에서 하며 PDF는 서버에 올리지 않습니다.',
                alt=['PDF OCR', '스캔 PDF 텍스트 변환', '스캔 PDF 글자 추출', 'PDF 문자 인식', '검색 가능한 PDF 만들기', '이미지 PDF 텍스트 추출'],
                feat=['스캔 PDF 한국어·영어 글자 인식', '찾기·복사 되는 PDF 만들기(보이는 모습 그대로)', '텍스트 복사·.txt 저장', '읽을 쪽 고르기(50쪽까지)', '200·300dpi 고르기', '끊긴 줄 잇기', '이미 글자가 든 PDF 알려 주기', 'AI 다듬기 프롬프트']),
    'ppt-to-pdf': dict(js='ppt-pdf.js', title='PPT PDF 변환 무료 — PPTX를 PDF로, 파워포인트 없이 여러 파일 한 번에(업로드 없이)',
                desc='파워포인트(.pptx) 파일을 슬라이드 한 장당 PDF 한 쪽으로 바꿉니다. 글 상자·그림·표·도형을 원래 자리에 그리고, 글자는 찾기·복사가 되게 넣습니다. 파워포인트 없이 10개까지 한 번에 바꾸며, 파일은 서버에 올리지 않고 브라우저 안에서 처리합니다.',
                alt=['PPT PDF 변환', 'PPTX PDF 변환', '파워포인트 PDF 변환', '피피티 PDF 변환', 'PPT를 PDF로'],
                feat=['슬라이드 한 장 = PDF 한 쪽(원래 크기)', '글 상자·그림·표·도형·묶은 도형 자리 그대로', '마스터·레이아웃 배경과 장식', '글머리 기호·번호·정렬·줄 간격', '글자는 찾기·복사 되게', '스마트아트 모양', '숨긴 슬라이드 빼기·넣기', '10개 한 번에·ZIP']),
    'pdf-redact': dict(js='pdf-redact.js', title='PDF 개인정보 가리기 무료 — 주민번호·전화번호 자동 마스킹, 글자까지 지우기(업로드 없이)',
                desc='PDF에서 주민번호·전화번호·이메일·계좌번호·카드번호를 자동으로 찾아 검게 가리고, 가린 쪽은 그림으로 바꿔 밑의 글자를 복사로 꺼낼 수 없게 합니다. 이름·주소는 낱말을 적거나 칸을 그려 가리며, PDF는 서버에 올리지 않고 브라우저 안에서 처리합니다.',
                alt=['PDF 개인정보 가리기', 'PDF 마스킹', 'PDF 블랙아웃', 'PDF 검열', '주민번호 가리기', 'PDF 비식별화'],
                feat=['주민·외국인등록번호·전화번호·이메일·사업자번호·운전면허·카드·계좌·여권·IP 자동 찾기', '직접 적은 낱말 가리기', '쪽 위에 칸 직접 그리기', '잘못 잡힌 칸 빼기', '가린 쪽을 그림으로 바꿔 글자까지 지우기', '결과 PDF에 가린 글자가 남았는지 다시 확인', '스캔 쪽은 글자 인식으로 찾기', '검정·흰색 칸']),
    'table-to-markdown': dict(js='table-md.js', title='엑셀 CSV 마크다운 표 변환 무료 — 챗GPT·클로드에 표 올리기 전에',
                desc='엑셀·구글 시트에서 복사한 칸이나 .xlsx·CSV 파일을 챗GPT·클로드·제미나이가 잘 읽는 마크다운 표로 바꿉니다. 필요한 열만 고르고 빈 줄을 빼며, 합친 칸·날짜·한국어 CSV도 처리합니다.',
                alt=['엑셀 마크다운 변환', 'CSV 마크다운 표', 'Excel to Markdown', '표 마크다운 변환'],
                feat=['엑셀·시트에서 복사한 칸 붙여 넣기', '.xlsx·.csv·.tsv 파일 읽기(시트 고르기)', '한국어 CSV(EUC-KR) 자동 처리', '열 고르기·빈 줄 빼기·최대 행', '숫자 열 오른쪽 정렬', 'GPT 토큰 수 표시']),
    'prompt-diff': dict(js='prompt-diff.js', title='프롬프트 비교 도구 — 두 글 차이 비교(diff), 바뀐 부분 색으로 표시(무료)',
                desc='고치기 전과 고친 뒤의 프롬프트를 나란히 놓고 더한 말은 초록, 뺀 말은 빨강으로 표시합니다. 낱말·글자·줄 단위 비교, 바뀐 줄만 보기, 글자 수와 GPT 토큰 수 변화까지 보여 줍니다.',
                alt=['텍스트 비교', '글 차이 비교', 'diff 도구', '프롬프트 비교'],
                feat=['낱말·글자·줄 단위 비교', '나란히·한 칸에 보기', '띄어쓰기 차이 무시', '바뀐 줄만 보기', '글자 수·토큰 수 변화', '바뀐 내용 복사·AI 설명 프롬프트']),
    'pdf-to-text': dict(js='pdf.js', title='PDF 텍스트 추출 무료 — PDF를 텍스트·마크다운으로 변환 (업로드 없음)',
                desc='PDF 속 글자를 복사할 수 있는 텍스트와 마크다운으로 바꿉니다. 반복되는 머리글과 쪽 번호를 빼고 끊긴 줄을 문단으로 이어 AI에 올리기 좋게 정리하며, 파일은 브라우저 밖으로 나가지 않습니다.',
                alt=['PDF 텍스트 추출', 'PDF 텍스트 변환', 'PDF 마크다운 변환', 'PDF 글자 복사'],
                feat=['PDF 텍스트 추출', '마크다운 변환(제목·목록 추정)', '머리글·쪽 번호 빼기', '끊긴 줄 문단으로 잇기', '쪽 범위 지정', '글자 없는 쪽(스캔본) 알림', '.txt·.md 저장']),
    'ai-subscriptions': dict(js='subs.js', title='AI 구독료 계산기 — 챗GPT·클로드·제미나이·그록 한 달·1년 합계 (원화)',
                desc='챗GPT·클로드·제미나이·그록 요금제를 고르면 한 달과 1년 구독료를 원화로 더해 줍니다. 겹치는 챗봇 구독을 하나로 줄였을 때와 연간 결제로 바꿨을 때 아끼는 돈도 계산합니다.',
                alt=['AI 구독료 계산', '챗GPT 구독료', 'AI 구독 정리', '챗GPT 클로드 구독 비교'],
                feat=['요금제별 한 달·1년 합계(원화)', '겹치는 챗봇 구독 찾기', '연간 결제 절약액', '팀 요금제 인원', '목록에 없는 구독 직접 추가', '이 브라우저에 저장']),
    'ocr': dict(js='ocr.js', title='이미지 텍스트 추출 무료 — 사진·캡처 속 한국어 글자 뽑기(OCR)',
                desc='사진이나 화면 캡처 속 글자를 복사할 수 있는 텍스트로 바꿉니다. 한국어와 영어를 함께 읽는 무료 OCR이고 가입·설치 없이 브라우저에서 바로 씁니다. 사진은 서버로 올리지 않고 내 컴퓨터 안에서만 읽습니다.',
                alt=['이미지 텍스트 추출', '사진 글자 추출', '한국어 OCR', '이미지 글자 인식'],
                feat=['한국어·영어 글자 인식(OCR)', '아이폰 HEIC 사진도 바로', '화면 캡처 바로 붙여 넣기', '한 번에 사진 12장까지', '확신도가 낮은 글자 따로 표시', '텍스트 파일로 저장', 'AI에 정리 맡기는 프롬프트 복사']),
    'ai-tell': dict(js='ai-tell.js', title='AI 티 검사기 — 챗GPT가 쓴 티 나는 표현·문장 찾아 고치기(무료)',
                desc="글을 붙여 넣으면 '핵심은', 'A가 아니라 B' 같은 AI 글 버릇 40여 가지를 찾아 색으로 표시하고 고치는 법을 알려 줍니다. 자기소개서·보고서·블로그 글에 쓸 수 있고, 글은 어디에도 보내지 않습니다.",
                alt=['AI 글 티 검사', 'GPT 티 검사기', 'AI 문체 검사'],
                feat=['AI 글 버릇 40여 가지 검사', '표시한 곳마다 이유와 고치는 법', '꼭 고칠 것·많으면 고칠 것 두 단계 표시', 'AI에게 고쳐 달라는 프롬프트 복사']),
    'prompt': dict(js='prompt.js', title='프롬프트 생성기 무료 — 7칸 채우면 완성되는 챗GPT·클로드·제미나이 프롬프트',
                desc='역할·맥락·자료·할 일·조건·답 형식·확인 방법 일곱 칸을 채우면 챗GPT·클로드·제미나이에 바로 붙여 넣을 프롬프트를 만들어 줍니다. 메일 답장·회의록·요약·이력서 검토 등 상황 예시 10가지와 XML 태그형도 있습니다.',
                alt=['프롬프트 생성기', '챗GPT 프롬프트 만들기', '프롬프트 템플릿'],
                feat=['역할·맥락·자료·할 일·조건·답 형식·확인 일곱 칸', '상황 예시 10가지', '기본형·XML 태그형', '함께 넣을 부탁 고르기', '이 브라우저에 임시 저장']),
    'redact': dict(js='redact.js', title='개인정보 마스킹 무료 — 주민번호·전화번호·카드번호 자동 가리기',
                desc='글이나 엑셀 표 속 주민등록번호·전화번호·이메일·카드번호·계좌번호를 찾아 [전화번호1]처럼 가립니다. AI 답을 원래 값으로 되돌릴 수 있고, 모든 처리는 브라우저 안에서만 합니다. 회사 자료를 AI에 올리기 전에 쓰세요.',
                alt=['개인정보 마스킹', '개인정보 비식별화 도구', '주민번호 가리기'],
                feat=['주민등록번호·외국인등록번호·전화번호·이메일·카드번호·계좌번호·사업자등록번호·여권번호·운전면허번호·IP 주소 찾기', '이름표·●·일부만 가리기 세 가지 방식', '직접 가릴 말 넣기', 'AI 답을 원래 값으로 되돌리기', '엑셀 표 붙여 넣기']),
    'ai-cost': dict(js='ai-cost.js', title='AI API 요금 계산기 — 챗GPT·클로드·제미나이 한 달 비용 원화 비교',
                desc=f'챗GPT(오픈AI)·클로드·제미나이·그록 API를 쓰면 한 달에 얼마가 드는지 회사별 공식 가격표로 계산해 원화로 비교합니다. 모델 {_NPR}개, 글자 수나 토큰 수와 하루 사용 횟수만 넣으면 됩니다.',
                alt=['AI API 가격 계산기', '챗GPT API 요금 계산기', '토큰 비용 계산기'],
                feat=[f'오픈AI·앤트로픽·구글·xAI API 모델 {_NPR}개 비교', '글자 수 또는 토큰 수로 입력', '원화 환산(환율 직접 바꾸기)', '회사별 공식 가격표 링크']),
    'free-alternatives': dict(js='fa.js', title='유료 프로그램 무료 대체 찾기 — 포토샵·한글·MS 오피스·프리미어 대신 쓰는 무료 프로그램',
                desc='포토샵, 한글(HWP), MS 오피스, 프리미어 프로, 어도비 아크로뱃, 캔바, 반디캠, 챗GPT 플러스 같은 유료 프로그램 대신 쓸 수 있는 무료 프로그램을 찾아 줍니다. 무료 범위, 한국어 지원, 여는 파일 형식을 공식 페이지 기준으로 정리했습니다.',
                alt=['무료 대체 프로그램', '포토샵 무료 대체', '한글 무료 대체', 'MS 오피스 무료 대체', '유료 프로그램 무료 대안'],
                feat=['유료 프로그램 이름으로 검색', '무료 범위(오픈소스·무료 플랜) 표시', '한국어 화면·쓸 수 있는 기기', '원래 파일을 여는지', '공식 사이트 링크']),
    'char-count': dict(js='char-count.js', title='글자 수 세기 — 공백 포함·제외, 바이트, GPT 토큰 수까지 (자기소개서 무료)',
                desc='자기소개서·보고서·블로그 글의 글자 수를 공백 포함·제외로 바로 셉니다. UTF-8·한글 2바이트 기준 바이트, 어절·줄·문단, 목표 글자 수까지 남은 양, GPT 토큰 수(o200k)까지 한 번에 보여 주고 글은 어디에도 보내지 않습니다.',
                alt=['글자수 세기', '자소서 글자수 세기', '글자 수 계산기', '토큰 수 계산기'],
                feat=['공백 포함·제외 글자 수', 'UTF-8·한글 2바이트 기준 바이트', '어절·문장·줄·문단·원고지 매수', '목표 글자 수까지 남은 양', 'GPT 토큰 수(o200k)', '띄어쓰기·빈 줄 정리', '이 브라우저에 임시 저장']),
    'heic-to-jpg': dict(js='heic.js', title='HEIC JPG 변환 무료 — 아이폰 사진 여러 장 한 번에, 서버 업로드 없이',
                desc='아이폰으로 찍은 HEIC·HEIF 사진을 JPG나 PNG로 바꿉니다. 30장까지 한 번에 바꿔 ZIP으로 받을 수 있고, 사진은 서버로 올리지 않고 브라우저 안에서만 바꿉니다. 위치 정보 같은 사진 정보도 남지 않습니다.',
                alt=['HEIC 변환', 'HEIC JPG 변환', '아이폰 사진 JPG 변환', 'HEIF 변환'],
                feat=['HEIC·HEIF를 JPG·PNG로', '한 번에 30장', 'JPG 화질 조절', 'ZIP으로 한 번에 내려받기', '브라우저 안에서만 변환']),
    'interpreter': dict(js=None, title='실시간 번역 자막 무료 — 영어 회의·유튜브를 한국어 자막으로(크롬)', os='PC 크롬 138 이상',
                desc='Zoom 회의, 유튜브, 해외 강의에서 들리는 영어·중국어·일본어·프랑스어를 한국어 자막으로 바로 바꿔 줍니다. PC 크롬만 있으면 설치·가입 없이 무료로 쓰고, 다른 창 위에 떠 있는 자막 창도 띄울 수 있습니다.',
                alt=['회의 통역창', '실시간 번역 자막', '크롬 실시간 번역'],
                feat=['영어·중국어·일본어·프랑스어를 한국어 자막으로', '원문 함께 표시', '떠 있는 자막 창', '글자 크기 조절']),
}
# 유료 프로그램 무료 대체 찾기(/tools/free-alternatives/, 11/2~): news/alternatives.json(각 프로그램 공식 페이지에서 확인한 값만) → 정적 HTML
_FC = {'완전 무료(오픈소스)': 'fc-oss', '완전 무료': 'fc-free', '무료 플랜(제한 있음)': 'fc-plan'}
def fa_render(v):
    F = json.load(open(SRC + 'news/alternatives.json')); ck = F.get('checked') or ''
    progs = [dict(p, alts=[a for a in p['alts'] if a.get('cost_type') in _FC]) for p in F['programs']]
    progs = [p for p in progs if p['alts']]
    cats = []
    for p in progs:
        if p['category'] not in cats: cats.append(p['category'])
    yn = lambda x: '있음' if x is True else '없음' if x is False else '공식 자료로 확인 못 함'
    def card(a):
        rows = [('쓸 수 있는 곳', ' · '.join(a.get('platforms') or []) or '공식 자료로 확인 못 함')]
        if a.get('korean_ui') is not None: rows.append(('한국어 화면', yn(a['korean_ui'])))  # 공식 자료로 확인한 것만 보여 준다
        if a.get('opens_files'): rows.append(('여는 파일', ' · '.join(a['opens_files'])))
        rows.append(('무료로 할 때 막히는 것', a.get('free_limits') or '공식 페이지에 적힌 큰 제한 없음'))
        if a.get('good_for'): rows.append(('이런 분께', a['good_for']))
        if a.get('ai_features'): rows.append(('AI 기능', a['ai_features']))
        if a.get('license'): rows.append(('라이선스', a['license']))
        return (f'<div class="fac"><div class="fach"><b>{esc(a["name"])}</b><span class="fcost {_FC[a["cost_type"]]}">{esc(a["cost_type"])}</span></div>'
                f'<dl>{"".join(f"<div><dt>{esc(k)}</dt><dd>{esc(x)}</dd></div>" for k, x in rows)}</dl>'
                f'<a class="ghost" href="{esc(a["url"])}" target="_blank" rel="noopener">공식 사이트</a></div>')
    sec = ''.join(f'<section class="fap" id="{esc(p["id"])}" data-cat="{esc(p["category"])}" data-k="{esc(" ".join([p["name_ko"], p.get("name_en") or ""] + (p.get("aliases") or [])))}">'
                  f'<div class="faph"><span class="cat">{esc(p["category"])}</span><h2>{esc(p["name_ko"])} 대신 쓸 무료 프로그램</h2>'
                  f'<p>{esc(p.get("name_en") or "")}{" · " if p.get("name_en") else ""}무료 대체 {len(p["alts"])}개</p></div>'
                  f'<div class="facards">{"".join(card(a) for a in p["alts"])}</div></section>\n' for p in progs)
    chips = '<span class="flbl">분류</span><button aria-pressed="true" data-fc="all">전체 ' + str(len(progs)) + '</button>' + ''.join(f'<button aria-pressed="false" data-fc="{esc(c)}">{esc(c)} {sum(1 for p in progs if p["category"] == c)}</button>' for c in cats)
    ckd = f"{int(ck[:4])}년 {int(ck[5:7])}월 {int(ck[8:])}일" if ck else ''
    return v.replace('<!--FA_LIST-->', '<div class="falist">\n' + sec + '</div>').replace('<!--FA_CATS-->', chips).replace('<!--FA_CHECKED-->', ckd)
_tutBy = {f"/tutorial/{t['id'][2:]}/": t['title'] for t in T}
_colBy = {f"/column/{c['id'][2:]}/": c['title'] for c in C}
_termBy = {x['t']: x for x in TERMS}
def rel_item(r):  # tools.json rel: 사이트 안 주소(/tutorial/·/column/·/tools/) 또는 'dict:용어'
    if r.startswith('dict:'):
        x = _termBy[r[5:]]; return f"/dict/{x['s']}/", f"{x['t']} 뜻", 'AI 사전'
    if r in _tutBy: return r, _tutBy[r], '튜토리얼'
    if r in _colBy: return r, _colBy[r], '칼럼'
    if r == '/vs/': return r, '챗GPT·클로드·제미나이·그록 둘씩 비교', 'AI 서비스 비교'
    if r == '/tools/convert/': return r, '파일 변환표 — JPG·PNG·PDF·MP3·엑셀·워드를 무엇으로 바꿀까', '무료 도구'
    if r == '/prompts/': return r, '복붙 프롬프트 모음', '프롬프트'
    if r.startswith('/guide/'):
        g = next(x for x in json.load(open(SRC + 'news/guides.json'))['guides'] if f"/guide/{x['id']}/" == r); return r, g['h1'], 'AI 길잡이'
    o = next(x for x in TOOLS if x['href'] == r); return r, o['title'], '무료 도구'
def faq_of(v):
    m = re.search(r'<section class="tfaq".*?</section>', v, re.S)
    if not m: return None
    qa = re.findall(r'<details><summary>(.*?)</summary><p>(.*?)</p></details>', m.group(0), re.S)
    ab = lambda h: html.unescape(re.sub(r'href="/', f'href="{SITE}/', h))
    return {'@context': 'https://schema.org', '@type': 'FAQPage',
            'mainEntity': [{'@type': 'Question', 'name': html.unescape(re.sub('<[^>]+>', '', q)), 'acceptedAnswer': {'@type': 'Answer', 'text': ab(a)}} for q, a in qa]}
# 무료 도구 '사용법' 탭(11/5~): news/tool_guides.json 글 + img/tools/guide/<id>-<n>.webp(실제 화면, _src/tool_guide_shots.py).
# 도구 화면(첫 tstep ~ 먼저 알아 둘 것 앞)을 #tpTool 로 감싸고 그 앞에 탭과 #tpGuide 를 넣는다. 어느 탭을 먼저 보일지는 theme.js 가 그리기 전에 정한다.
TGUIDES = {k: v for k, v in json.load(open(SRC + 'news/tool_guides.json')).items() if not k.startswith('_')}
def tool_tabs(v, t):
    g = TGUIDES.get(t['id'])
    if not g: return v
    m = re.search(r'\n  (?:<section class="tstep"|<div class="tfind fafind")', v); e = v.find('\n  <div class="box">')
    assert m and e > m.start(), ('도구 화면 위치를 못 찾음', t['id'])
    from PIL import Image as _Im
    lis = []
    for i, st in enumerate(g['steps'], 1):
        src = f"img/tools/guide/{t['id']}-{i}.webp"
        if os.path.exists(OUT + src):
            w, h = _Im.open(OUT + src).size
            fig = f'<figure><img src="/{src}" width="{w}" height="{h}" loading="lazy" alt="{esc(st["h"])}: {esc(t["title"])} 실제 화면"></figure>'
        else: fig = ''; print('사용법 사진 없음:', src)
        lis.append(f'<li><div class="tgtxt"><span class="tgn">STEP {i}</span><h3>{esc(st["h"])}</h3><p>{esc(st["d"])}</p></div>{fig}</li>')
    n = len(g['steps'])
    # 12/7 사용법 강화: time(걸리는 시간)·need(준비물)·tips(막힐 때 [[상황, 해결]])·ai({h,d,prompt} 결과를 AI에 이어서 맡기는 프롬프트) — 모두 있으면만 보여 준다.
    #  '이어서 쓰면 좋은 도구'는 tools.json rel 의 도구 주소에서 자동으로.
    meta = ''.join(x for x in (f'<span><b>걸리는 시간</b>{esc(g["time"])}</span>' if g.get('time') else '', f'<span><b>준비물</b>{esc(g["need"])}</span>' if g.get('need') else ''))
    tips = ('    <section class="tgtips"><h3>막힐 때는 이렇게</h3><dl>' + ''.join(f'<div><dt>{esc(q)}</dt><dd>{esc(a)}</dd></div>' for q, a in g['tips']) + '</dl></section>\n') if g.get('tips') else ''
    ai = g.get('ai')
    aib = (f'    <section class="tgai"><h3>{esc(ai["h"])}</h3><p>{esc(ai["d"])}</p><div class="pr"><b>복사해서 쓰는 프롬프트</b><div class="pt">{esc(ai["prompt"])}</div>'
           f'<button class="copy dark" type="button" data-copy="{esc(ai["prompt"])}">복사하기</button></div></section>\n') if ai else ''
    nx = [o for r in t.get('rel', []) for o in TOOLS if o['href'] == r]
    nxb = ('    <nav class="tgnext" aria-label="이어서 쓰면 좋은 도구"><b>이어서 쓰면 좋은 도구</b>' + ''.join(f'<a href="{o["href"]}#guide">{esc(o["title"])}</a>' for o in nx) + '</nav>\n') if nx else ''
    small = f'사진으로 {n}단계' + (f'<i> · {esc(g["time"])}</i>' if g.get('time') else '')   # <i> 는 휴대폰에서 숨김(12/28)
    metab = ('<p class="tgmeta">' + meta + '</p>') if meta else ''
    tabs = ('  <div class="ttabs" role="tablist" aria-label="사용법과 도구">'
            f'<button type="button" role="tab" id="ttGuide" data-tp="guide" aria-controls="tpGuide">사용법 <small>{small}</small></button>'
            '<button type="button" role="tab" id="ttTool" data-tp="tool" aria-controls="tpTool">도구 쓰기</button></div>\n')
    guide = ('  <section class="tguide" id="tpGuide" role="tabpanel" aria-labelledby="ttGuide">\n'
             f'    <div class="tgwhat"><p class="tglead">{esc(g["what"])}</p>{metab}<b>이럴 때 씁니다</b><ul class="plain">{"".join(f"<li>{esc(x)}</li>" for x in g["when"])}</ul></div>\n'
             f'    <h2 class="sr">사용법 {n}단계</h2><ol class="tgsteps">{"".join(lis)}</ol>\n' + tips + aib + nxb +   # 11/26(12/8 반영): 제목 단계(h1→h3) 건너뛰지 않게 보이지 않는 h2
             '    <div class="tgend"><button type="button" class="btn" data-tp="tool">도구 쓰러 가기 →</button><span>도구 화면과 사용법은 위 탭으로 언제든 오갈 수 있습니다.</span></div>\n'
             '  </section>\n')
    a = m.start() + 1
    # 12/28 휴대폰에서 도구가 첫 화면에 보이게: 설명은 첫 문장, 안내 딱지는 앞부분만 보이고(.dk2 · .tb2 는 휴대폰에서 숨김 — 같은 내용이 '사용법' 탭과 자주 묻는 질문에 있음),
    #  다른 파일 변환 바로가기(.cvset)는 도구 아래로 옮긴다.
    hd = v[:a]
    # 12/29 제목은 도구 이름만 크게, 괄호·대시 뒤 덧말은 아래 작은 줄로(휴대폰에서 '문서 비교 (두 / 파일에서…'처럼 괄호 중간에서 갈라지던 것)
    hd = re.sub(r'<h1>([^<(—]+?)\s*(?:\(([^<]+)\)|—\s*([^<]+))</h1>', lambda k: f'<h1>{k[1]} <small class="h1s">{k[2] or k[3]}</small></h1>', hd, count=1)
    hd = re.sub(r'(<p class="deck">)(.*?다\.)\s+(.+?)(</p>)', r'\1\2<span class="dk2"> \3</span>\4', hd, count=1, flags=re.S)
    hd = re.sub(r'(<div class="tbadges">.*<span>)([^<]*?)( · [^<]*)(</span></div>)', r'\1\2<span class="tb2">\3</span>\4', hd, count=1)
    cv = re.search(r'\s*<nav class="cvset".*?</nav>', hd, flags=re.S); cvn = ''
    if cv: cvn = '\n  ' + cv.group(0).strip(); hd = hd[:cv.start()] + hd[cv.end():]
    return hd + tabs + guide + '  <div class="tpane" id="tpTool" role="tabpanel" aria-labelledby="ttTool">\n' + v[a:e] + '\n  </div>' + cvn + v[e:]
# 파일 변환표(11/5~): news/convert.json → 변환 도구 페이지 위쪽 바로가기(<!--CVNAV-->)·아래 변환표(<!--CVTABLE-->)와 /tools/convert/.
CV = json.load(open(SRC + 'news/convert.json'))
_CVH = {c['href'] for c in CV['cells'] if c.get('href')}
def cv_nav(cur):
    return ('<nav class="cvset" aria-label="파일 변환"><span>다른 파일 변환</span>'
            + ''.join(f'<a href="{h}#use"{" aria-current=\"page\"" if h == cur else ""}>{esc(n)}</a>' for h, n in CV['nav'])
            + '<a class="cvall" href="/tools/convert/">전체 변환표 →</a></nav>')
def cv_table(cur=None, h2='다른 파일로 바꾸기'):
    cell = {}   # 12/12: 한 칸에 도구 여러 개(예: 동영상 → MP3·GIF)면 차례로 늘어놓는다
    for c in CV['cells']: cell.setdefault((c['from'], c['to']), []).append(c)
    head ='<tr><th scope="col">가진 파일 ＼ 바꿀 결과</th>' + ''.join(f'<th scope="col">{esc(t["name"])}{"<small>" + esc(t["sub"]) + "</small>" if t.get("sub") else ""}</th>' for t in CV['to']) + '</tr>'
    rows = []
    for f in CV['from']:
        tds = []
        for t in CV['to']:
            cs = cell.get((f['k'], t['k'])) or []; lab = f' data-to="{esc(t["name"])}"'; ln = [c for c in cs if c.get('href')]
            if ln: tds.append(f'<td{lab}>' + ''.join(f'<a href="{c["href"]}#use"{" aria-current=\"page\"" if c["href"] == cur else ""} data-ev="convert:{c["href"]}">{esc(c["label"])}</a>' for c in ln) + '</td>')
            elif cs and cs[0].get('tip'): tds.append(f'<td{lab} class="cvtip"><span>{esc(cs[0]["tip"])}</span></td>')
            else: tds.append('<td class="cvno"><span aria-label="없음">–</span></td>')
        on = cur and any(c.get('href') == cur for t in CV['to'] for c in cell.get((f['k'], t['k']), []))
        rows.append(f'<tr{"" if on or not cur else " class=\"cvoff\""}><th scope="row">{esc(f["name"])}{"<small>" + esc(f["sub"]) + "</small>" if f.get("sub") else ""}</th>{"".join(tds)}</tr>')
    return (f'<section class="cvtbl" id="convert" aria-label="파일 변환표">\n    <h2>{h2}</h2>\n    <p>가진 파일(왼쪽)과 바꾸고 싶은 결과(위)가 만나는 칸을 누르면 그 도구로 갑니다. 모두 설치·가입 없이 브라우저 안에서 처리합니다.</p>\n'
            f'    <div class="cvwrap"><table><thead>{head}</thead><tbody>{"".join(rows)}</tbody></table></div>\n' + ('    <p class="cvmore"><a href="/tools/convert/">다른 파일 바꾸기, 전체 변환표 보기 →</a></p>\n' if cur else '') + '  </section>\n')
def cv_fill(v, t):
    if t['href'] not in _CVH and '<!--CVNAV-->' not in v: return v
    v = re.sub(r'\s*<nav class="pdfset".*?</nav>', '\n  <!--CVNAV-->', v, flags=re.S) if '<!--CVNAV-->' not in v else v
    if '<!--CVNAV-->' not in v: v = re.sub(r'(<div class="tbadges">.*?</div>)', r'\1\n  <!--CVNAV-->', v, count=1, flags=re.S)
    if '<!--CVTABLE-->' not in v: v = v.replace('  <section class="tfaq"', '  <!--CVTABLE-->\n  <section class="tfaq"', 1)
    return v.replace('<!--CVNAV-->', cv_nav(t['href'])).replace('<!--CVTABLE-->', cv_table(t['href']))
for t in TOOLS:
    sv = SRC + f"views/tool-{t['id']}.html"
    if t['id'] not in TOOL_SEO or not os.path.exists(sv): continue
    S = TOOL_SEO[t['id']]; js = S['js']
    og = og_from(t['thumb'], 'tool-' + t['id']) if os.path.exists(OUT + t['thumb']) else OG_SITE
    ld = {'@context': 'https://schema.org', '@type': 'WebApplication', 'name': t['title'], 'alternateName': S['alt'], 'url': SITE + t['href'], 'description': S['desc'],
          'image': f'{SITE}/{og}', 'screenshot': f"{SITE}/{t['thumb']}", 'applicationCategory': 'UtilitiesApplication', 'operatingSystem': S.get('os', '웹 브라우저'),
          'browserRequirements': S.get('os', 'JavaScript를 켠 최신 브라우저'), 'featureList': S['feat'], 'inLanguage': 'ko', 'isAccessibleForFree': True,
          'datePublished': t['date'], 'dateModified': max([t.get('mod') or t['date']] + [x[0] for x in UPD.get(t['href'], [])]),
          'offers': {'@type': 'Offer', 'price': '0', 'priceCurrency': 'KRW'}, 'publisher': PUBLISHER}
    v = cv_fill(fix_links(view('tool-' + t['id'])), t)
    if t['id'] == 'free-alternatives': v = fa_render(v)
    if t['id'] == 'ai-subscriptions':  # 요금은 news/vs.json plans(10/29 공식 페이지), 환율은 ai_prices.json 과 같은 값
        _v, _fx = json.load(open(SRC + 'news/vs.json')), json.load(open(SRC + 'news/ai_prices.json'))['fx']
        _sd = {'checked': _v['checked'], 'fx': _fx, 'services': {k: {'name': x['name'], 'plans': x['plans']} for k, x in _v['services'].items()}, 'pairs': [{'id': q['id'], 'a': q['a'], 'b': q['b']} for q in _v['pairs']]}
        assert '<!--SUBDATA-->' in v
        v = v.replace('<!--SUBDATA-->', '<script type="application/json" id="subData">' + json.dumps(_sd, ensure_ascii=False).replace('</', '<\\/') + '</script>')
    v = tool_tabs(v, t)
    # 페이지 끝: 함께 보면 좋은 글 + 다른 무료 도구(사이트 안 링크)
    rels = [rel_item(r) for r in t.get('rel', [])]
    others = [o for o in TOOLS if o['id'] != t['id']]
    # 12/29: 도구 56개를 다 늘어놓아 휴대폰에서 페이지 절반(약 7,000px)을 차지하던 것 → 같은 주제 6개만 먼저. '함께 보면 좋은 글'에 이미 걸린 도구는 뺀다. 나머지도 접힌 채 그대로 있어 검색엔진이 따라갈 수 있다.
    _tc, _tw = set(t.get('cats') or []), set(re.split(r'[\s,·()→]+', t['title'] + ' ' + (t.get('kw') or '')))
    near = sorted((o for o in others if o['href'] not in t.get('rel', [])), key=lambda o: (-len(_tc & set(o.get('cats') or [])), -len(_tw & set(re.split(r'[\s,·()→]+', o['title'] + ' ' + (o.get('kw') or ''))))))[:6]
    tcard = lambda o: f'<a href="{o["href"]}"><b>{esc(o["title"])}</b><span>{esc(o["desc"])}</span></a>'
    nav = ('<nav class="trel" aria-label="함께 보면 좋은 글과 비슷한 무료 도구">\n'
           + (('  <h2>함께 보면 좋은 글</h2>\n  <ul class="plain">' + ''.join(f'<li><a href="{u}">{esc(n)}</a> <span>{k}</span></li>' for u, n, k in rels) + '</ul>\n') if rels else '')
           + '  <h2>비슷한 무료 도구</h2>\n  <div class="trel-tools">' + ''.join(map(tcard, near)) + '</div>\n'
           + f'  <details class="trel-more"><summary>나머지 도구 {len(others) - len(near)}개 모두 보기</summary><div class="trel-tools">' + ''.join(tcard(o) for o in others if o not in near) + '</div></details>\n</nav>\n')
    assert v.count('</article>') == 1, t['id']
    v = v.replace('</article>', upd_box(t['href']) + nav + '</article>')
    fq = faq_of(v)
    extra = LD(*([ld, crumbs(('무료 도구', '/tools/'), (t['title'], t['href']))] + ([fq] if fq else [])))
    # AI 도구(받아쓰기·배경 지우기·화질 올리기)는 /assets/ai-worker.js 안에서 모델을 돌린다. 워커 주소에도 판 번호를 붙이려고 data-worker 로 넘긴다.
    #  모델 파일(Hugging Face)·계산용 .wasm(jsDelivr)은 그 워커가 받는다. URL 로 만든 워커는 이 페이지의 <meta> CSP 를 물려받지 않으므로 페이지 CSP 는 그대로 둔다.
    # 도구 공통(12/29~): 견본으로 해 보기 · 화면 아무 데나 파일 놓기 · 결과를 다음 도구로 이어서 쓰기
    if js: extra += f'<script defer src="/assets/tool-kit.js?v={WIDGET_VER.get("tool-kit.js", VER)}"></script>\n'
    if js: extra += f'<script defer src="/assets/{js}?v={WIDGET_VER.get(js, VER)}"' + (f' data-worker="/assets/ai-worker.js?v={WIDGET_VER.get("ai-worker.js", VER)}"' if js in AI_JS else '') + '></script>\n'
    page(t['href'], 'tool-' + t['id'], f"{S['title']} · SHIFT AI", S['desc'], v, og, 'website', extra, secmeta=SECMETA_EVAL if t['id'] in ('heic-to-jpg', 'ocr', 'jpg-to-pdf', 'table-ocr', 'photo-mosaic', 'bg-remove', 'upscale', 'id-photo') else None)
# AI 서비스 비교(/vs/, 11/2~): news/vs.json — 요금제 칼럼(10/29 각 사 공식 페이지 확인)에 실린 사실만 쓴다. 칼럼을 고칠 때 같이 고칠 것.
VS = json.load(open(SRC + 'news/vs.json'))
_VS, _vsc = VS['services'], next((c for c in C if c['id'] == 'c-ai-plans-compare'), None)
_vsog = og_from(col_img(_vsc), _vsc['id']) if _vsc else OG_SITE
_MXL = {'o': ('<i class="mk mk-o"></i>', '무료로 됨'), 'p': ('<i class="mk mk-p"></i>', '무료는 조금만'), 'x': ('<i class="mk mk-x"></i>', '유료부터'), '-': ('–', '기능 없음'), '?': ('?', '공식 자료로 확인 못 함')}
_VSKEY = {'chatgpt': ['챗GPT', '코덱스', '오픈AI'], 'claude': ['클로드'], 'gemini': ['제미나이', '안티그래비티'], 'grok': ['그록']}
_ymd = lambda d: f"{int(d[:4])}년 {int(d[5:7])}월 {int(d[8:])}일"
def _mx(k): return f'<td class="mx-{"n" if k == "-" else "q" if k == "?" else k}"><span aria-hidden="true">{_MXL[k][0]}</span><span class="sr">{_MXL[k][1]}</span></td>'
def _faq(qa): return '<section class="tfaq" id="faq">\n    <h2>자주 묻는 질문</h2>\n' + ''.join(f'    <details><summary>{q}</summary><p>{a}</p></details>\n' for q, a in qa) + '  </section>\n'
def _vscard(q): return f'<a href="/vs/{q["id"]}/"><b>{esc(_VS[q["a"]]["name"])} vs {esc(_VS[q["b"]]["name"])}</b><span>{esc(q["deck"])}</span></a>'
_FXP = json.load(open(SRC + 'news/ai_prices.json'))['fx']   # 12/21: 비교 페이지 원화 환산 환율도 요금 계산기와 같은 값(ai_prices.json fx)
_fx_vs, _fx_vs_d = f"{_FXP['rate']:,}", f"{int(_FXP['date'][5:7])}월 {int(_FXP['date'][8:10])}일"
_VSROWS = [('무료', 'free'), ('가장 싼 유료', 'low'), ('많이 쓰는 유료', 'pop'), ('최상위 개인 요금제', 'top'), ('팀 요금제 (1인 월)', 'team'), ('원화 결제', 'krw')]
for pr in VS['pairs']:
    X, Y = _VS[pr['a']], _VS[pr['b']]; u = f"/vs/{pr['id']}/"; xn, yn = X['name'], Y['name']
    pay = [it for it in VS['pay'] if any(k in it[1] for k in _VSKEY[pr['a']] + _VSKEY[pr['b']])]
    qa = [('무료로 더 많이 쓸 수 있는 쪽은 어디인가요?', "두 서비스 모두 무료 한도를 숫자로 공개하지 않고 '제한적' 또는 '기본 사용량'이라고만 적어 둡니다. 숫자보다는 위 표처럼 무료로 열린 기능의 종류를 보고 고르는 편이 정확합니다."),
          ('원화로 결제할 수 있나요?', f"{xn}: {X['krw']}. {yn}: {Y['krw']}. 달러 요금에는 세금이 따로 붙을 수 있습니다."),
          ('API로 쓰면 요금이 어떻게 되나요?', '앱 구독료와 API 요금은 따로 매깁니다. API로 직접 쓸 때 한 달에 얼마가 드는지는 <a href="/tools/ai-cost/">AI 요금 계산기</a>에서 원화로 비교할 수 있습니다.')]
    price = ''.join(f'<tr><td>{n}</td><td>{esc(X[k])}</td><td>{esc(Y[k])}</td></tr>' for n, k in _VSROWS)
    mxr = ''.join(f'<tr><th scope="row">{esc(r)}</th>{_mx(X["mx"][i])}{_mx(Y["mx"][i])}</tr>' for i, r in enumerate(VS['mxRows']))
    payl = ''.join(f'<li><b>{esc(t)}</b> {esc(d)}</li>' for t, d in pay)
    oth = ''.join(_vscard(q) for q in VS['pairs'] if q['id'] != pr['id'])
    ck = _ymd(VS['checked'])
    main = (f'<main id="v-vs"><article class="article narrow vs">\n'
            f'  <a class="back" href="/vs/">← AI 서비스 비교</a>\n'
            f'  <span class="cat">AI 서비스 비교 · 각 사 공식 페이지 {ck} 확인</span>\n'
            f'  <h1>{esc(xn)} vs {esc(yn)}</h1>\n'
            f'  <p class="deck">{esc(pr["deck"])}</p>\n'
            f'  <div class="vspick"><div><b>{esc(xn)} 쪽이 맞는 사람</b><p>{esc(X["fit"])}</p></div><div><b>{esc(yn)} 쪽이 맞는 사람</b><p>{esc(Y["fit"])}</p></div></div>\n'
            f'  <h2>한 달 요금</h2>\n'
            f'  <div class="tbl"><table class="dtable"><thead><tr><th></th><th>{esc(xn)}</th><th>{esc(yn)}</th></tr></thead><tbody>{price}</tbody></table></div>\n'
            f'  <p class="vsnote">각 사 공식 요금 페이지·도움말 기준({ck} 확인). 원화 금액은 1달러={_fx_vs}원(한국자금중개 {_fx_vs_d} 매매기준율)으로 바꾼 값이고, 달러 요금에는 세금이 따로 붙을 수 있습니다.</p>\n'
            f'  <h2>무료로 되는 기능</h2>\n'
            f'  <div class="tbl"><table class="dtable mx"><thead><tr><th></th><th>{esc(xn)}</th><th>{esc(yn)}</th></tr></thead><tbody>{mxr}</tbody></table></div>\n'
            f'  <p class="vsnote"><span class="vz-key"><i class="mk mk-o mx-o"></i> 무료로 됨 · <i class="mk mk-p mx-p"></i> 무료는 조금만 · <i class="mk mk-x mx-x"></i> 유료부터 · – 기능 없음 · ? 공식 자료로 확인 못 함.</span> {esc(VS["mxNote"])}</p>\n'
            f'  <h3>{esc(xn)} 무료로 되는 것</h3><p>{esc(X["freeText"])}</p>\n'
            f'  <h3>{esc(yn)} 무료로 되는 것</h3><p>{esc(Y["freeText"])}</p>\n'
            f'  <h2>돈을 내야 하는 순간</h2>\n'
            f'  <ul class="plain vspay">{payl}</ul>\n'
            f'  {_faq(qa)}'
            f'  <div class="box"><b>틀릴 수 있는 지점</b>\n'
            f'    <p>이 비교는 {ck} 각 사 공식 요금 페이지 기준입니다. 네 회사 모두 올해 한 번 이상 요금제를 바꿨고 무료 한도는 숫자 없이 수시로 조정됩니다. 결제하기 전에 각 사 요금 페이지에서 원화 금액과 세금 포함 여부를 한 번 더 확인하세요.</p>\n'
            f'    <ul class="plain"><li><a href="{VS["column"]}">챗GPT·클로드·제미나이·그록 요금제 비교 (네 서비스 한 번에)</a></li><li><a href="{X["fam"]}">{esc(xn)} 서비스 한 번에 정리</a></li><li><a href="{Y["fam"]}">{esc(yn)} 서비스 한 번에 정리</a></li><li><a href="/dict/{X["dict"]}/">{esc(xn)} 최신 소식</a> · <a href="/dict/{Y["dict"]}/">{esc(yn)} 최신 소식</a></li></ul>\n'
            f'  </div>\n'
            f'  {upd_box(u)}'
            f'  <nav class="trel" aria-label="다른 비교"><h2>다른 비교</h2><div class="trel-tools">{oth}</div></nav>\n'
            f'</article></main>')
    title = f"{xn} vs {yn} 비교 — 요금·무료로 되는 것·맞는 사람 ({int(VS['checked'][5:7])}월 기준) · SHIFT AI"
    ld = {'@context': 'https://schema.org', '@type': 'Article', 'headline': f"{xn} vs {yn} 비교", 'description': pr['deck'], 'image': [f'{SITE}/{_vsog}'],
          'datePublished': kst('2026-11-02'), 'dateModified': modd(u, '2026-11-02'), 'author': AUTHOR, 'publisher': PUBLISHER, 'mainEntityOfPage': SITE + u, 'inLanguage': 'ko',
          'about': [{'@type': 'SoftwareApplication', 'name': xn, 'applicationCategory': 'AI 챗봇'}, {'@type': 'SoftwareApplication', 'name': yn, 'applicationCategory': 'AI 챗봇'}]}
    fq = {'@context': 'https://schema.org', '@type': 'FAQPage', 'mainEntity': [{'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': re.sub(r'href="/', f'href="{SITE}/', a)}} for q, a in qa]}
    page(u, 'vs-' + pr['id'], title, pr['deck'], main, _vsog, 'article', LD(ld, crumbs(('AI 서비스 비교', '/vs/'), (f"{xn} vs {yn}", u)), fq))
_vsi = (f'<main id="v-vsindex"><div class="ph"><span class="hk2">AI VS</span><h1>AI 서비스 비교</h1><p><span class="nw">챗GPT·클로드·제미나이·그록을</span> <span class="nw">둘씩 놓고 요금과 무료 범위,</span> <span class="nw">잘 맞는 사람을 비교했습니다.</span> <span class="nw">모든 값은 {_ymd(VS["checked"])}</span> <span class="nw">각 사 공식 페이지에서 확인했습니다.</span></p></div>\n'
        f'  <div class="trel-tools vsidx">{"".join(_vscard(q) for q in VS["pairs"])}</div>\n'
        f'  <div class="box vsall"><b>네 서비스를 한 번에 보려면</b><p><a href="{VS["column"]}">챗GPT·클로드·제미나이·그록 요금제 비교, 무료로 어디까지 되고 언제 돈을 내야 할까</a> · API로 쓸 때 비용은 <a href="/tools/ai-cost/">AI 요금 계산기</a></p></div>\n'
        f'{FOLLOWBOX}\n</main>')
page('/vs/', 'vs', 'AI 서비스 비교 — 챗GPT vs 클로드·제미나이·그록 요금과 무료 범위 · SHIFT AI', '챗GPT·클로드·제미나이·그록을 둘씩 놓고 한 달 요금, 무료로 되는 기능, 돈을 내야 하는 순간, 잘 맞는 사람을 비교했습니다. 각 사 공식 요금 페이지 기준입니다.',
     _vsi, _vsog, 'website', LD(crumbs(('AI 서비스 비교', '/vs/')), {'@context': 'https://schema.org', '@type': 'ItemList', 'name': 'AI 서비스 비교', 'itemListElement': [{'@type': 'ListItem', 'position': i + 1, 'url': f"{SITE}/vs/{q['id']}/", 'name': f"{_VS[q['a']]['name']} vs {_VS[q['b']]['name']}"} for i, q in enumerate(VS['pairs'])]}))
# 주간 AI 판정(/weekly/, 11/3~)·판정 모아보기(/verdict/, 11/2~)는 11/29 사용자 결정으로 뺐다("판정이라는 것 자체가 이상하다").
#  예전 주소(검색·지난 주간 메일에 남은 링크)는 AI 뉴스(/news/)로 넘긴다. 사이트맵에는 넣지 않는다.
_wk = lambda d: (datetime.date.fromisoformat(d) - datetime.timedelta(days=datetime.date.fromisoformat(d).weekday())).isoformat()
_W = {}
for a in A: _W.setdefault(_wk(a['date']), []).append(a)
def _goto(old, new):
    os.makedirs(OUT + old.strip('/'), exist_ok=True)
    open(OUT + old.strip('/') + '/index.html', 'w').write(f'''<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><title>AI 뉴스 · SHIFT AI</title>
<link rel="canonical" href="{SITE}{new}"><meta name="robots" content="noindex,follow">
<meta http-equiv="refresh" content="0; url={new}"><script>location.replace("{new}")</script></head>
<body><a href="{new}">AI 뉴스로 이동</a></body></html>
''')
for _old in ['/verdict/', '/weekly/'] + [f'/weekly/{m}/' for m in sorted(_W)]:
    _goto(_old, '/news/')
# 길잡이(/guide/, 11/3~): news/guides.json. 이미 확인한 튜토리얼·무료 도구·프롬프트를 일 단위로 묶고, 관련 기사는 기사 끝 '함께 보면 좋은 콘텐츠'이 이 길잡이를 고른 기사로 채운다.
GD = json.load(open(SRC + 'news/guides.json'))
GUIDES = [g for g in GD['guides'] if g.get('page')]
_TB, _TL = {t['id']: t for t in T}, {t['id']: t for t in TOOLS}
_PR = {f"{t['id'][2:]}-{i + 1}": (t, it) for t in T for i, it in enumerate(t['items']) if it.get('prompt')}
_card = lambda h, b, sp, ev='': f'<a href="{h}"{ev}><b>{esc(b)}</b><span>{esc(sp)}</span></a>'
_abs = lambda x: re.sub(r'href="/', f'href="{SITE}/', x)
GUIDE_LAST = {}
for g in GUIDES:
    u = f"/guide/{g['id']}/"
    rel = [a for a in sorted(A, key=lambda a: a['date'] + (a.get('time') or ''), reverse=True) if any(x[1] == u for x in a.get('nx', []))][:6]
    tuts, tools = [_TB[x] for x in g.get('tuts', [])], [_TL[x] for x in g.get('tools', [])]
    steps = ''.join(f'<li><b>{esc(h)}</b><p>{esc(d)} <a href="{lk}">{"도구 열기" if lk.startswith("/tools/") else "비교 보기" if lk.startswith("/vs/") else "자세히 보기"} →</a></p></li>' for h, d, lk in g['steps'])
    prs = ''.join(f'<div class="pr gpr"><b>{esc(it["h"])}</b><div class="pt">{esc(it["prompt"])}</div><div class="pra"><button class="copy dark" data-copy="{esc(it["prompt"])}">복사하기</button>'
                  f'<a href="/tutorial/{t["id"][2:]}/">나온 글: {esc(t["title"])}</a></div></div>' for t, it in (_PR[x] for x in g.get('prompts', [])))
    warns = [x for t in tuts for x in (t.get('limits') or [])[:1]][:3]
    faq = g.get('faq', [])
    main = (f'<main id="v-guide"><article class="article narrow guide">\n  <a class="back" href="/guide/">← AI 길잡이</a>\n  <span class="cat">AI 길잡이 · 일 단위로 찾기</span>\n'
            f'  <h1>{esc(g["h1"])}</h1>\n  <p class="deck">{esc(g["deck"])}</p>\n'
            f'  <div class="sec"><h2>이 순서로 하면 됩니다</h2></div>\n  <ol class="gsteps">{steps}</ol>\n'
            + (f'  <div class="sec"><h2>복사해서 바로 쓰는 프롬프트</h2><a class="more" href="/prompts/">프롬프트 모음 →</a></div>\n  <div class="gprs">{prs}</div>\n' if prs else '')
            + (f'  <div class="sec"><h2>무료 도구</h2></div>\n  <div class="trel-tools">{"".join(_card(t["href"], t["title"], t["desc"]) for t in tools)}</div>\n' if tools else '')
            + f'  <div class="sec"><h2>자세히 따라 하기</h2></div>\n  <div class="trel-tools">{"".join(_card("/tutorial/" + t["id"][2:] + "/", t["title"], t["deck"]) for t in tuts)}</div>\n'
            + (f'  <div class="box"><b>먼저 알아 둘 것</b><ul class="plain">{"".join(f"<li>{esc(w)}</li>" for w in warns)}</ul></div>\n' if warns else '')
            + (f'  <div class="sec"><h2>관련 기사</h2></div>\n  <ul class="plain wkrest">' + ''.join(f'<li><a href="/news/{a["id"]}/">{esc(a["title"])}</a></li>' for a in rel) + '</ul>\n' if rel else '')
            + (_faq(faq) if faq else '')
            + f'  <nav class="trel" aria-label="다른 길잡이"><h2>다른 일 찾기</h2><div class="trel-tools">{"".join(_card("/guide/" + x["id"] + "/", x["h1"], x["card"]) for x in GUIDES if x is not g)}</div></nav>\n'
            + f'{FOLLOWBOX}\n</article></main>')
    og = og_from(tuts[0]['thumb'], 'g-' + g['id']) if tuts and os.path.exists(OUT + tuts[0]['thumb']) else OG_SITE
    mod = max([t.get('mod') or t['date'] for t in tuts] + [t.get('mod') or t['date'] for t in tools] + [g.get('date') or '2026-11-03'])
    GUIDE_LAST[u] = max([mod] + [a['date'] for a in rel])
    ld = {'@context': 'https://schema.org', '@type': 'Article', 'headline': g['h1'], 'description': g['deck'], 'image': [f'{SITE}/{og}'], 'datePublished': kst(g.get('date') or '2026-11-03'), 'dateModified': kst(mod),
          'author': AUTHOR, 'publisher': PUBLISHER, 'mainEntityOfPage': SITE + u, 'inLanguage': 'ko'}
    fq = {'@context': 'https://schema.org', '@type': 'FAQPage', 'mainEntity': [{'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': _abs(a)}} for q, a in faq]}
    page(u, 'guide-' + g['id'], g['title'] + ' · SHIFT AI', g['deck'], main, og, 'article', LD(*([ld, crumbs(('AI 길잡이', '/guide/'), (g['h1'], u))] + ([fq] if faq else []))))
page('/guide/', 'guide', 'AI 길잡이 — 회의록·PDF 요약·메일·엑셀, 일 단위로 찾는 AI 활용법 · SHIFT AI', '회의록 정리, PDF 요약, 메일 답장, 엑셀 수식, 이력서 검토처럼 하려는 일을 고르면 따라 할 순서와 복사해 쓰는 프롬프트, 무료 도구를 함께 봅니다.',
     f'<main id="v-guideindex"><div class="ph"><span class="hk2">GUIDE</span><h1>AI 길잡이</h1><p><span class="nw">하려는 일부터 고르세요.</span> <span class="nw">따라 할 순서와 프롬프트,</span> <span class="nw">무료 도구와 관련 기사가</span> <span class="nw">함께 붙어 있습니다.</span></p></div>\n'
     f'  <div class="trel-tools vsidx">{"".join(_card("/guide/" + g["id"] + "/", g["h1"], g["card"]) for g in GUIDES)}</div>\n{FOLLOWBOX}\n</main>', OG_SITE, 'website',
     LD(crumbs(('AI 길잡이', '/guide/')), {'@context': 'https://schema.org', '@type': 'ItemList', 'name': 'AI 길잡이', 'itemListElement': [{'@type': 'ListItem', 'position': i + 1, 'url': f"{SITE}/guide/{g['id']}/", 'name': g['h1']} for i, g in enumerate(GUIDES)]}))
# 헷갈리는 AI 용어 비교(/dict/diff/, 11/11~): news/term_diff.json. 사전의 두 용어를 표 하나로 견주고 두 용어 페이지와 서로 잇는다(검사는 assemble.py).
DIFFS = json.load(open(SRC + 'news/term_diff.json'))['diffs'] if os.path.exists(SRC + 'news/term_diff.json') else []
_slugT = {x['s']: x for x in TERMS}
def _difflink(u):
    m = re.fullmatch(r'/dict/([a-z0-9-]+)/', u)
    if m: x = _slugT[m.group(1)]; return u, f"{x['t']} 뜻", x['d']
    h, t, k = rel_item(u); return h, t, k
for d in DIFFS:
    u = f"/dict/diff/{d['id']}/"; A_, B_ = _termBy[d['a']], _termBy[d['b']]; short = d['title'].split(' — ')[0]
    rows = ''.join(f'<tr><td>{esc(r[0])}</td><td>{esc(r[1])}</td><td>{esc(r[2])}</td></tr>' for r in d['rows'])
    faq = d.get('faq', [])
    main = (f'<main id="v-diff"><article class="article narrow guide tdiffp">\n  <a class="back" href="/dict/diff/">← 헷갈리는 AI 용어</a>\n  <span class="cat">AI 사전 · 헷갈리는 말</span>\n'
            f'  <h1>{esc(d["h1"])}</h1>\n  <p class="deck">{esc(d["one"])}</p>\n'
            f'  <div class="tbl"><table class="dtable tdifft"><thead><tr><th></th><th>{esc(d["a"])}</th><th>{esc(d["b"])}</th></tr></thead><tbody>{rows}</tbody></table></div>\n'
            + ''.join(f'  <p class="tdiffb">{esc(x)}</p>\n' for x in d['body'])
            + '  <div class="sec"><h2>한 줄 뜻</h2></div>\n  <dl class="terms">' + ''.join(f'<div class="term"><dt><a href="/dict/{x["s"]}/">{esc(x["t"])}</a><small>{esc(x.get("en") or "")}</small></dt><dd>{esc(x["d"])}</dd></div>' for x in (A_, B_)) + '</dl>\n'
            + (_faq(faq) if faq else '')
            + ('  <div class="sec"><h2>이어서 보기</h2></div>\n  <div class="trel-tools">' + ''.join(_card(h, t, k) for h, t, k in map(_difflink, d.get('links', []))) + '</div>\n' if d.get('links') else '')
            + '  <nav class="trel" aria-label="다른 비교"><h2>다른 헷갈리는 말</h2><div class="trel-tools">' + ''.join(_card(f"/dict/diff/{x['id']}/", x['title'].split(' — ')[0], x['one']) for x in DIFFS if x is not d) + '</div></nav>\n'
            + f'{FOLLOWBOX}\n</article></main>')
    ld = {'@context': 'https://schema.org', '@type': 'Article', 'headline': short, 'description': d['one'], 'image': [f'{SITE}/{OG_SITE}'], 'datePublished': kst(d['date']), 'dateModified': kst(d['date']),
          'author': AUTHOR, 'publisher': PUBLISHER, 'mainEntityOfPage': SITE + u, 'inLanguage': 'ko',
          'about': [{'@type': 'DefinedTerm', 'name': x['t'], 'url': f"{SITE}/dict/{x['s']}/"} for x in (A_, B_)]}
    fq = {'@context': 'https://schema.org', '@type': 'FAQPage', 'mainEntity': [{'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': _abs(x)}} for q, x in faq]}
    page(u, 'diff-' + d['id'], d['title'] + ' · SHIFT AI 사전', d['one'], main, OG_SITE, 'article', LD(*([ld, crumbs(('AI 사전', '/dict/'), ('헷갈리는 말', '/dict/diff/'), (short, u))] + ([fq] if faq else []))))
if DIFFS:
    page('/dict/diff/', 'diff', '헷갈리는 AI 용어 차이 — 에이전트·챗봇, RAG·파인튜닝, 머신러닝·딥러닝 · SHIFT AI 사전', '비슷해 보여 자주 섞어 쓰는 AI 용어를 둘씩 견줬습니다. 한 문장 답과 비교표, 자주 묻는 질문으로 차이를 확인하고 AI 사전의 뜻풀이로 이어서 봅니다.',
         '<main id="v-diffindex"><div class="ph"><span class="hk2">AI DICTIONARY</span><h1>헷갈리는 AI 용어</h1><p><span class="nw">비슷해 보여 섞어 쓰는 말을</span> <span class="nw">둘씩 견줬습니다.</span> <span class="nw">한 문장 답과 비교표로</span> <span class="nw">차이를 확인하세요.</span></p></div>\n'
         f'  <div class="trel-tools vsidx">{"".join(_card("/dict/diff/" + d["id"] + "/", d["title"].split(" — ")[0], d["one"]) for d in DIFFS)}</div>\n  <p class="dictmore"><a href="/dict/">AI 사전 전체 {len(TERMS)}개 보기 →</a></p>\n{FOLLOWBOX}\n</main>', OG_SITE, 'website',
         LD(crumbs(('AI 사전', '/dict/'), ('헷갈리는 말', '/dict/diff/')), {'@context': 'https://schema.org', '@type': 'ItemList', 'name': '헷갈리는 AI 용어', 'itemListElement': [{'@type': 'ListItem', 'position': i + 1, 'url': f"{SITE}/dict/diff/{d['id']}/", 'name': d['title'].split(' — ')[0]} for i, d in enumerate(DIFFS)]}))
# 스레드 실용 팁 모음(/tips/, 11/11~): _src/fetch_tips.py 가 shift-threads 의 올린 글 기록에서 받아 쌓은 news/tips.json 을 그대로 그린다.
#  스레드 글투(해요체)라 사이트 문체 검사 대상이 아니다. '복붙용 프롬프트'로 시작하는 덩어리는 복사 버튼을 붙인다.
TIPS = json.load(open(SRC + 'news/tips.json')) if os.path.exists(SRC + 'news/tips.json') else []
if TIPS:
    _TAGKO = {'Copy Prompt': '복붙 프롬프트', 'Prompt Tip': '프롬프트 팁', 'AI Tip': 'AI 팁', 'Gemini Tip': '제미나이 팁', 'ChatGPT Tip': '챗GPT 팁', 'Claude Tip': '클로드 팁', 'Free Tool': '무료 도구', 'Privacy Tip': '개인정보 팁'}
    _host = lambda u: re.sub(r'^https://(www\.)?', '', u).split('/')[0]
    _lk = lambda s: re.sub(r'https://[^\s<]+', lambda m: f'<a href="{m.group(0)}" target="_blank" rel="noopener">{_host(m.group(0).replace("&amp;", "&"))}</a>', esc(s))
    _para = lambda s: ''.join('<p>' + '<br>'.join(_lk(x) for x in blk.split('\n')) + '</p>' for blk in re.split(r'\n\s*\n', s) if blk.strip())
    def _tip(t):
        tid = 'tip-' + t['id'].replace('-howto', ''); y, m, d = t['date'].split('-'); out = ''
        for part in t['parts'][1:]:
            head, _, rest = part.partition('\n')
            if head.startswith('복붙') and '프롬프트' in head and rest.strip():
                pr, _, note = rest.strip().partition('\n※'); pr = pr.strip()
                out += (f'<div class="pr gpr"><b>복사해서 쓰는 프롬프트</b><div class="pt">{esc(pr)}</div><div class="pra"><button class="copy dark" data-copy="{esc(pr)}">복사하기</button></div></div>'
                        + (f'<p class="tipn">※{_lk(note)}</p>' if note.strip() else ''))
            else: out += f'<div class="tipb tipx">{_para(part)}</div>'
        return (f'<article class="tip" id="{tid}">\n  <div class="tipk"><span>{esc(_TAGKO.get(t["tag"], t["tag"] or "실용 팁"))}</span><time datetime="{t["date"]}">{int(m)}월 {int(d)}일</time></div>\n'
                f'  <h2><a href="#{tid}">{esc(t["title"])}</a></h2>\n' + (f'  <p class="tipsub">{esc(t["sub"])}</p>\n' if t.get('sub') else '')
                + f'  <div class="tipb">{_para(t["parts"][0])}</div>\n  {out}\n'
                f'  <p class="tipf"><a href="{esc(t["link"])}" target="_blank" rel="noopener" data-ev="tips-threads:{tid}">스레드에서 보기 ↗</a></p>\n</article>\n')
    _tid = lambda t: 'tip-' + t['id'].replace('-howto', '')
    page('/tips/', 'tips', f'AI 실용 팁 모음 {len(TIPS)}개 — 복붙 프롬프트·무료 도구, 날마다 쌓이는 팁 · SHIFT AI',
         '거절 메일, 회의 메모, 엑셀 수식, 계약서 검토처럼 바로 써먹는 AI 팁을 날짜순으로 모았습니다. SHIFT AI 스레드에 날마다 올리는 팁이 그대로 쌓이고, 프롬프트는 복사해서 붙여 넣으면 됩니다.',
         '<main id="v-tips"><div class="narrow tips">\n  <div class="ph"><span class="hk2">TIPS</span><h1>실용 팁 모음</h1><p><span class="nw">SHIFT AI 스레드에 날마다 올리는</span> <span class="nw">실용 팁을 모았습니다.</span> <span class="nw">프롬프트는 복사해서</span> <span class="nw">그대로 붙여 넣으면 됩니다.</span></p></div>\n'
         f'  <nav class="tiptoc" aria-label="팁 목록"><b>모아 둔 팁 {len(TIPS)}개</b><ol>' + ''.join(f'<li><a href="#{_tid(t)}">{esc(t["title"])}</a></li>' for t in TIPS[:40]) + '</ol></nav>\n'
         + ''.join(_tip(t) for t in TIPS)
         + '  <p class="tipmore">새 팁은 <a href="https://www.threads.com/@shift_ai_magazine" target="_blank" rel="noopener">스레드 @shift_ai_magazine</a>에 먼저 올라옵니다. 일 단위로 묶은 프롬프트는 <a href="/prompts/">복붙 프롬프트 모음</a>에 있습니다.</p>\n'
         f'{FOLLOWBOX}\n</div></main>', OG_SITE, 'website',
         LD(crumbs(('실용 팁 모음', '/tips/')), {'@context': 'https://schema.org', '@type': 'CollectionPage', 'name': 'SHIFT AI 실용 팁 모음', 'url': SITE + '/tips/', 'inLanguage': 'ko', 'publisher': PUBLISHER,
            'mainEntity': {'@type': 'ItemList', 'itemListElement': [{'@type': 'ListItem', 'position': i + 1, 'name': t['title'], 'url': f"{SITE}/tips/#{_tid(t)}"} for i, t in enumerate(TIPS[:100])]}}))
page('/search/', 'search', '검색 · SHIFT AI', 'SHIFT의 무료 도구·AI 뉴스·데일리 이슈·튜토리얼·AI 사전을 한 번에 찾습니다.', STATIC['search'], OG_SITE, 'website', '', 'noindex,follow')

# 파일 변환 모음(/tools/convert/, 11/5~): 변환표 + 변환 도구 카드 + 자주 묻는 질문. 변환표 칸은 news/convert.json.
_cvtools = [x for x in TOOLS if x['href'] in _CVH]
_cvfaq = [('파일이 서버로 올라가나요?', '올라가지 않습니다. 이 표에 있는 변환은 모두 내 브라우저 안에서 합니다. 변환 프로그램만 처음 한 번 SHIFT AI 서버에서 받아 오고, 넣은 파일은 어디에도 보내지 않습니다.'),
          ('한글(HWP)·워드를 PDF로 바꾸는 칸은 왜 링크가 없나요?', '한글·워드 문서를 쪽 모양 그대로 PDF로 만들려면 글꼴과 쪽 배치를 그 프로그램처럼 그려야 해서 브라우저만으로는 정확히 만들 수 없습니다. 한글은 \'파일 → PDF로 저장하기\', 워드·파워포인트는 \'다른 이름으로 저장 → PDF\'를 쓰는 편이 가장 정확합니다. 글자와 표만 필요하면 <a href="/tools/doc-to-text/">한글·워드·PPT 글자 뽑기</a>를 쓰세요.'),
          ('JPG를 PDF로, PDF를 JPG로 바꾸려면요?', '사진을 PDF로 묶을 때는 <a href="/tools/jpg-to-pdf/">JPG → PDF 변환</a>, PDF 쪽을 사진으로 저장할 때는 <a href="/tools/pdf-to-jpg/">PDF → JPG 변환</a>을 쓰세요. 둘 다 여러 장을 한 번에 처리합니다.'),
          ('AI에 올리기 좋은 형식은 무엇인가요?', '챗GPT·클로드·제미나이에는 글자로 바꾼 마크다운이 가장 가볍고 정확합니다. PDF는 <a href="/tools/pdf-to-text/">PDF 글자 뽑기</a>, 한글·워드·파워포인트는 <a href="/tools/doc-to-text/">글자 뽑기</a>, 엑셀은 <a href="/tools/table-to-markdown/">마크다운 표 변환</a>으로 바꾼 뒤 붙여 넣으면 표가 깨지지 않습니다.'),
          ('PNG를 JPG로, 동영상을 MP3·GIF로 바꾸려면요?', '그림 형식은 <a href="/tools/image-convert/">이미지 확장자 변환</a>에서 PNG·JPG·WebP를 서로 바꿉니다. 영상에서 소리만 뽑을 때는 <a href="/tools/mp4-to-mp3/">MP3 변환</a>, 몇 초를 움직이는 그림으로 만들 때는 <a href="/tools/video-to-gif/">동영상 GIF 만들기</a>를 쓰세요.'),
          ('챗GPT 답을 워드 파일로 만들 수 있나요?', '<a href="/tools/markdown-to-word/">AI 답변 워드 변환</a>에 답을 붙여 넣으면 제목·목록·표를 살린 워드(.docx) 파일을 만듭니다. 엑셀·CSV·JSON 사이는 <a href="/tools/excel-to-csv/">엑셀 CSV 변환</a>으로 바꿉니다.')]
_cvmain = ('<main id="v-convert">\n<article class="article tool">\n  <a class="back" href="/tools/">← 무료 도구</a>\n  <span class="cat">무료 도구 · 파일 변환</span>\n'
           '  <h1>파일 변환표 — JPG·PNG·PDF·MP3·GIF·엑셀·워드 무료 변환</h1>\n'
           '  <p class="deck">가진 파일과 바꾸고 싶은 결과를 고르면 맞는 무료 도구로 바로 갑니다. PNG·JPG·WebP를 서로, JPG를 PDF로, PDF를 JPG나 텍스트로, 동영상을 MP3·GIF로, 엑셀을 CSV·JSON으로, AI 답변을 워드로, 한글(HWP)·워드·파워포인트를 텍스트로 바꿉니다. 모두 설치·가입 없이 이 브라우저 안에서 처리합니다.</p>\n'
           '  <div class="tbadges"><span>무료</span><span>설치·가입 없음</span><span>파일은 이 브라우저 안에서만 처리 · 어디에도 올리지 않음</span></div>\n'
           + cv_table(None, '파일 변환표')
           + '  <div class="sec"><h2>변환 도구 모두 보기</h2></div>\n  <div class="trel-tools">' + ''.join(f'<a href="{o["href"]}"><b>{esc(o["title"])}</b><span>{esc(o["desc"])}</span></a>' for o in _cvtools) + '</div>\n'
           + _faq(_cvfaq).replace('<section class="tfaq"', '  <section class="tfaq"', 1) + FOLLOWBOX + '\n</article>\n</main>')
_cvld = {'@context': 'https://schema.org', '@type': 'ItemList', 'name': 'SHIFT AI 무료 파일 변환', 'itemListElement': [{'@type': 'ListItem', 'position': i + 1, 'url': SITE + x['href'], 'name': x['title']} for i, x in enumerate(_cvtools)]}
_cvq = {'@context': 'https://schema.org', '@type': 'FAQPage', 'mainEntity': [{'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': html.unescape(re.sub(r'href="/', f'href="{SITE}/', a))}} for q, a in _cvfaq]}
page('/tools/convert/', 'tool-convert', '파일 변환 무료 — PNG JPG 변환, JPG PDF 변환, MP4 MP3 변환, 엑셀 CSV 변환, 한글 HWP 텍스트 변환 · SHIFT AI',
     'PNG·JPG·WebP 확장자, JPG를 PDF로, PDF를 JPG·텍스트로, 동영상을 MP3·GIF로, 엑셀을 CSV·JSON으로, AI 답변을 워드로, 한글(HWP·HWPX)·워드·파워포인트를 텍스트로 바꾸는 무료 변환표입니다. 설치·가입 없이 브라우저 안에서 처리하고 파일은 서버에 올리지 않습니다.',
     _cvmain, OG_SITE, 'website', LD(crumbs(('무료 도구', '/tools/'), ('파일 변환표', '/tools/convert/')), _cvld, _cvq))
# ---- 사이트맵·RSS·robots ----
last = {'/': max(a['date'] for a in A)}
for a in A: last[f"/news/{a['id']}/"] = a['date']
for t in T: last[f"/tutorial/{t['id'][2:]}/"] = t['date']
for c in C: last[f"/column/{c['id'][2:]}/"] = c['date']
for d in DY: last[f"/daily/{d['date']}/"] = d['date']
last.update(termLast)
for t in TOOLS: last[t['href']] = t.get('mod') or t['date']
for _p in ['/vs/'] + [f"/vs/{q['id']}/" for q in VS['pairs']]: last[_p] = '2026-11-02'
if TOOLS: last['/tools/'] = max(t.get('mod') or t['date'] for t in TOOLS)
if _cvtools: last['/tools/convert/'] = max(t.get('mod') or t['date'] for t in _cvtools)
for _p, _d in GUIDE_LAST.items(): last[_p] = _d
if GUIDE_LAST: last['/guide/'] = max(GUIDE_LAST.values())
if TIPS: last['/tips/'] = max(t['date'] for t in TIPS)
if DIFFS: last['/dict/diff/'] = max(d['date'] for d in DIFFS)
for d in DIFFS: last[f"/dict/diff/{d['id']}/"] = d['date']
for _p, _u in UPD.items(): last[_p] = max([last.get(_p, '')] + [x[0] for x in _u])
# 대표 이미지(구글 이미지 검색): 기사·튜토리얼·칼럼·데일리·무료 도구. 사이트 로고는 넣지 않는다.
PIMG = {}
for a in A: PIMG[f"/news/{a['id']}/"] = img_of(a)
for t in T: PIMG[f"/tutorial/{t['id'][2:]}/"] = t['thumb']
for c in C: PIMG[f"/column/{c['id'][2:]}/"] = col_img(c)
for d in DY: PIMG[f"/daily/{d['date']}/"] = day_img(d)
for t in TOOLS: PIMG[t['href']] = t['thumb']
for g in GUIDES:
    if g.get('tuts') and g['tuts'][0] in _TB: PIMG[f"/guide/{g['id']}/"] = _TB[g['tuts'][0]]['thumb']
sm = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">']
for p in PAGES:
    if p in ('/privacy/', '/search/'): continue
    im = PIMG.get(p)
    im = f'<image:image><image:loc>{SITE}/{esc(im)}</image:loc></image:image>' if im and 'logo' not in im and os.path.exists(OUT + im) else ''
    sm.append(f'<url><loc>{SITE}{p}</loc>' + (f'<lastmod>{last[p]}</lastmod>' if p in last else f'<lastmod>{last["/"]}</lastmod>') + im + '</url>')
sm.append('</urlset>')
open(OUT + 'sitemap.xml', 'w').write('\n'.join(sm) + '\n')
# 다음(Daum) 웹마스터도구 소유 확인 줄(10/29 사용자가 발급, 지우면 인증이 풀림)
DAUM_VERIFY = '#DaumWebMasterTool:6dc606a8387b0de59eded7151dcfeb0c85e1bc4536f5959dca7e3047ede34d5b:/muGpe/rLcLTp+f7AlrcFg=='
open(OUT + 'robots.txt', 'w').write(f'User-agent: *\nAllow: /\n\nSitemap: {SITE}/sitemap.xml\nSitemap: {SITE}/news-sitemap.xml\n\n{DAUM_VERIFY}\n')
# 구글 뉴스 사이트맵: 최근 48시간 안에 올린 기사(빌드할 때마다 다시 만든다)
_now = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9)))
_pub = lambda a: datetime.datetime.fromisoformat(kst(a['date'], a.get('time') or '09:00'))
nsm = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">']
for a in sorted(A, key=_pub, reverse=True):
    if _now - _pub(a) > datetime.timedelta(hours=48): continue
    nsm.append(f"<url><loc>{SITE}/news/{a['id']}/</loc><news:news><news:publication><news:name>SHIFT AI</news:name><news:language>ko</news:language></news:publication>"
               f"<news:publication_date>{kst(a['date'], a.get('time') or '09:00')}</news:publication_date><news:title>{esc(a['title'])}</news:title></news:news></url>")
nsm.append('</urlset>')
open(OUT + 'news-sitemap.xml', 'w').write('\n'.join(nsm) + '\n')
# IndexNow(네이버·빙 등에 새 글 바로 알림): 키 파일은 사이트 맨 위에. 알림은 .github/workflows/indexnow.yml
INDEXNOW_KEY = 'd86c2cf3f63249de49f140eff101c95d'
open(OUT + INDEXNOW_KEY + '.txt', 'w').write(INDEXNOW_KEY)
# llms.txt: AI 검색(챗GPT·퍼플렉시티 등)이 사이트를 읽기 쉽게 정리한 안내
_ll = [f'# SHIFT AI (시프트 AI)', '', f'> {LISTS["about"][1]} 모든 기사는 회사 발표·논문·공식 문서 같은 원문을 출처로 씁니다. 한국어 사이트입니다.', '',
       '## 섹션', f'- [AI 뉴스]({SITE}/news/): 이번 주 인공지능 소식', f'- [데일리 이슈]({SITE}/daily/): 그 주의 AI 뉴스를 한 장에 정리', f'- [튜토리얼]({SITE}/tutorial/): 단계별 AI 실전 가이드',
       f'- [AI 사전]({SITE}/dict/): AI 용어 {len(TERMS)}개 뜻', f'- [무료 도구]({SITE}/tools/): 설치 없이 쓰는 AI 도구', f'- [복붙 프롬프트 모음]({SITE}/prompts/): 튜토리얼 프롬프트를 주제별로', f'- [AI 서비스 비교]({SITE}/vs/): 챗GPT·클로드·제미나이·그록 요금과 무료 범위', f'- [소개]({SITE}/about/): 편집 원칙과 출처 규칙', f'- [RSS]({SITE}/feed.xml)', '',
       f'- [AI 길잡이]({SITE}/guide/): 회의록·PDF·메일·엑셀 등 일 단위 AI 활용법', '',
       '## AI 길잡이'] + [f"- [{g['h1']}]({SITE}/guide/{g['id']}/): {g['deck']}" for g in GUIDES] + ['',
       '## 최신 기사'] + [f"- [{a['title']}]({SITE}/news/{a['id']}/): {a['hook']}" for a in sorted(A, key=_pub, reverse=True)[:30]] + ['', '## 튜토리얼'] + \
      [f"- [{t['title']}]({SITE}/tutorial/{t['id'][2:]}/): {t['deck']}" for t in T] + ['', '## 무료 도구'] + [f"- [{t['title']}]({SITE}{t['href']}): {t['desc']}" for t in TOOLS] + \
      ['', '## AI 사전 (일부)'] + [f"- [{t['t']}]({SITE}/dict/{t['s']}/): {t['d']}" for t in sorted(TERMS, key=lambda t: -len(t['arts']))[:40]]
open(OUT + 'llms.txt', 'w').write('\n'.join(_ll) + '\n')
def rfc822(date, time):
    dt = datetime.datetime.strptime(f'{date} {time}', '%Y-%m-%d %H:%M')
    return dt.strftime('%a, %d %b %Y %H:%M:00 +0900')
feed = ([(a['date'], a.get('time') or '09:00', a['title'], f"/news/{a['id']}/", a['cat'], a['hook']) for a in A]
        + [(t['date'], '09:00', t['title'], f"/tutorial/{t['id'][2:]}/", '튜토리얼', t['deck']) for t in T]
        + [(c['date'], '09:00', c['title'], f"/column/{c['id'][2:]}/", '칼럼', c['deck']) for c in C]
        + [(d['date'], '07:00', f"{int(d['date'][5:7])}월 {int(d['date'][8:])}일 AI 데일리 뉴스 — {d['title']}", f"/daily/{d['date']}/", '데일리 이슈', d.get('summary') or ' / '.join(d['three'])) for d in DY])
items = []
for dt, tm, ti, u, cat, ds in sorted(feed, key=lambda x: x[0] + x[1], reverse=True)[:60]:
    u = SITE + u
    items.append(f"<item><title>{esc(ti)}</title><link>{u}</link><guid>{u}</guid><pubDate>{rfc822(dt, tm)}</pubDate><category>{esc(cat)}</category><description>{esc(ds)}</description></item>")
rss = (f'<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>SHIFT AI 매거진</title><link>{SITE}/</link>'
       f'<description>{esc(TAG)}</description><language>ko</language>' + ''.join(items) + '</channel></rss>\n')
open(OUT + 'feed.xml', 'w').write(rss)
json.dump(PAGES + ['/404-tmp/'], open(SRC + 'build/pages.json', 'w'))
print('pages', len(PAGES), 'version', VER)
