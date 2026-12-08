"""주간 메일 내용 만들기(보내지 않음). send.py 가 이걸 불러 보내고, 손으로 모양만 볼 때도 이걸 씁니다.

메일 짜임(2026-12-08 사용자 결정 '주 1회로 강화'):
  ① 이번 주 꼭 볼 AI 뉴스 hot(기본 4)개  ② SHIFT AI 무료 도구 tools(기본 2)개  ③ 따라 해 볼 튜토리얼 tuts(기본 2)개  ④ 한 줄로 보는 다른 소식 rest(기본 5)개
  - 제목: '[SHIFT AI] <가장 큰 소식 제목> 외 N건', 받은편지함 미리보기: 다음 소식 · 이번 주 도구 · 튜토리얼
  - 도구·튜토리얼은 그 주(지난주 월~일)에 새로 올라온 것을 먼저 싣고, 모자라면 그 전 것을 주마다 돌아가며 채웁니다(매주 같은 것이 반복되지 않게).
  - 판정 문구는 싣지 않습니다(12/8 전면 삭제). 사이트에 실제로 있는 기사·도구·튜토리얼만 싣습니다.

손으로(아무것도 안 보냄, 먼저 python3 _src/assemble.py):
  python3 _src/newsletter/mail.py --preview out.html [--date 2026-12-14]   # --date 는 보낼 날(월요일)
"""
import argparse, datetime, html, json, os, re

SRC = os.path.dirname(os.path.dirname(os.path.abspath(__file__))) + '/'
OUT = os.path.dirname(SRC.rstrip('/')) + '/'
SITE = 'https://shiftaimagazine.com'
KST = datetime.timezone(datetime.timedelta(hours=9))
CFG = json.load(open(SRC + 'newsletter/config.json'))
esc = lambda s: html.escape(str(s or ''), quote=True)
md = lambda d: f'{d.month}월 {d.day}일'
F = "font-family:-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR',sans-serif"
RED = '#A23B2C'
KA = 'word-break:keep-all;overflow-wrap:break-word;text-wrap:pretty;'  # 한글을 단어 중간에서 끊지 않음(12/8 사용자)
ASSET = (os.environ.get('NL_ASSET_BASE') or SITE + '/').rstrip('/') + '/'  # 시험 발송 때 아직 안 올린 그림(머리 그림·로고)을 가지에서 읽게 함


def week_label(mon):
    sun = mon + datetime.timedelta(days=6)
    return f'{md(mon)}~{sun.day}일' if mon.month == sun.month else f'{md(mon)}~{md(sun)}'


def load():
    D = json.load(open(SRC + 'build/data.json'))
    return D['ARTICLES'], D['DAILY'], D['TUTORIALS'], D.get('TOOLS') or []


def first_sentence(s, limit=110):
    s = ' '.join(str(s or '').split())
    for end in ('다. ', '요. '):
        i = s.find(end)
        if 0 < i < limit: return s[:i + 2]
    return s if len(s) <= limit else s[:limit].rsplit(' ', 1)[0] + '…'


def fill(new, old, n, send):
    """그 주 새것 먼저, 모자라면 그 전 것을 보낼 날(주) 번호로 돌려 가며 채운다."""
    out = new[:n]
    if len(out) < n and old:
        k = send.toordinal() // 7
        start = (k * n) % len(old)
        for i in range(len(old)):
            if len(out) >= n: break
            x = old[(start + i) % len(old)]
            if x not in out: out.append(x)
    return out


