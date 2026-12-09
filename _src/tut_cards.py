# 튜토리얼 단계 그림(img/ph/<id>-s<번호>.webp)을 만들어 D_tutorials.json 의 각 단계 img 에 넣는다 (2026-12-09~).
# 그림 내용은 news/tut_cards/<튜토리얼 id>.json 에 적는다(아래 형식). 이미 img 가 있는 단계는 건드리지 않는다.
# 실행(저장소 루트): python3 -I _src/tut_cards.py t-email-replies [t-다른-id ...]   | 모두: python3 -I _src/tut_cards.py --all
#   --preview: TUT_CARDS_TMP 폴더에 png 만 만들고 img/ph · D_tutorials.json 은 안 건드림(검토용).
#   --keep 을 주면 단계 img 가 이미 이 스크립트가 넣은 것(경로가 -s<번호>.webp)이어도 다시 만든다(기본은 다시 만듦).
# 글꼴: Pretendard(환경변수 PRETENDARD_DIR, 기본 /home/user/play/tools/fonts). 렌더: node playwright(render.js).
# 모든 그림은 '실제 화면이 아니라 SHIFT 가 만든 예시 그림'이라고 머리에 적는다. 새 사실은 넣지 않고 튜토리얼 본문에 있는 내용만 옮긴다.
#
# 스펙 {"ans": "답을 쓴 곳(기본 Claude Opus 5.5)", "app": "채팅창 제목(기본 AI 채팅창)", "cards": {"1": 카드, "3": 카드 ...}}  (단계 번호는 1부터, 없는 번호는 그림 없음)
# 모든 카드: "do" = 그림 맨 위 STEP 옆 한 줄(없으면 종류별 기본), "note" = 그림 아래 빨간 줄 상자 한 줄(선택).
# 카드 종류 t:
#   chat  {"fill": ["값1","값2"...], "user": "직접 쓴 입력(없으면 단계 prompt 의 [ ] 를 fill 로 채움)", "chip": "붙인 파일·캡처 한 줄", "ai": "답(줄바꿈 \n, **굵게**)", "ex": true(단계 example 의 in/out 을 씀)}
#   term  {"title": "터미널", "cmds": ["명령1", ...], "ok": "이렇게 보이면 성공 한 줄"}
#   menu  {"title": "ChatGPT 웹 · 설정", "path": ["프로필 아이콘", "설정"], "rows": [{"label": "...", "state": "on|off|btn|none", "btn": "단추 글자(btn 일 때)", "hint": "..."}]}
#   table {"title": "...", "head": [...], "rows": [[...]]}  (생략하면 단계 table 을 씀)
#   list  {"title": "...", "items": ["...", "..."], "note": "..."}
import json, os, re, subprocess, sys, html, shutil
from PIL import Image

SRC = os.path.dirname(os.path.abspath(__file__)) + '/'
ROOT = os.path.dirname(SRC.rstrip('/')) + '/'
FONTS = os.environ.get('PRETENDARD_DIR', '/home/user/play/tools/fonts')
TMP = os.environ.get('TUT_CARDS_TMP', '/tmp/tut_cards_work')
TUT = SRC + 'news/D_tutorials.json'
SPECS = SRC + 'news/tut_cards/'
ACC = '#E8453C'

