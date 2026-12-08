"""주간 메일 보내기: 지난주(월~일, 한국 시간) 기사·무료 도구·튜토리얼로 메일을 만들어(mail.py) Resend 브로드캐스트로 월요일 아침에 예약 발송한다.

순서(GitHub Actions newsletter.yml 이 일요일 저녁부터 월요일 오전까지 여러 번 돌림, 먼저 python3 _src/assemble.py 로 _src/build/data.json 을 만들어 둔다):
  1. 보낼 날(돌아오는 월요일)과 그 앞 7일(지난주 월~일)을 정한다. 오늘이 일요일·월요일이 아니면 아무것도 안 한다.
  2. 그 주 기사가 min_articles 보다 적으면 건너뛴다.
  3. Resend 에 같은 이름(weekly-YYYY-MM-DD)의 발송이 있으면 멈춘다(두 번 보내지 않음).
  4. 대표 기사 페이지가 사이트에 올라올 때까지 기다린 뒤, 메일에 넣을 모든 링크가 열리는지 확인하고 안 열리는 것은 빼고 다시 만든다.
  5. 월요일 send_time(기본 07:00)에 보내도록 예약한다. 이미 지났으면 바로, 정오가 지났으면 보내지 않는다.
  6. 월요일 10시 이후 실행에서 그 주 메일이 아직 없으면(건너뜀 모두) 실패로 끝내 GitHub 알림이 가게 한다.

메일 짜임·편집부 선택(_src/newsletter/weekly/<보낼 날>.json)은 mail.py 와 weekly/README.md.

손으로:
  python3 _src/newsletter/mail.py --preview out.html [--date 2026-12-14]   # 메일 모양만(아무것도 안 보냄). --date 는 보낼 날(월요일)
  python3 _src/newsletter/send.py [--date …] [--now]                      # 실제 예약/발송(비밀값 필요)
환경 변수: RESEND_API_KEY · RESEND_SEGMENT_ID(선택, 없으면 '주간 메일' 세그먼트를 찾음) · NEWSLETTER_FROM(선택) · NEWSLETTER_REPLY_TO(선택)
"""
import argparse, datetime, json, os, sys, time, urllib.error, urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mail import CFG, KST, SITE, build_mail, load, next_monday  # noqa: E402  메일 내용은 mail.py 가 만든다


def api(method, path, body=None):
    key = os.environ['RESEND_API_KEY']
    req = urllib.request.Request('https://api.resend.com' + path, method=method, data=json.dumps(body).encode() if body is not None else None,
                                 headers={'Authorization': f'Bearer {key}', 'Content-Type': 'application/json', 'User-Agent': 'shift-ai-newsletter'})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=30) as r: return json.loads(r.read() or b'{}')
        except urllib.error.HTTPError as e:
            msg = e.read().decode(errors='replace')
            if e.code == 429 and attempt < 2: time.sleep(2 + attempt * 3); continue
            raise SystemExit(f'Resend {method} {path} → {e.code} {msg[:400]}')
        except urllib.error.URLError as e:
            if attempt < 2: time.sleep(5 + attempt * 10); continue
            raise SystemExit(f'Resend {method} {path} 연결 실패: {e}')


def already_sent(name):
    after = None
    while True:
        r = api('GET', '/broadcasts?limit=100' + (f'&after={after}' if after else ''))
        data = r.get('data') or []
        if any(b.get('name') == name for b in data): return True
        if not r.get('has_more') or not data: return False
        after = data[-1]['id']


def site_has(path, wait_s):
    end = time.time() + wait_s
    while True:
        try:
            with urllib.request.urlopen(urllib.request.Request(SITE + path + f'?nl={int(time.time())}', headers={'User-Agent': 'shift-ai-newsletter'}), timeout=20) as r:
                if r.status == 200: return True
        except Exception: pass
        if time.time() > end: return False
        time.sleep(15)


_alive = {}
def alive(path):
    if path not in _alive: _alive[path] = site_has(path, 0)
    return _alive[path]


def summary(lines):
    p = os.environ.get('GITHUB_STEP_SUMMARY')
    if p:
        with open(p, 'a') as f: f.write('\n'.join(lines) + '\n')