def pick(send, A, DY, T, TL, ok=lambda path: True):
    """보낼 날(월요일) → dict(mon, week, hot, rest, tools, tools_new, tuts, tuts_new, note, subject)"""
    mon = send - datetime.timedelta(days=7); end = send - datetime.timedelta(days=1)
    inweek = lambda d: mon.isoformat() <= (d or '') <= end.isoformat()
    before = lambda d: (d or '') <= end.isoformat()
    week = sorted((a for a in A if inweek(a['date'])), key=lambda a: a['date'] + (a.get('time') or ''), reverse=True)
    byid = {a['id']: a for a in week}
    leads = {d.get('lead') for d in DY if inweek(d['date'])}
    ov_p = SRC + f'newsletter/weekly/{send.isoformat()}.json'
    ov = json.load(open(ov_p)) if os.path.exists(ov_p) else {}
    n_hot = int(CFG.get('hot', 4))
    if ov.get('picks'):
        miss = [i for i in ov['picks'] if i not in byid]
        assert not miss, (ov_p, '그 주 기사가 아닌 id', miss)
        hot = [byid[i] for i in ov['picks'] if ok(f'/news/{i}/')]
    else:
        score = lambda a: (3 if a['id'] in leads else 0) + (1 if a.get('featured') else 0)
        ranked = sorted(week, key=lambda a: (score(a), a['date'] + (a.get('time') or '')), reverse=True)
        hot = [a for a in ranked if ok(f"/news/{a['id']}/")][:n_hot]  # 맨 앞 = 그 주 가장 큰 소식(제목에 씀)
    rest = [a for a in week if a not in hot and ok(f"/news/{a['id']}/")][:int(CFG.get('rest', 5))]
    n_tl, n_tu = int(CFG.get('tools', 2)), int(CFG.get('tuts', 2))
    tl_ok = [t for t in TL if before(t.get('date')) and t.get('href') and ok(t['href'])]
    tl_ok.sort(key=lambda t: t.get('date') or '', reverse=True)
    tl_new = [t for t in tl_ok if inweek(t.get('date'))]
    tools = fill(tl_new, [t for t in tl_ok if t not in tl_new], n_tl, send)
    tu_ok = [t for t in T if before(t.get('date')) and ok(f"/tutorial/{t['id'][2:]}/")]
    tu_ok.sort(key=lambda t: t.get('date') or '', reverse=True)
    tu_new = [t for t in tu_ok if inweek(t.get('date'))]
    tuts = fill(tu_new, [t for t in tu_ok if t not in tu_new][:30], n_tu, send)
    return dict(mon=mon, week=week, hot=hot, rest=rest, tools=tools, tools_new=bool(tl_new) and tools[0] in tl_new,
                tuts=tuts, tuts_new=bool(tu_new) and tuts[0] in tu_new, note=ov.get('note'), subject=ov.get('subject'))


