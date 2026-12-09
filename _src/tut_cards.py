# 튜토리얼 단계 그림(img/ph/<id>-s<번호>.webp)을 만들어 D_tutorials.json 의 각 단계 img 에 넣는다 (2026-12-09~).
# 그림 내용은 news/tut_cards/<튜토리얼 id>.json 에 적는다(아래 형식). 이미 img 가 있는 단계는 건드리지 않는다.
# 실행(저장소 루트): python3 -I _src/tut_cards.py t-email-replies [t-다른-id ...]   | 모두: python3 -I _src/tut_cards.py --all
#   --keep 을 주면 단계 img 가 이미 이 스크립트가 넣은 것(경로가 -s<번호>.webp)이어도 다시 만든다(기본은 다시 만듦).
# 글꼴: Pretendard(환경변수 PRETENDARD_DIR, 기본 /home/user/play/tools/fonts). 렌더: node playwright(render.js).
# 모든 그림은 '실제 화면이 아니라 SHIFT 가 만든 예시 그림'이라고 머리에 적는다. 새 사실은 넣지 않고 튜토리얼 본문에 있는 내용만 옮긴다.
#
# 스펙 {"ans": "답을 쓴 곳(예: Claude Sonnet 5.5)", "cards": {"1": 카드, "3": 카드 ...}}  (단계 번호는 1부터, 없는 번호는 그림 없음)
# 카드 종류 t:
#   chat  {"fill": ["값1","값2"...], "user": "직접 쓴 입력(없으면 단계 prompt 의 [ ] 를 fill 로 채움)", "chip": "붙인 파일·캡처 한 줄", "ai": "답(줄바꿈 \n, **굵게**)", "ex": true(단계 example 의 in/out 을 씀)}
#   term  {"title": "터미널", "cmds": ["명령1", ...], "ok": "이렇게 보이면 성공 한 줄"}
#   menu  {"title": "ChatGPT 웹 · 설정", "path": ["프로필 아이콘", "설정"], "rows": [{"label": "...", "state": "on|off|none", "hint": "..."}], "note": "..."}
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

