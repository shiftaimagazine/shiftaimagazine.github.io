# 튜토리얼 다시 확인 목록(12/8~): D_tutorials.json 의 칸 두 개를 본다(둘 다 없어도 됨).
#   "checked": "YYYY-MM-DD"  — 글 속 사실(요금·날짜·화면)을 마지막으로 확인한 날
#   "recheck": "YYYY-MM-DD", "recheck_why": "무엇을 고칠지"  — 이 날이 되면 글을 고쳐야 함(종료일·기한이 걸린 글)
# 쓰는 법: python3 -I _src/recheck.py [오늘 날짜]  → 고칠 때가 된 글과 확인한 지 오래된 글을 보여 준다.
# 검사기(assemble.py)와 따로 돈다. 빌드를 막지 않는다. 매달 1일 사실 재확인 때 같이 돌린다.
import json, sys, os, datetime as dt
N = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'news', 'D_tutorials.json')
today = dt.date.fromisoformat(sys.argv[1]) if len(sys.argv) > 1 else dt.date.today()
OLD = 120   # 확인한 지 이 날수가 넘으면 '오래됨'
due, old = [], []
for t in json.load(open(N, encoding='utf-8'))['tutorials']:
    r = t.get('recheck')
    if r and dt.date.fromisoformat(r) <= today: due.append((r, t['id'], t.get('recheck_why', '')))
    c = dt.date.fromisoformat(t.get('checked') or t['date'])
    if (today - c).days > OLD: old.append(((today - c).days, t['id'], t.get('checked') and '확인' or '쓴 날'))
print(f'기준 {today} · 고칠 때가 된 글 {len(due)}편 · {OLD}일 넘게 확인 안 한 글 {len(old)}편')
for r, i, w in sorted(due): print(f'  [고칠 때] {r} {i} — {w}')
for d, i, k in sorted(old, reverse=True): print(f'  [오래됨] {d}일 전 {k} · {i}')
