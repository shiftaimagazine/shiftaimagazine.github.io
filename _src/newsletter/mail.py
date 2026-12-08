"""주간 메일 내용 만들기(보내지 않음). send.py 가 이걸 불러 보내고, 손으로 모양만 볼 때도 이걸 씁니다.

메일 짜임(2026-12-08 사용자 결정 '주 1회로 강화'):
  ① 이번 주 꼭 볼 AI 뉴스 hot(기본 4)개  ② SHIFT AI 무료 도구 tools(기본 2)개  ③ 따라 해 볼 튜토리얼 tuts(기본 2)개  ④ 한 줄로 보는 다른 소식 rest(기본 5)개
  - 제목: '[SHIFT AI] <가장 큰 소식 제목> 외 N건', 받은편지함 미리보기: 다음 소식 · 이번 주 도구 · 튜토리얼
  - 도구·튜토리얼은 그 주(지난주 월~일)에 새로 올라온 것을 먼저 싣고, 모자라면 그 전 것을 주마다 돌아가며 채웁니다(매주 같은 것이 반복되지 않게).
  - 판정 문구는 싣지 않습니다(12/8 전면 삭제). 사이트에 실제로 있는 기사·도구·튜토리얼만 싣습니다.

손으로(아무것도 안 보냄, 먼저 python3 _src/assemble.py):
  python3 _src/newsletter/mail.py --preview out.html [--date 2026-12-14]   # --date 는 보낼 날(월요일)
"""
import argparse, datetime, html, json, os