W = 600  # CSS 폭. render.js 가 2배로 찍어 1200px 그림이 된다(휴대폰에서도 글자가 읽히게 폭을 좁게).
CSS = """
@font-face{font-family:P;font-weight:600;src:url('file://%(f)s/Pretendard-SemiBold.otf')}
@font-face{font-family:P;font-weight:700;src:url('file://%(f)s/Pretendard-Bold.otf')}
@font-face{font-family:P;font-weight:800;src:url('file://%(f)s/Pretendard-ExtraBold.otf')}
*{box-sizing:border-box;margin:0;padding:0}
body{width:%(w)spx;word-break:keep-all;overflow-wrap:break-word;background:#0f0f0f;font-family:P,'DejaVu Sans',sans-serif;font-weight:600;color:#ece8e1;letter-spacing:-.015em}
.card{padding:22px 20px 18px;background:#161513}
.hd{display:flex;align-items:center;gap:14px;margin-bottom:18px}
.hd .st{flex:none;background:%(acc)s;color:#fff;font-weight:800;font-size:19px;border-radius:10px;padding:7px 12px;letter-spacing:.02em}
.hd .do{font-size:24px;font-weight:800;line-height:1.35;color:#fff}
.win{background:#1f1d1a;border:2px solid #34312c;border-radius:18px;overflow:hidden}
.win .bar{background:#2a2723;padding:11px 16px;display:flex;align-items:center;gap:8px;font-size:17px;color:#b3ada3;font-weight:700}
.win .bar i{width:12px;height:12px;border-radius:50%%;background:#ff5f57;display:inline-block;flex:none}
.win .bar i:nth-child(2){background:#febc2e}.win .bar i:nth-child(3){background:#28c840;margin-right:8px}
.win .in{padding:16px 14px 14px}
.mk{display:inline-block;font-size:16px;font-weight:800;color:#ffb3a8;margin:0 0 6px;letter-spacing:.01em}
.row{display:flex;flex-direction:column;margin-bottom:16px}
.row.u{align-items:flex-end}
.chip{background:#3d2420;color:#ffd9d4;border:2px dashed #7a3a31;border-radius:14px;padding:10px 16px;font-size:19px;font-weight:700;margin-bottom:10px;max-width:500px}
.ub{max-width:500px;background:%(acc)s;color:#fff;border-radius:22px 22px 6px 22px;padding:16px 20px;font-size:%(ufs)spx;line-height:1.5;font-weight:700}
.ub b.f{background:#fff;color:#b8261c;border-radius:6px;padding:0 5px;font-weight:800;box-decoration-break:clone;-webkit-box-decoration-break:clone}
.ub .cut{opacity:.75}
.ab{max-width:530px;background:#2f2c27;border-radius:22px 22px 22px 6px;padding:16px 20px;font-size:%(afs)spx;line-height:1.55}
.ab b{color:#ff9a8c;font-weight:800}
.ab .gap{display:block;height:8px}
.inp{display:flex;align-items:center;gap:10px;background:#141311;border:2px solid #3a3631;border-radius:16px;padding:10px 10px 10px 16px;font-size:18px;color:#7d776d;margin-top:4px}
.inp span{flex:1}
.inp b{flex:none;width:34px;height:34px;border-radius:50%%;background:#ece8e1;color:#161513;display:flex;align-items:center;justify-content:center;font-size:20px}
.foot{font-size:15px;color:#8d877d;margin-top:12px;font-weight:600;line-height:1.45}
.term{background:#0b0b0b}
.term .in{padding:0}
.term .body{padding:18px 16px;font-family:'DejaVu Sans Mono','Liberation Mono',P,monospace;font-size:19px;line-height:1.65;color:#e8e4dc;font-weight:400;word-break:break-all}
.term .body .c{color:#8d877d;font-family:P,sans-serif;font-weight:700;font-size:18px;margin-top:4px}
.term .pr{color:#7ee08a}
.term .ok{margin-top:14px;font-family:P,sans-serif;font-weight:700;font-size:20px;color:#ffcf6b;line-height:1.45}
.path{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:16px}
.path span.s{background:#2f2c27;border:2px solid #45413a;border-radius:12px;padding:9px 14px;font-size:21px;font-weight:700}
.path span.s em{font-style:normal;color:#ffb3a8;font-weight:800;margin-right:6px}
.path span.s:last-child{background:%(acc)s;border-color:%(acc)s;color:#fff}
.path span.s:last-child em{color:#fff}
.path span.a{font-size:22px;color:#8d877d}
.panel{background:#262420;border:2px solid #3a3631;border-radius:16px;padding:4px 18px}
.panel .r{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:14px 0;border-bottom:2px solid #3a3631;font-size:21px}
.panel .r.hl{outline:3px solid %(acc)s;outline-offset:4px;border-radius:8px}
.panel .r:last-child{border-bottom:0}
.panel .r small{display:block;font-size:17px;color:#a39d93;margin-top:4px;font-weight:600}
.sw{flex:none;width:64px;height:36px;border-radius:18px;background:#4a4640;position:relative}
.sw:after{content:'';position:absolute;top:4px;left:4px;width:28px;height:28px;border-radius:50%%;background:#fff}
.sw.on{background:#2fa84f}.sw.on:after{left:32px}
.btn{flex:none;background:#ece8e1;color:#161513;border-radius:10px;padding:7px 14px;font-size:18px;font-weight:800}
.note{font-size:19px;color:#e0dad0;margin-top:14px;line-height:1.5;background:#2a1f1c;border-left:5px solid %(acc)s;border-radius:8px;padding:10px 14px}
.note b{color:#ff9a8c}
table{width:100%%;border-collapse:collapse;font-size:18px;background:#201e1b}
th{background:%(acc)s;color:#fff;text-align:left;padding:10px 10px;font-weight:800}
td{padding:10px 10px;border-top:2px solid #34312c;line-height:1.42;vertical-align:top}
td b{color:#ff9a8c}
.list .li{display:flex;gap:14px;padding:13px 0;border-bottom:2px solid #34312c;font-size:21px;line-height:1.48}
.list .li:last-child{border-bottom:0}
.list .li b{color:#ff9a8c}
.list .n{flex:none;width:34px;height:34px;border-radius:50%%;background:%(acc)s;color:#fff;font-weight:800;display:flex;align-items:center;justify-content:center;font-size:19px;margin-top:1px}
"""