def build_mail(send, A, DY, T, TL, ok=lambda path: True):
    P = pick(send, A, DY, T, TL, ok)
    mon, week, hot, rest, tools, tuts, note = P['mon'], P['week'], P['hot'], P['rest'], P['tools'], P['tuts'], P['note']
    camp = f'weekly-{send.isoformat()}'
    link = lambda path: f'{SITE}{path}?utm_source=newsletter&utm_medium=email&utm_campaign={camp}'
    lab = week_label(mon)
    lead, others = hot[0], hot[1:]
    subject = P['subject'] or (f"[SHIFT AI] {lead['title']} 외 {len(hot) - 1}건" if len(hot) > 1 else f"[SHIFT AI] {lead['title']}")
    pre = ' · '.join([a['title'] for a in hot[1:3]] + ([f"무료 도구: {tools[0]['title']}"] if tools else []) + ([f"따라 하기: {tuts[0]['title']}"] if tuts else []))
    bits = [f'꼭 볼 소식 {len(hot)}개']
    if tools: bits.append(f'무료 도구 {len(tools)}개')
    if tuts: bits.append(f'튜토리얼 {len(tuts)}개')
    intro = f'지난 한 주 AI 기사 {len(week)}개를 회사 발표·논문 같은 원문부터 읽고 썼습니다. 그중 {", ".join(bits)}를 추렸습니다.'
    og = f"og/a-{lead['id']}.jpg"
    lead_img = f'{SITE}/{og}' if os.path.exists(OUT + og) else ''
    img = lead.get('image') or {}

    INK, TXT, SUB, LINE, BG, WARM = '#16171a', '#33353a', '#74767c', '#ececea', '#f2f1ee', '#faf7f3'
    row = lambda inner, pad='0 24px': f'<tr><td style="padding:{pad}">{inner}</td></tr>'

    def btn(u, label, dark=True):  # 12/8 사용자: 알약 버튼 대신 '기사 읽기 →' 글자 링크로 통일
        return f'<a href="{esc(u)}" style="display:inline-block;font-size:15px;font-weight:700;color:{RED};text-decoration:none">{label} →</a>'

    NUM = f"font-size:22px;font-weight:800;line-height:1;color:{RED};font-family:Georgia,'Times New Roman',serif;padding-right:10px;vertical-align:middle"

    def head(no, en, ko, small=''):
        s = f'<div style="margin-top:6px;font-size:14px;line-height:1.6;color:{SUB}">{esc(small)}</div>' if small else ''
        return row(f'''<div style="font-size:12px;font-weight:800;letter-spacing:.14em;color:{RED}">{en}</div>
<div style="margin-top:6px;font-size:22px;font-weight:800;line-height:1.4;color:{INK};letter-spacing:-.01em">{ko}</div>{s}''', '44px 24px 4px')

    def try_box(a):
        tr = a.get('try')
        return (f'<div style="margin-top:14px;padding:14px 16px;background:{WARM};border-left:3px solid {RED};border-radius:0 10px 10px 0;'
                f'font-size:15px;line-height:1.7;color:{TXT}"><b style="color:{RED}">해 볼 것&nbsp;</b>{esc(tr)}</div>') if tr else ''

    def meta(a):
        d = datetime.date.fromisoformat(a['date'])
        return (f'<span style="display:inline-block;font-size:12px;font-weight:700;color:{RED};background:#f8ebe8;border-radius:999px;padding:4px 10px">{esc(a["cat"])}</span>'
                f'<span style="font-size:13px;color:{SUB};padding-left:8px">{md(d)}</span>')

    # 대표 기사: 사진 + 큰 제목
    hero = ''
    if lead_img:
        hero += row(f'<a href="{esc(link("/news/" + lead["id"] + "/"))}"><img src="{lead_img}" width="536" alt="{esc(img.get("alt") or lead["title"])}" style="display:block;border:0;width:100%;max-width:536px;height:auto;border-radius:14px"></a>'
                    + (f'<div style="margin-top:6px;font-size:12px;color:{SUB}">{esc(img.get("credit"))}</div>' if img.get('credit') else ''), '20px 24px 0')
    hero += row(f'''<div style="margin-top:18px"><span style="{NUM}">01</span>{meta(lead)}</div>
<a href="{esc(link("/news/" + lead["id"] + "/"))}" style="display:block;margin-top:12px;font-size:24px;font-weight:800;line-height:1.4;color:{INK};text-decoration:none;letter-spacing:-.01em">{esc(lead['title'])}</a>
<div style="margin-top:12px;font-size:16px;line-height:1.8;color:{TXT}">{esc(lead['hook'])}</div>
{try_box(lead)}
<div style="margin-top:14px">{btn(link("/news/" + lead["id"] + "/"), "기사 읽기")}</div>''')

    def card(a, i):
        u = link(f"/news/{a['id']}/")
        return row(f'''<div style="border-top:1px solid {LINE};padding-top:26px">
<div><span style="{NUM}">{i:02d}</span>{meta(a)}</div>
<a href="{esc(u)}" style="display:block;margin-top:12px;font-size:19px;font-weight:800;line-height:1.45;color:{INK};text-decoration:none">{esc(a['title'])}</a>
<div style="margin-top:8px;font-size:16px;line-height:1.8;color:{TXT}">{esc(a['hook'])}</div>
{try_box(a)}
<a href="{esc(u)}" style="display:inline-block;margin-top:14px;font-size:15px;font-weight:700;color:{RED};text-decoration:none">기사 읽기 →</a>
</div>''', '26px 24px 0')

    def cover(path, u, alt):
        if not os.path.exists(OUT + path): return ''
        return f'<a href="{esc(u)}"><img src="{SITE}/{path}" width="552" alt="{esc(alt)}" style="display:block;border:0;width:100%;max-width:552px;height:auto;border-radius:12px"></a>'

    def tool_card(t):
        u = link(t['href'])
        img_t = cover(f"og/tool-{t['id']}.jpg", u, t['title'])
        where = f"{esc(t['where'])}에서 바로 · " if t.get('where') else ''
        return f'''<tr><td style="padding:0 0 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:{WARM};border:1px solid {LINE};border-radius:14px"><tr>
<td valign="top" style="padding:{'12px 12px 0' if img_t else '0'}">{img_t}</td></tr><tr>
<td valign="top" style="padding:16px 20px 20px">
<div style="font-size:12.5px;font-weight:700;color:{SUB}">{where}무료</div>
<a href="{esc(u)}" style="display:block;margin-top:4px;font-size:17px;font-weight:800;line-height:1.45;color:{INK};text-decoration:none">{esc(t['title'])}</a>
<div style="margin-top:6px;font-size:15px;line-height:1.75;color:{TXT}">{esc(first_sentence(t.get('desc')))}</div>
<a href="{esc(u)}" style="display:inline-block;margin-top:10px;font-size:14.5px;font-weight:700;color:{RED};text-decoration:none">바로 써 보기 →</a>
</td></tr></table></td></tr>'''

    def tut_card(t, i):
        u = link(f"/tutorial/{t['id'][2:]}/")
        img_u = cover(f"og/{t['id']}.jpg", u, t['title'])
        chips = ''.join(f'<span style="display:inline-block;margin:0 6px 6px 0;font-size:12px;font-weight:700;color:{TXT};background:{BG};border-radius:999px;padding:4px 10px">{esc(x)}</span>'
                        for x in [t.get('time') and f"{t['time']}", t.get('level'), t.get('cat')] if isinstance(x, str) and x)
        return row(f'''<div style="{'' if i == 0 else f'border-top:1px solid {LINE};'}padding:{'8px' if i == 0 else '22px'} 0 0">
{f'<div style="margin:6px 0 14px">{img_u}</div>' if img_u else ''}<div>{chips}</div>
<a href="{esc(u)}" style="display:block;margin-top:4px;font-size:18px;font-weight:800;line-height:1.45;color:{INK};text-decoration:none">{esc(t['title'])}</a>
<div style="margin-top:8px;font-size:15.5px;line-height:1.8;color:{TXT}">{esc(first_sentence(t.get('deck'), 140))}</div>
<a href="{esc(u)}" style="display:inline-block;margin-top:12px;font-size:15px;font-weight:700;color:{RED};text-decoration:none">따라 하기 →</a></div>''', '0 24px')

    rest_html = ''.join(f'''<tr><td style="padding:12px 0;border-top:1px solid {LINE}">
<div style="font-size:12px;font-weight:700;color:{SUB}">{esc(a['cat'])}</div>
<a href="{esc(link('/news/' + a['id'] + '/'))}" style="display:block;margin-top:3px;font-size:16px;font-weight:600;line-height:1.55;color:{INK};text-decoration:none">{esc(a['title'])}</a></td></tr>''' for a in rest)

    toc = ''.join(f'<span style="display:inline-block;white-space:nowrap;margin:0 6px 6px 0;padding:6px 12px;background:#ffffff;border:1px solid {LINE};border-radius:999px;font-size:13px;font-weight:700;color:{TXT}">{x}</span>'
                  for x in [f'뉴스 {len(hot)}', tools and f'무료 도구 {len(tools)}', tuts and f'튜토리얼 {len(tuts)}', rest and f'한 줄 소식 {len(rest)}'] if x)
    tl_sub = '이번 주 새로 올라온 도구예요. 설치·가입 없이 브라우저에서 씁니다.' if P['tools_new'] else '설치 없이 브라우저에서 바로 쓰는 SHIFT AI 도구예요.'
    tu_sub = '이번 주 새로 올라온 튜토리얼이에요.' if P['tuts_new'] else '그대로 따라 하면 되는 SHIFT AI 튜토리얼이에요.'
    body = f'''<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>{esc(subject)}</title>{DARK_CSS}</head>
<body style="margin:0;padding:0;background:{BG};{F};color:{INK};-webkit-text-size-adjust:100%;word-break:keep-all">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">{esc(pre)}{'&#847;&zwnj;&nbsp;' * 40}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:{BG}"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:20px;overflow:hidden">
<tr><td style="padding:0;line-height:0;font-size:0"><a href="{esc(link('/news/'))}"><img src="{ASSET}img/newsletter/weekly-hero.gif" width="600" alt="SHIFT AI MAGAZINE WEEKLY · 이번 주 AI, 이것만 보세요" style="display:block;border:0;width:100%;max-width:600px;height:auto;border-radius:20px 20px 0 0;background:#16171a"></a></td></tr>
<tr><td style="padding:26px 24px 0">
<div style="font-size:13px;font-weight:800;letter-spacing:.02em;color:{RED}">주간 메일 · {lab}</div>
<div style="margin-top:8px;font-size:16px;line-height:1.8;color:{TXT}">{esc(intro)}</div>
</td></tr>
{row(f'<div style="padding:16px 18px;background:{WARM};border-radius:12px;font-size:15.5px;line-height:1.75;color:{TXT}"><b style="display:block;margin-bottom:4px;color:{INK}">편집부 한마디</b>{esc(note)}</div>', '20px 24px 0') if note else ''}
{head('01', 'NEWS', '이번 주 꼭 볼 AI 뉴스')}
{hero}
{''.join(card(a, i + 2) for i, a in enumerate(others))}
{head('02', 'FREE TOOLS', 'SHIFT AI 무료 도구', tl_sub) + row(f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0">{"".join(tool_card(t) for t in tools)}</table>', '16px 24px 0') if tools else ''}
{head('03', 'TUTORIAL', '따라 해 볼 튜토리얼', tu_sub) + ''.join(tut_card(t, i) for i, t in enumerate(tuts)) if tuts else ''}
{head('04', 'BRIEFING', '한 줄로 보는 다른 소식') + row(f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:8px">{rest_html}</table>') if rest else ''}
<tr><td style="padding:36px 24px 40px"><div style="border-top:2px solid {INK};padding-top:24px">
<div style="font-size:15px;line-height:1.7;color:{TXT}">이번 주 기사와 도구는 사이트에서 모두 볼 수 있어요.</div>
<div style="margin-top:12px">{btn(link('/news/'), 'AI 뉴스 전체 보기')}<span style="color:{SUB}">&nbsp;&nbsp;·&nbsp;&nbsp;</span>{btn(link('/tools/'), '무료 도구 전체')}</div></div></td></tr>
</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px"><tr><td style="padding:22px 20px 8px;font-size:12.5px;line-height:1.8;color:{SUB};text-align:center">
SHIFT AI는 AI 소식을 회사 발표·논문 같은 원문부터 읽고 씁니다. 기사마다 끝에 원문 링크가 있습니다.<br>
매주 월요일 아침, 구독하신 분께 보냅니다. 광고는 넣지 않습니다. 답장하면 편집부로 갑니다.<br><br>
<a href="{{{{{{RESEND_UNSUBSCRIBE_URL}}}}}}" style="color:{SUB}">구독 해지</a> &nbsp;·&nbsp; <a href="{SITE}/privacy/" style="color:{SUB}">개인정보처리방침</a> &nbsp;·&nbsp; <a href="{SITE}/" style="color:{SUB}">shiftaimagazine.com</a>
</td></tr></table>
</td></tr></table></body></html>'''
    text = '\n'.join([f'주간 메일 · {lab}', '이번 주 AI, 이것만 보세요', '', intro, ''] + ([f'편집부 한마디: {note}', ''] if note else [])
                     + ['① 이번 주 꼭 볼 AI 뉴스', '']
                     + sum(([f"{i + 1:02d} · {a['cat']}", a['title'], a['hook']] + ([f"해 볼 것: {a['try']}"] if a.get('try') else []) + [link(f"/news/{a['id']}/"), ''] for i, a in enumerate(hot)), [])
                     + (['② SHIFT AI 무료 도구'] + sum(([f"- {t['title']}", f"  {first_sentence(t.get('desc'))}", f"  {link(t['href'])}"] for t in tools), []) + [''] if tools else [])
                     + (['③ 따라 해 볼 튜토리얼'] + sum(([f"- {t['title']}", f"  {link('/tutorial/' + t['id'][2:] + '/')}"] for t in tuts), []) + [''] if tuts else [])
                     + (['④ 한 줄로 보는 다른 소식'] + [f"- {a['title']} {link('/news/' + a['id'] + '/')}" for a in rest] + [''] if rest else [])
                     + [f"AI 뉴스 전체 보기: {link('/news/')}", '', '구독 해지: {{{RESEND_UNSUBSCRIBE_URL}}}', f'SHIFT AI · {SITE}/'])
    links = [f"/news/{a['id']}/" for a in hot + rest] + [t['href'] for t in tools] + [f"/tutorial/{t['id'][2:]}/" for t in tuts]
    body = dark_classes(body)
    body = re.sub(r'<(td|div|a)((?:\s+(?!style=)[\w-]+="[^"]*")*)\s+style="', lambda m: f'<{m.group(1)}{m.group(2)} style="{KA}', body)
    return dict(subject=subject, pre=pre, html=body, text=text, week=week, hot=hot, rest=rest, tools=tools, tuts=tuts, links=links)