CSS = """
@font-face{font-family:P;font-weight:600;src:url('file://%(f)s/Pretendard-SemiBold.otf')}
@font-face{font-family:P;font-weight:700;src:url('file://%(f)s/Pretendard-Bold.otf')}
@font-face{font-family:P;font-weight:800;src:url('file://%(f)s/Pretendard-ExtraBold.otf')}
*{box-sizing:border-box;margin:0;padding:0}
body{width:1200px;word-break:keep-all;overflow-wrap:break-word;background:#0f0f0f;font-family:P,'DejaVu Sans',sans-serif;font-weight:600;color:#ece8e1}
.card{padding:34px 40px 30px;background:#161513}
.lab{font-size:23px;font-weight:700;color:#9b958b;margin-bottom:22px;letter-spacing:-.01em}
.row{display:flex;margin-bottom:22px}
.row.u{justify-content:flex-end}
.chip{background:#5b231e;color:#ffd9d4;border-radius:22px;padding:14px 24px;font-size:26px;font-weight:700}
.ub{max-width:1010px;background:%(acc)s;color:#fff;border-radius:30px;padding:24px 30px;font-size:%(ufs)spx;line-height:1.55;font-weight:700;letter-spacing:-.015em}
.ub b.f{background:rgba(255,255,255,.26);border-radius:8px;padding:0 6px;font-weight:800;box-decoration-break:clone;-webkit-box-decoration-break:clone}
.ab{max-width:1080px;background:#2a2723;border-radius:30px;padding:26px 32px;font-size:%(afs)spx;line-height:1.6;letter-spacing:-.015em}
.ab b{color:#ff9a8c;font-weight:800}
.ab .gap{display:block;height:10px}
.foot{font-size:21px;color:#8d877d;margin-top:14px;font-weight:600}
.term{background:#0b0b0b;border:2px solid #2d2b28;border-radius:20px;overflow:hidden}
.term .bar{background:#23211e;padding:14px 22px;display:flex;align-items:center;gap:10px;font-size:21px;color:#a29c92;font-weight:700}
.term .bar i{width:15px;height:15px;border-radius:50%%;background:#ff5f57;display:inline-block}
.term .bar i:nth-child(2){background:#febc2e}.term .bar i:nth-child(3){background:#28c840;margin-right:10px}
.term .body{padding:28px 32px;font-family:'DejaVu Sans Mono','Liberation Mono',P,monospace;font-size:30px;line-height:1.7;color:#e8e4dc;font-weight:400;word-break:break-all}
.term .pr{color:#7ee08a}
.term .ok{margin-top:18px;font-family:P,sans-serif;font-weight:700;font-size:26px;color:#ffcf6b;line-height:1.5}
.path{display:flex;flex-wrap:wrap;align-items:center;gap:12px;margin-bottom:26px}
.path span.s{background:#2a2723;border:2px solid #3a3631;border-radius:16px;padding:14px 22px;font-size:29px;font-weight:700}
.path span.s:last-child{background:%(acc)s;border-color:%(acc)s;color:#fff}
.path span.a{font-size:30px;color:#8d877d}
.panel{background:#201e1b;border:2px solid #34312c;border-radius:22px;padding:8px 30px}
.panel .r{display:flex;align-items:center;justify-content:space-between;gap:24px;padding:22px 0;border-bottom:2px solid #34312c;font-size:28px}
.panel .r:last-child{border-bottom:0}
.panel .r small{display:block;font-size:22px;color:#9b958b;margin-top:6px;font-weight:600}
.sw{flex:none;width:92px;height:50px;border-radius:25px;background:#4a4640;position:relative}
.sw:after{content:'';position:absolute;top:5px;left:5px;width:40px;height:40px;border-radius:50%%;background:#fff}
.sw.on{background:%(acc)s}.sw.on:after{left:47px}
.note{font-size:25px;color:#cfc9bf;margin-top:20px;line-height:1.55}
table{width:100%%;border-collapse:collapse;font-size:27px;background:#201e1b;border-radius:18px;overflow:hidden}
th{background:%(acc)s;color:#fff;text-align:left;padding:16px 20px;font-weight:800}
td{padding:16px 20px;border-top:2px solid #34312c;line-height:1.45;vertical-align:top}
.list{background:#201e1b;border:2px solid #34312c;border-radius:22px;padding:14px 30px}
.list .li{display:flex;gap:18px;padding:16px 0;border-bottom:2px solid #34312c;font-size:28px;line-height:1.5}
.list .li:last-child{border-bottom:0}
.list .n{flex:none;width:44px;height:44px;border-radius:50%%;background:%(acc)s;color:#fff;font-weight:800;display:flex;align-items:center;justify-content:center;font-size:25px;margin-top:2px}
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
    t = esc(out.replace('\x01', '\x01').replace('\x02', '\x02'))
    return t.replace('\x01', '<b class="f">').replace('\x02', '</b>').replace('\n', '<br>')


def wrap(css_args, label, inner, foot):
    css = CSS % dict(f=FONTS, acc=ACC, **css_args)
    return (f'<!doctype html><meta charset="utf-8"><style>{css}</style><body><div class="card">'
            f'<div class="lab">{esc(label)}</div>{inner}<div class="foot">{esc(foot)}</div></div></body>')


def build(tid, n, step, card, ans):
    t = card['t']
    ufs, afs = 30, 29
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
        if len(plain) > 260: ufs = 26
        if len(plain) > 380: ufs = 24
        a = card['ai']
        if len(a) > 360: afs = 27
        if len(a) > 520: afs = 25
        inner = ''
        if card.get('chip'):
            chip = esc(card['chip'])
            inner += f'<div class="row u"><div class="chip">{chip}</div></div>'
        inner += f'<div class="row u"><div class="ub">{u}</div></div>'
        inner += f'<div class="row"><div class="ab">{rich(a)}</div></div>'
        label = card.get('label') or 'AI 채팅 (예시 그림 · 서비스마다 화면 모양은 다릅니다)'
        foot = card.get('foot') or f'SHIFT가 만든 예시 그림 · 답은 {ans}이 예시 입력으로 쓴 것을 줄인 것(2026-12-09)'
        return wrap(dict(ufs=ufs, afs=afs), label, inner, foot), 'chat'
    if t == 'term':
        lines = ''.join(f'<div><span class="pr">$ </span>{esc(c)}</div>' if not c.startswith('#') else f'<div style="color:#8d877d">{esc(c)}</div>' for c in card['cmds'])
        ok = f'<div class="ok">✓ {esc(card["ok"])}</div>' if card.get('ok') else ''
        inner = f'<div class="term"><div class="bar"><i></i><i></i><i></i>{esc(card.get("title", "터미널"))}</div><div class="body">{lines}{ok}</div></div>'
        foot = card.get('foot') or 'SHIFT가 만든 예시 그림 · 실제 화면이 아니라 모양과 글자 색은 다릅니다'
        return wrap(dict(ufs=ufs, afs=afs), '명령 입력 예시', inner, foot), 'term'
    if t == 'menu':
        path = '<span class="a">›</span>'.join(f'<span class="s">{esc(p)}</span>' for p in card['path'])
        path = path.replace('<span class="a">›</span>', ' <span class="a">›</span> ')
        rows = ''
        for r in card.get('rows', []):
            sw = {'on': '<div class="sw on"></div>', 'off': '<div class="sw"></div>'}.get(r.get('state'), '')
            hint = f'<small>{esc(r["hint"])}</small>' if r.get('hint') else ''
            rows += f'<div class="r"><div>{esc(r["label"])}{hint}</div>{sw}</div>'
        panel = f'<div class="panel">{rows}</div>' if rows else ''
        note = f'<div class="note">{rich(card["note"])}</div>' if card.get('note') else ''
        inner = f'<div class="path">{path}</div>{panel}{note}'
        foot = card.get('foot') or 'SHIFT가 만든 예시 그림 · 실제 화면이 아니라 앱 버전에 따라 이름과 위치가 다를 수 있습니다'
        return wrap(dict(ufs=ufs, afs=afs), card.get('title', '메뉴 위치 예시'), inner, foot), 'menu'
    if t == 'table':
        tb = card if card.get('head') else dict(card, **step['table'])
        head = ''.join(f'<th>{esc(h)}</th>' for h in tb['head'])
        body = ''.join('<tr>' + ''.join(f'<td>{rich(c)}</td>' for c in r) + '</tr>' for r in tb['rows'])
        note = f'<div class="note">{rich(card["note"])}</div>' if card.get('note') else ''
        inner = f'<table><tr>{head}</tr>{body}</table>{note}'
        foot = card.get('foot') or 'SHIFT가 만든 정리 그림'
        return wrap(dict(ufs=ufs, afs=afs), card.get('title', '한눈에 비교'), inner, foot), 'table'
    if t == 'list':
        items = ''.join(f'<div class="li"><div class="n">{i}</div><div>{rich(x)}</div></div>' for i, x in enumerate(card['items'], 1))
        note = f'<div class="note">{rich(card["note"])}</div>' if card.get('note') else ''
        inner = f'<div class="list">{items}</div>{note}'
        foot = card.get('foot') or 'SHIFT가 만든 정리 그림'
        return wrap(dict(ufs=ufs, afs=afs), card.get('title', '이렇게 하면 됩니다'), inner, foot), 'list'
    raise SystemExit('모르는 카드 종류: ' + t)


ALT = {
    'chat': '{h}: 입력한 말과 AI 답 예시 화면',
    'term': '{h}: 입력할 명령 예시 화면',
    'menu': '{h}: 메뉴 위치 예시 화면',
    'table': '{h}: 한눈에 비교 그림',
    'list': '{h}: 해야 할 일 정리 그림',
}
CAP = {
    'chat': 'AI 채팅 화면 예시 · SHIFT가 만든 그림(실제 앱 화면이 아니라 모양은 다릅니다)',
    'term': '명령 입력 예시 · SHIFT가 만든 그림(실제 화면이 아니라 모양은 다릅니다)',
    'menu': '메뉴 위치 예시 · SHIFT가 만든 그림(앱 버전에 따라 이름과 위치가 다를 수 있습니다)',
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
            h, kind = build(tid, n, step, card, spec.get('ans', 'Claude Sonnet 5.5'))
            name = f'{tid}-s{n}'
            open(f'{TMP}/{name}.html', 'w', encoding='utf8').write(h)
            jobs.append((tid, n, name, kind, card))
    subprocess.run(['node', SRC + 'tut_cards/render.js', TMP], check=True)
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