def esc(s):
    return html.escape(s, quote=False)


def rich(s):
    """줄바꿈 · **굵게** 만 받는다."""
    out = []
    for ln in s.split('\n'):
        t = esc(ln)
        t = re.sub(r'\*\*(.+?)\*\*', r'<b>\1</b>', t)
        out.append(t if t.strip() else '<span class="gap"></span>')
    return '<br>'.join(out).replace('<br><span class="gap"></span><br>', '<span class="gap"></span>')


def fill_prompt(prompt, fill):
    """[ ] 자리를 fill 값으로 채우고(흰 형광), 긴 프롬프트는 채운 자리가 든 덩어리만 남기고 … 로 줄인다."""
    it = iter(fill or [])
    left = []

    def rep(m):
        try:
            return '\x01' + next(it) + '\x02'
        except StopIteration:
            left.append(m.group(0))
            return m.group(0)
    out = re.sub(r'\[[^\[\]]*\]', rep, prompt)
    rest = list(it)
    if left or rest:
        raise SystemExit(f'fill 개수가 안 맞음: 남은 자리 {left} / 남은 값 {rest} / 프롬프트 {prompt[:40]}')
    plain = re.sub('[\x01\x02]', '', out)
    if len(plain) > 150:
        # 문장(. ? !) 과 '1) 2)' 앞에서 나눈다. 첫 덩어리 + 채운 자리가 든 덩어리만 남긴다.
        # 채운 값 안의 빈칸은 \x04 로 잠깐 바꿔 그 안에서는 나누지 않는다.
        out = re.sub('\x01[^\x02]*\x02', lambda m: m.group(0).replace(' ', '\x04'), out)
        parts = [p.replace('\x04', ' ') for p in re.split(r'(?<=[.?!다요])\s+|\s+(?=\d\)\s)', out) if p.strip()]
        keep = []
        for i, p in enumerate(parts):
            if i == 0 or '\x01' in p:
                keep.append(i)
        segs, prev = [], -1
        for i in keep:
            if i != prev + 1 and segs:
                segs.append('\x03')
            segs.append(parts[i])
            prev = i
        if prev != len(parts) - 1:
            segs.append('\x03')
        out = ' '.join(segs)
    t = esc(out)
    t = t.replace('\x01', '<b class="f">').replace('\x02', '</b>').replace('\x03', '<span class="cut">…</span>')
    return t.replace('\n', '<br>')


def head(n, do):
    return f'<div class="hd"><span class="st">STEP {n}</span><span class="do">{esc(do)}</span></div>'


def window(title, inner, cls=''):
    return (f'<div class="win {cls}"><div class="bar"><i></i><i></i><i></i>{esc(title)}</div>'
            f'<div class="in">{inner}</div></div>')


def wrap(css_args, top, inner, foot):
    css = CSS % dict(f=FONTS, acc=ACC, w=W, **css_args)
    return (f'<!doctype html><meta charset="utf-8"><style>{css}</style><body><div class="card">'
            f'{top}{inner}<div class="foot">{esc(foot)}</div></div></body>')