# 다크모드(12/8 사용자): 보낼 때 받는 사람 화면이 다크모드인지 알 수 없어서, 메일 하나에 두 가지 색을 넣는다.
# prefers-color-scheme 를 읽는 앱(애플 메일·iOS 메일 등)은 아래 색으로 바뀌고, 이걸 안 읽는 지메일·네이버 앱은 스스로 색을 뒤집는다.
# 로고는 어두운 머리 그림(GIF) 안에 넣어서 어느 쪽에서도 보인다. 색 값은 사이트 site.css 다크모드 변수와 같다.
DARK = [  # (인라인 style 안 표시, class 이름, 다크모드 규칙)
    ('background:{BG}', 'nl-bg', 'background:#121315!important'),
    ('background:#ffffff', 'nl-card', 'background:#1b1c1f!important'),
    ('background:{WARM}', 'nl-warm', 'background:#24211f!important'),
    ('background:#f8ebe8', 'nl-chip', 'background:#3a2622!important'),
    ('background:{INK}', 'nl-btn', 'background:#f1f1ee!important;color:#121315!important;border-color:#f1f1ee!important'),
    ('color:{INK}', 'nl-ink', 'color:#f1f1ee!important'),
    ('color:{TXT}', 'nl-txt', 'color:#d8d8d3!important'),
    ('color:{SUB}', 'nl-sub', 'color:#9a9b98!important'),
    ('color:{RED}', 'nl-red', 'color:#E07A68!important'),
    ('{LINE}', 'nl-line', 'border-color:#2c2d30!important'),
]
_V = dict(BG='#f2f1ee', WARM='#faf7f3', INK='#16171a', TXT='#33353a', SUB='#74767c', RED=RED, LINE='#ececea')
DARK = [(k.format(**_V), c, r) for k, c, r in DARK]
DARK_CSS = ('<style>:root{color-scheme:light dark;supported-color-schemes:light dark}@media (prefers-color-scheme:dark){'
            + ''.join(f'.{c}{{{r}}}' for _, c, r in DARK) + '}'
            + ''.join(f'[data-ogsc] .{c}{{{r}}}' for _, c, r in DARK if 'color:' in r and 'background' not in r) + '</style>')