def test_send(M, to):
    """시험 메일 한 통(구독자 명단에는 안 보냄).
    구독 해지 링크({{{RESEND_UNSUBSCRIBE_URL}}})는 Resend 가 구독자에게 보내는 브로드캐스트에서만 받는 사람마다 채워 준다.
    시험 메일은 한 사람에게 보내는 거래용 메일이라 이 자리가 안 채워져서, 구독 페이지로 바꾸고 '시험 메일에선 작동 안 함'을 붙인다(12/8 사용자 혼동)."""
    unsub = f'{SITE}/subscribe/'
    html_t = M['html'].replace('{{{RESEND_UNSUBSCRIBE_URL}}}', unsub).replace('>구독 해지</a>', '>구독 해지(시험 메일에선 작동하지 않아요. 실제 메일에선 해지 페이지로 연결돼요)</a>', 1)
    r = api('POST', '/emails', {'from': os.environ.get('NEWSLETTER_FROM') or 'SHIFT AI <news@shiftaimagazine.com>', 'to': [to],
                                'subject': '[시험] ' + M['subject'], 'html': html_t,
                                'text': M['text'].replace('{{{RESEND_UNSUBSCRIBE_URL}}}', unsub)})
    print('시험 메일 보냄', r.get('id'))
    summary(['### 주간 메일 시험 발송: 보냄', '', f"- 제목: [시험] {M['subject']}", f"- 미리보기 문구: {M['pre']}"])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--preview', help='(옛 방식) mail.py --preview 와 같음'); ap.add_argument('--date', help='보낼 날(월요일, YYYY-MM-DD)')
    ap.add_argument('--now', action='store_true', help='예약하지 않고 바로 보냄')
    ap.add_argument('--wait', type=int, default=420, help='사이트에 기사 페이지가 올라오길 기다리는 초')
    o = ap.parse_args()
    test_to = (os.environ.get('NL_TEST_TO') or '').strip()  # 있으면 그 주소 한 곳에만 시험 메일(구독자에게는 안 감)
    A, DY, T, TL = load()
    now = datetime.datetime.now(KST); today = now.date()
    if o.date:
        send = datetime.date.fromisoformat(o.date)
        if send.weekday() != 0: raise SystemExit(f'--date 는 월요일이어야 합니다: {o.date}')
    else:
        send = next_monday(today)  # 오늘이 월요일이면 오늘, 아니면 돌아오는 월요일
        if (send - today).days > 1 and not test_to: print('일요일·월요일이 아니라서 할 일 없음. 다음 발송:', send); return
    name = f'weekly-{send.isoformat()}'
    late = not o.date and not test_to and today == send and now.hour >= 10  # 그 주 마지막 실행: 메일이 없으면 실패로 알림

    def skip(msg):
        print(msg); summary([f'### 주간 메일 {name}: 보내지 않음', '', msg])
        if late: raise SystemExit(f'::error::이번 주 메일이 나가지 않았습니다. {msg}')

    if not [a for a in A if (send - datetime.timedelta(days=7)).isoformat() <= a['date'] < send.isoformat()]: return skip(f'그 주 기사가 없음: {send}')
    M = build_mail(send, A, DY, T, TL)
    if o.preview:
        open(o.preview, 'w').write(M['html']); open(os.path.splitext(o.preview)[0] + '.txt', 'w').write(M['text'])
        print('미리 보기:', o.preview, '| 제목:', M['subject']); return
    if not os.environ.get('RESEND_API_KEY'):
        return skip('::warning::RESEND_API_KEY 비밀값이 없어 보내지 않음(_src/newsletter/SETUP.md)')
    if test_to:
        if '@' not in test_to or ',' in test_to: raise SystemExit('시험 주소는 한 개만 넣습니다')
        return test_send(build_mail(send, A, DY, T, TL, ok=alive), test_to)

    if send.isoformat() < CFG['start']: print(f'구독 시작일({CFG["start"]}) 전이라 보내지 않음:', send); return
    if len(M['week']) < int(CFG.get('min_articles', 4)): return skip(f"그 주 기사가 {len(M['week'])}개뿐이라 건너뜀: {send}")
    seg = os.environ.get('RESEND_SEGMENT_ID') or next((x['id'] for x in (api('GET', '/segments').get('data') or []) if x.get('name') == '주간 메일'), None)
    if not seg: return skip("::warning::Resend 에 '주간 메일' 세그먼트가 없음(newsletter-worker 워크플로를 먼저 돌리세요)")
    hh, mm = map(int, CFG.get('send_time', '07:00').split(':'))
    at = datetime.datetime.combine(send, datetime.time(hh, mm), KST)
    if already_sent(name): print('이미 만든 발송 있음:', name); return
    if not o.now and now > datetime.datetime.combine(send, datetime.time(12, 0), KST):
        return skip(f'발송 시각이 한참 지나 보내지 않음: {send}')
    lead = M['hot'][0]['id']
    if not site_has(f'/news/{lead}/', o.wait):
        raise SystemExit(f'사이트에 /news/{lead}/ 가 없음(배포 대기 시간 초과). 다음 실행에서 다시 시도합니다.')
    # 메일 속 링크를 모두 열어 보고, 안 열리는 기사·도구·튜토리얼은 빼고 다시 만든다.
    M = build_mail(send, A, DY, T, TL, ok=alive)
    dead = sorted(p for p, v in _alive.items() if not v)
    if dead: print('::warning::안 열려서 뺀 링크:', ', '.join(dead))
    if already_sent(name): print('이미 만든 발송 있음:', name); return  # 기다리는 동안 다른 실행이 만들었을 수 있음
    subject, body, text = M['subject'], M['html'], M['text']
    req = {'segment_id': seg, 'from': os.environ.get('NEWSLETTER_FROM') or 'SHIFT AI <news@shiftaimagazine.com>',
           'reply_to': os.environ.get('NEWSLETTER_REPLY_TO') or 'shiftai.magazine@gmail.com', 'subject': subject, 'html': body, 'text': text, 'name': name, 'send': True}
    if not o.now and at > now + datetime.timedelta(minutes=2): req['scheduled_at'] = at.isoformat()
    r = api('POST', '/broadcasts', req)
    print('발송 예약됨' if 'scheduled_at' in req else '바로 보냄', name, req.get('scheduled_at', ''), r.get('id'))
    summary([f"### 주간 메일 {name}: {'예약됨 ' + req['scheduled_at'] if 'scheduled_at' in req else '바로 보냄'}", '',
             f"- 제목: {subject}", f"- 미리보기 문구: {M['pre']}",
             f"- 뉴스 {len(M['hot'])} · 도구 {len(M['tools'])} · 튜토리얼 {len(M['tuts'])} · 한 줄 {len(M['rest'])}"]
            + ([f"- 안 열려서 뺀 링크: {', '.join(dead)}"] if dead else []))


if __name__ == '__main__':
    sys.exit(main())