def note_html(card):
    return f'<div class="note">{rich(card["note"])}</div>' if card.get('note') else ''


def build(tid, n, step, card, ans, app):
    t = card['t']
    ufs, afs = 21, 20
    if t == 'chat':
        if card.get('ex') and step.get('example'):
            ex = step['example']
            card = dict(card)
            card.setdefault('chip', ex['in'])
            card.setdefault('ai', ex['out'])
        if card.get('user'):
            u = esc(card['user']).replace('\n', '<br>')
            u = re.sub(r'\*\*(.+?)\*\*', r'<b class="f">\1</b>', u)
        else:
            u = fill_prompt(step['prompt'], card.get('fill'))
        plain = re.sub(r'<[^>]+>', '', u)
        if len(plain) > 200: ufs = 19
        a = card['ai']
        if len(a) > 300: afs = 19
        if len(a) > 420: afs = 18
        has_fill = '<b class="f">' in u
        inner = ''
        if card.get('chip'):
            inner += f'<div class="row u"><div class="chip">📎 {esc(card["chip"])}</div></div>'
        mk1 = '① 이렇게 보내요 · 흰 칸만 내 내용으로' if has_fill else '① 이렇게 보내요'
        inner += f'<div class="row u"><span class="mk">{mk1}</span><div class="ub">{u}</div></div>'
        inner += f'<div class="row"><span class="mk">② 이런 답이 와요 (예시)</span><div class="ab">{rich(a)}</div></div>'
        inner += '<div class="inp"><span>메시지 입력…</span><b>↑</b></div>'
        do = card.get('do') or ('흰 칸만 바꿔서 보내면 끝' if has_fill else '이 말을 그대로 보내면 끝')
        foot = card.get('foot') or f'SHIFT가 만든 예시 그림 · 실제 앱 화면과 모양은 달라요 · 답은 {ans}가 쓴 예시를 줄인 것'
        return wrap(dict(ufs=ufs, afs=afs), head(n, do), window(card.get('app') or app, inner) + note_html(card), foot), 'chat'
    if t == 'term':
        lines = ''.join(f'<div class="c">{esc(c[1:].strip())}</div>' if c.startswith('#') else f'<div><span class="pr">$ </span>{esc(c)}</div>' for c in card['cmds'])
        ok = f'<div class="ok">✓ {esc(card["ok"])}</div>' if card.get('ok') else ''
        inner = window(card.get('title', '터미널'), f'<div class="body">{lines}{ok}</div>', 'term')
        do = card.get('do') or '복사해서 붙여 넣고 Enter'
        foot = card.get('foot') or 'SHIFT가 만든 예시 그림 · 실제 화면과 모양·글자 색은 달라요'
        return wrap(dict(ufs=ufs, afs=afs), head(n, do), inner + note_html(card), foot), 'term'
    if t == 'menu':
        path = ' <span class="a">›</span> '.join(f'<span class="s"><em>{i}</em>{esc(p)}</span>' for i, p in enumerate(card['path'], 1))
        rows = ''
        for r in card.get('rows', []):
            st = r.get('state')
            sw = {'on': '<div class="sw on"></div>', 'off': '<div class="sw"></div>'}.get(st, '')
            if st == 'btn':
                sw = f'<div class="btn">{esc(r.get("btn", "누르기"))}</div>'
            hint = f'<small>{esc(r["hint"])}</small>' if r.get('hint') else ''
            hl = ' hl' if r.get('hl', True) and st in ('on', 'off', 'btn') else ''
            rows += f'<div class="r{hl}"><div>{esc(r["label"])}{hint}</div>{sw}</div>'
        panel = f'<div class="panel">{rows}</div>' if rows else ''
        inner = window(card.get('title', '설정 화면'), f'<div class="path">{path}</div>{panel}')
        do = card.get('do') or '번호 순서대로 눌러 찾아가요'
        foot = card.get('foot') or 'SHIFT가 만든 예시 그림 · 앱 버전에 따라 메뉴 이름과 위치가 다를 수 있어요'
        return wrap(dict(ufs=ufs, afs=afs), head(n, do), inner + note_html(card), foot), 'menu'
    if t == 'table':
        tb = card if card.get('head') else dict(card, **step['table'])
        hd = ''.join(f'<th>{esc(h)}</th>' for h in tb['head'])
        body = ''.join('<tr>' + ''.join(f'<td>{rich(c)}</td>' for c in r) + '</tr>' for r in tb['rows'])
        inner = window(card.get('title', '한눈에 보기'), f'<table><tr>{hd}</tr>{body}</table>')
        inner = inner.replace('<div class="in">', '<div class="in" style="padding:0">')
        do = card.get('do') or '한눈에 보고 고르기'
        foot = card.get('foot') or 'SHIFT가 만든 정리 그림'
        return wrap(dict(ufs=ufs, afs=afs), head(n, do), inner + note_html(card), foot), 'table'
    if t == 'list':
        items = ''.join(f'<div class="li"><div class="n">{i}</div><div>{rich(x)}</div></div>' for i, x in enumerate(card['items'], 1))
        inner = window(card.get('title', '할 일'), f'<div class="list">{items}</div>')
        do = card.get('do') or '이 순서대로 하면 돼요'
        foot = card.get('foot') or 'SHIFT가 만든 정리 그림'
        return wrap(dict(ufs=ufs, afs=afs), head(n, do), inner + note_html(card), foot), 'list'
    raise SystemExit('모르는 카드 종류: ' + t)