def dark_classes(html_s):
    """인라인 style 에 쓴 밝은 색을 보고 다크모드 class 를 붙인다(btn 은 글자색이 흰색이라 nl-ink 를 안 붙임)."""
    import re as _re
    def add(m):
        tag, attrs, st = m.group(1), m.group(2), m.group(3)
        cls = [c for k, c, _ in DARK if k in st]
        if 'nl-btn' in cls: cls = [c for c in cls if c not in ('nl-ink', 'nl-txt')]
        return f'<{tag}{attrs} class="{" ".join(cls)}" style="{st}"' if cls else m.group(0)
    return _re.sub(r'<(\w+)((?:\s+(?!style=|class=)[\w-]+="[^"]*")*)\s+style="([^"]*)"', add, html_s)


def next_monday(today):
    return today + datetime.timedelta(days=(7 - today.weekday()) % 7)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--preview', required=True); ap.add_argument('--date', help='보낼 날(월요일, YYYY-MM-DD)')
    o = ap.parse_args()
    send = datetime.date.fromisoformat(o.date) if o.date else next_monday(datetime.datetime.now(KST).date())
    A, DY, T, TL = load()
    M = build_mail(send, A, DY, T, TL)
    open(o.preview, 'w').write(M['html']); open(os.path.splitext(o.preview)[0] + '.txt', 'w').write(M['text'])
    print('미리 보기:', o.preview, '| 제목:', M['subject'], '| 미리보기 문구:', M['pre'], '| 기사', len(M['week']), '핫', len(M['hot']),
          '도구', len(M['tools']), '튜토리얼', len(M['tuts']), '한 줄', len(M['rest']))


if __name__ == '__main__':
    main()