SRC = os.path.dirname(os.path.dirname(os.path.abspath(__file__))) + '/'
OUT = os.path.dirname(SRC.rstrip('/')) + '/'
SITE = 'https://shiftaimagazine.com'
KST = datetime.timezone(datetime.timedelta(hours=9))
CFG = json.load(open(SRC + 'newsletter/config.json'))
esc = lambda s: html.escape(str(s or ''), quote=True)
md = lambda d: f'{d.month}월 {d.day}일'
F = "font-family:-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR',sans-serif"
RED = '#A23B2C'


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
    lead = hot[0]
    subject = P['subject'] or (f"[SHIFT AI] {lead['title']} 외 {len(hot) - 1}건" if len(hot) > 1 else f"[SHIFT AI] {lead['title']}")
    pre = ' · '.join([a['title'] for a in hot[1:3]] + ([f"무료 도구: {tools[0]['title']}"] if tools else []) + ([f"따라 하기: {tuts[0]['title']}"] if tuts else []))
    bits = [f'꼭 볼 소식 {len(hot)}개']
    if tools: bits.append(f'무료 도구 {len(tools)}개')
    if tuts: bits.append(f'따라 해 볼 튜토리얼 {len(tuts)}개')
    intro = f'{lab} 한 주 동안 AI 기사 {len(week)}개를 회사 발표·논문 같은 원문부터 읽고 썼습니다. 이번 주는 {", ".join(bits)}를 골랐습니다.'
    og = f"og/a-{lead['id']}.jpg"
    lead_img = f'{SITE}/{og}' if os.path.exists(OUT + og) else ''

    def card(a, i):
        u = link(f"/news/{a['id']}/"); d = datetime.date.fromisoformat(a['date'])
        tr = a.get('try')
        return f'''<tr><td style="padding:20px 28px 0">
<div style="font-size:12.5px;font-weight:700;color:{RED}">{i:02d} · {esc(a['cat'])} <span style="font-weight:500;color:#8a8b90">· {md(d)}</span></div>
<a href="{esc(u)}" style="display:block;margin-top:6px;font-size:17px;font-weight:700;line-height:1.45;color:#111214;text-decoration:none">{esc(a['title'])}</a>
<div style="margin-top:6px;font-size:14.5px;line-height:1.75;color:#3f4046">{esc(a['hook'])}</div>
{f'<div style="margin-top:8px;font-size:13.5px;line-height:1.65;color:#2b2c2f;background:#f6f6f4;border-radius:8px;padding:8px 12px"><b style="color:{RED}">해 볼 것</b> {esc(tr)}</div>' if tr else ''}
<a href="{esc(u)}" style="display:inline-block;margin-top:8px;font-size:14px;font-weight:700;color:#111214">기사 읽기 →</a>
</td></tr>'''

    def tool_card(t):
        u = link(t['href'])
        where = f" · {esc(t['where'])}에서 바로" if t.get('where') else ''
        return f'''<tr><td style="padding:14px 28px 0">
<div style="border:1px solid #e6e6e8;border-radius:10px;padding:14px 16px">
<div style="font-size:12px;font-weight:700;color:#8a8b90">무료{where}</div>
<a href="{esc(u)}" style="display:block;margin-top:4px;font-size:16px;font-weight:700;line-height:1.45;color:#111214;text-decoration:none">{esc(t['title'])}</a>
<div style="margin-top:4px;font-size:14px;line-height:1.7;color:#3f4046">{esc(first_sentence(t.get('desc')))}</div>
<a href="{esc(u)}" style="display:inline-block;margin-top:6px;font-size:14px;font-weight:700;color:{RED}">바로 써 보기 →</a>
</div></td></tr>'''

    def tut_card(t):
        u = link(f"/tutorial/{t['id'][2:]}/")
        meta = ' · '.join(x for x in [t.get('cat'), t.get('time'), t.get('level')] if isinstance(x, str) and x)
        return f'''<tr><td style="padding:14px 28px 0">
{f'<div style="font-size:12px;font-weight:700;color:#8a8b90">{esc(meta)}</div>' if meta else ''}
<a href="{esc(u)}" style="display:block;margin-top:4px;font-size:16px;font-weight:700;line-height:1.45;color:#111214;text-decoration:none">{esc(t['title'])}</a>
<div style="margin-top:4px;font-size:14px;line-height:1.7;color:#3f4046">{esc(first_sentence(t.get('deck'), 140))}</div>
<a href="{esc(u)}" style="display:inline-block;margin-top:6px;font-size:14px;font-weight:700;color:#111214">따라 하기 →</a>
</td></tr>'''

    def sec(t, s=''):
        small = f' <span style="font-weight:500;color:#8a8b90">· {s}</span>' if s else ''
        return f'<tr><td style="padding:30px 28px 0"><div style="font-size:13px;font-weight:800;color:#111214;border-top:2px solid #111214;padding-top:10px">{t}{small}</div></td></tr>'
    rest_html = ''.join(f'<li style="margin:0 0 6px"><a href="{esc(link("/news/" + a["id"] + "/"))}" style="color:#2b2c2f;text-decoration:none">{esc(a["title"])}</a></li>' for a in rest)
    img = lead.get('image') or {}
    tl_sub = '이번 주 새로 올라온 것' if P['tools_new'] else '설치 없이 브라우저에서 바로'
    tu_sub = '이번 주 새로 올라온 것' if P['tuts_new'] else '10분 안팎으로 따라 하기'
    body = f'''<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>{esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#f4f4f5;{F};color:#111214">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">{esc(pre)}{'&#847;&zwnj;&nbsp;' * 40}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5"><tr><td align="center" style="padding:24px 10px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden">
<tr><td style="padding:24px 28px 0"><a href="{esc(link('/'))}"><img src="{SITE}/img/brand/logo-wide-mail.png" width="140" height="45" alt="SHIFT AI" style="display:block;border:0;width:140px;height:auto"></a></td></tr>
<tr><td style="padding:18px 28px 0;font-size:13px;font-weight:700;color:#6f7076">주간 메일 · {lab}</td></tr>
<tr><td style="padding:6px 28px 0;font-size:24px;font-weight:800;line-height:1.35;color:#111214">이번 주 AI, 이것만 보세요</td></tr>
<tr><td style="padding:10px 28px 0;font-size:15px;line-height:1.75;color:#3f4046">{esc(intro)}</td></tr>
{f'<tr><td style="padding:14px 28px 0"><div style="background:#f6f6f4;border-radius:10px;padding:14px 18px;font-size:14.5px;line-height:1.7;color:#2b2c2f"><b style="display:block;margin-bottom:4px;color:#111214">편집부 한마디</b>{esc(note)}</div></td></tr>' if note else ''}
{sec('① 이번 주 꼭 볼 AI 뉴스')}
{f'<tr><td style="padding:16px 28px 0"><a href="{esc(link("/news/" + lead["id"] + "/"))}"><img src="{lead_img}" width="544" alt="{esc(img.get("alt"))}" style="display:block;border:0;width:100%;max-width:544px;height:auto;border-radius:8px"></a>' + (f'<div style="margin-top:4px;font-size:11.5px;color:#8a8b90">{esc(img.get("credit"))}</div>' if img.get('credit') else '') + '</td></tr>' if lead_img else ''}
{''.join(card(a, i + 1) for i, a in enumerate(hot))}
{sec('② SHIFT AI 무료 도구', tl_sub) + ''.join(tool_card(t) for t in tools) if tools else ''}
{sec('③ 따라 해 볼 튜토리얼', tu_sub) + ''.join(tut_card(t) for t in tuts) if tuts else ''}
{sec('④ 한 줄로 보는 다른 소식') + f'<tr><td style="padding:12px 28px 0"><ul style="margin:0;padding-left:18px;font-size:14.5px;line-height:1.6">{rest_html}</ul></td></tr>' if rest else ''}
<tr><td style="padding:26px 28px 26px"><a href="{esc(link('/news/'))}" style="display:inline-block;background:#111214;color:#ffffff;text-decoration:none;font-size:14.5px;font-weight:700;padding:12px 20px;border-radius:8px">AI 뉴스 전체 보기</a>
<a href="{esc(link('/tools/'))}" style="display:inline-block;margin-left:6px;color:#111214;text-decoration:none;font-size:14.5px;font-weight:700;padding:12px 14px;border:1px solid #d8d8dc;border-radius:8px">무료 도구 전체</a></td></tr>
</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px"><tr><td style="padding:16px 18px 8px;font-size:12px;line-height:1.7;color:#8a8b90;text-align:center">
SHIFT AI는 AI 소식을 회사 발표·논문 같은 원문부터 읽고 씁니다. 기사마다 끝에 원문 링크가 있습니다.<br>
이 메일은 SHIFT AI 주간 메일을 구독하신 분께 매주 월요일 아침 보냅니다. 광고는 넣지 않습니다. 답장하면 편집부로 갑니다.<br>
<a href="{{{{{{RESEND_UNSUBSCRIBE_URL}}}}}}" style="color:#6f7076">구독 해지</a> · <a href="{SITE}/privacy/" style="color:#8a8b90">개인정보처리방침</a> · <a href="{SITE}/" style="color:#8a8b90">shiftaimagazine.com</a>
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
    return dict(subject=subject, pre=pre, html=body, text=text, week=week, hot=hot, rest=rest, tools=tools, tuts=tuts, links=links)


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