ALT = {
    'chat': '{h}: 입력한 말과 AI 답 예시 화면',
    'term': '{h}: 입력할 명령 예시 화면',
    'menu': '{h}: 메뉴 위치 예시 화면',
    'table': '{h}: 한눈에 비교 그림',
    'list': '{h}: 해야 할 일 정리 그림',
}
CAP = {
    'chat': '보내는 말과 받는 답 예시 · SHIFT가 만든 그림(실제 앱 화면과 모양은 다릅니다)',
    'term': '입력할 명령 예시 · SHIFT가 만든 그림(실제 화면과 모양은 다릅니다)',
    'menu': '눌러 갈 메뉴 순서 예시 · SHIFT가 만든 그림(앱 버전에 따라 이름과 위치가 다를 수 있습니다)',
    'table': 'SHIFT가 만든 정리 그림',
    'list': 'SHIFT가 만든 정리 그림',
}


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    if '--all' in sys.argv:
        args = sorted(f[:-5] for f in os.listdir(SPECS) if f.endswith('.json'))
    if not args:
        raise SystemExit(__doc__)
    data = json.load(open(TUT, encoding='utf8'))
    by = {t['id']: t for t in data['tutorials']}
    shutil.rmtree(TMP, ignore_errors=True)
    os.makedirs(TMP)
    jobs = []
    for tid in args:
        spec = json.load(open(SPECS + tid + '.json', encoding='utf8'))
        t = by[tid]
        for k, card in spec['cards'].items():
            n = int(k)
            step = t['items'][n - 1]
            if step.get('img') and '-s%d.webp' % n not in step['img']['src']:
                print('건너뜀(이미 그림 있음):', tid, n)
                continue
            h, kind = build(tid, n, step, card, spec.get('ans', 'Claude Opus 5.5'), spec.get('app', 'AI 채팅창'))
            name = f'{tid}-s{n}'
            open(f'{TMP}/{name}.html', 'w', encoding='utf8').write(h)
            jobs.append((tid, n, name, kind, card))
    subprocess.run(['node', SRC + 'tut_cards/render.js', TMP], check=True)
    if '--preview' in sys.argv:  # 미리 보기: TMP 에 png 만 남기고 그림 · D_tutorials.json 은 건드리지 않음(여럿이 함께 돌려도 안전)
        print('미리 보기만 만듦:', TMP, len(jobs), '장')
        return
    for tid, n, name, kind, card in jobs:
        im = Image.open(f'{TMP}/{name}.png').convert('RGB')
        out = f'img/ph/{name}.webp'
        im.save(ROOT + out, 'WEBP', quality=70, method=6)
        step = by[tid]['items'][n - 1]
        step['img'] = {'src': out, 'alt': card.get('alt') or ALT[kind].format(h=step['h']), 'cap': card.get('cap') or CAP[kind]}
        print(out, im.size, os.path.getsize(ROOT + out) // 1024, 'KB')
    with open(TUT, 'w', encoding='utf8') as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    print('ok', len(jobs), '장')


if __name__ == '__main__':
    main()
