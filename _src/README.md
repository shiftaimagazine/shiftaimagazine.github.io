# SHIFT AI 매거진 사이트 원본

공개 주소: https://shiftaimagazine.com (2026-10-27부터, 포크번 도메인 → GitHub Pages main 브랜치 루트. 저장소 루트의 CNAME 파일이 도메인 설정. 예전 주소 shiftaimagazine.github.io 는 GitHub가 자동으로 새 주소로 넘김)
`_src/` 는 밑줄로 시작해서 GitHub Pages(Jekyll)가 공개하지 않는다.

## 자동 흐름
1. 매주 금요일 아침 예약 작업(Claude)이 `_src/news/daily/YYYY-MM-DD.json` 에 기사를, `_src/news/daily.json` 맨 앞에 그날 데일리 이슈를 넣고, `_src/humanize/` 의 다듬기 단계(사람이 쓴 글처럼, 10/29~ — 점검기가 C·D 등급이거나 S1 이 있다고 본 기사만 편집 에이전트가 다듬음)를 거친 뒤 푸시
2. `.github/workflows/build.yml` 이 돈다: `fetch_images.py`(새 기사 사진: og → 원문 og:image → 원문 화면 캡처) → `build.sh` → 결과 커밋
3. GitHub Pages 가 그 커밋을 배포(1분 안팎)

## 파일
- 기사: `news/A·B·C·E.json`(초기분), `news/daily/*.json`(매일분) — 형식과 출처 규칙은 `news/BRIEF.md`
- 대표 사진 `news/photos.json`(자동 기록) · 실패 목록 `news/photos-missing.json` · 본문 사진 `news/inline.json`
- 데일리 이슈 `news/daily.json`(최신이 맨 앞, lead 기사가 첫 화면 대표) · 용어 `news/terms.json` · 쓰레드 링크 `news/threads.json`
- 튜토리얼 `news/D_tutorials.json`·`old_tut.json`·`tutorial_links.json` · 칼럼 `news/columns.json`
- 튜토리얼마다 `cat`(업무 | AI 답 검증 | 보안·개인정보 | 공부·리서치 | 콘텐츠·커리어) 필수 — 튜토리얼 목록의 분류 버튼
- 모든 목록은 최신순(날짜 → 같은 날은 나중에 넣은 글이 위). 기사 date 는 매거진에 올린 날짜(KST)
- 글 주소를 바꾸면 `news/redirects.json` 에 {"/news/옛-id/": "/news/새-id/"} 를 넣는다(예전 주소가 새 주소로 넘어감)
- 화면: `app.js`·`site.css`·`views/*.html`(팔로우 상자 `views/follow-box.html`) · 페이지 생성 `build.py` · 미리 그리기 `prerender.js`
- 검색엔진 소유 확인 태그: `verify-meta.html`(모든 페이지 head 에 들어감)

## 손으로 다시 만들기
```
python3 _src/assemble.py   # 검사만(필수 항목·중복 id·데일리 이슈 연결)
sh _src/build.sh           # 전체 빌드(Pillow, Node+Playwright 필요)
```

## 규칙
- 언론사 기사는 출처로 안 씀. AI 생성 이미지 안 씀. 사진마다 출처 표기.
- 주소: /news/<기사 id>/, /tutorial/<id에서 t- 뺀 것>/, /column/<id에서 c- 뺀 것>/, /daily/<날짜>/
- 무료 도구: 목록 `news/tools.json`(첫 화면·/tools/), 화면 `views/tool-<id>.html`, 동작 `widgets/<id>.js`(→ assets/), 페이지 제목·검색 설명·다른 이름·기능 목록은 build.py TOOL_SEO(11/2~, 사람들이 검색하는 이름: 이미지 텍스트 추출·개인정보 마스킹·프롬프트 생성기 …). 자주 묻는 질문은 화면의 `<section class="tfaq">` 에 쓰면 build.py 가 읽어 FAQPage 로도 낸다. 페이지 끝 '함께 보면 좋은 글'은 tools.json rel(사이트 안 주소 또는 'dict:용어'), '다른 무료 도구'는 자동. 사이트맵 날짜는 tools.json mod(없으면 date). 썸네일·공유 이미지(11/5~ C안 · 결과 미리 보기): 회색 바탕 왼쪽에 제목·두 줄 소개·SHIFT AI 로고, 오른쪽 흰 카드에 그 도구가 만들어 주는 결과를 HTML로 다시 그린 것 — 카드는 `thumbs/tool/<id>.html`(맨 위 t:·sub:, `---` 아래 카드), 모양은 `thumbs/tool/_style.css`, 글꼴 Pretendard(npm, 자동으로 받음). 카드 속 버튼 이름·예시 결과는 실제 도구 화면 그대로 쓴다. 고친 뒤 `python3 _src/tool_thumbs.py [id…]`(저장소 루트, `--out 폴더`면 미리 보기만) → img/tools/<id>.webp + og/tool-<id>.jpg. 새 도구는 카드 파일을 하나 더 만든다. tools.json cover.line 은 '다른 무료 도구' 칸 한 줄 소개로만 쓴다. 회의 통역창은 소개 페이지 /tools/interpreter/ 와 실제 창 /tools/meeting-interpreter.html(noindex) 둘. 개인정보 가리기(/tools/redact/)·AI 요금 계산기(/tools/ai-cost/, 가격 `news/ai_prices.json` — 공식 가격표에서 확인한 값만, 기준일·환율 출처 필수, 예정된 인상은 changes)
- 검색: /search/?q=검색어 (기사·칼럼·데일리 이슈·튜토리얼·AI 사전 한 번에, 브라우저 안에서 data.js 로 찾음, 색인 제외). 위쪽 검색칸·휴대폰 검색 버튼이 이리로 온다. 예전 /news/?q= 는 여기로 넘김. AI 사전은 자체 검색칸(/dict/?t=용어)
- 뉴스레터(beehiiv)는 없앰(10/26). 대신 인스타그램·유튜브·쓰레드 팔로우 상자. 개인정보처리방침은 views/privacy.html
- 주간 메일 '이번 주 AI 핫 이슈'(11/4 공지 · 11/11 시행, 첫 발송 11/16 월): 직접 구축(무료). 구독 칸은 모든 페이지 맨 아래(views/subscribe-box.html, build.py page() 가 바닥글 위에 넣음), 팝업은 페이지를 열 때마다 한 번(app.js, 닫기 쉬움·구독한 브라우저엔 안 뜸), 구독 페이지 /subscribe/(views/subscribe.html, 확인 링크 ?t= 로 와서 버튼으로 확정). 구독 서버 Cloudflare Worker `_src/newsletter/worker/`, 명단·발송 Resend, 발송 `.github/workflows/newsletter.yml`(일요일 밤에 지난주 기사로 월요일 07:00 예약, 편집부 선택은 `_src/newsletter/weekly/`). 설정·문제 해결은 `_src/newsletter/SETUP.md`. 서버 주소(`_src/newsletter/config.json` api)가 비어 있거나 start 전이면 구독 칸·팝업이 안 나오고 /subscribe/ 는 첫 화면으로 넘어간다.
- 위쪽 메뉴(11/6~): 큰 분류 4개 AI 소식(데일리 이슈·AI 뉴스·칼럼) · 따라 하기(튜토리얼·하고 싶은 일로 찾기·복붙 프롬프트·AI 서비스 비교) · 무료 도구(전체·주제별) · 소개(소개·개인정보처리방침·SNS). 누르면 아래 한 줄이 펼쳐지고, 지금 페이지가 속한 줄은 처음부터 펼쳐 둔다(views/header.html, app.js 「위쪽 메뉴 두 줄」, site.css 같은 이름 묶음). 분류·현재 표시는 ROUTE 로 정한다 — 새 페이지 종류를 만들면 거기 grp·sub 를 추가. AI 사전은 메뉴에 없고 검색·기사 속 용어 링크·바닥글로 들어간다.
- 첫 화면 순서(11/6~): 첫 화면 → 내 직무로 바로 가기(#hRoleSec) → 무료 도구 → 따라 하는 튜토리얼 → 최신 AI 뉴스
- 말투(10/27~): 사이트 모든 글·화면 문구는 **습니다체**(질문은 ~나요?/~ㄹ까요?). 따옴표 안 인용·복사용 프롬프트(items.prompt)·예시(example)는 그대로. AI 티 나는 표현 금지 목록은 news/BRIEF.md 2장. assemble.py 가 2026-10-28 이후 기사·데일리·칼럼에서 한다체 문장 끝을 찾으면 멈춘다.
- 11/2 추가 페이지:
  - 복붙 프롬프트 모음 `/prompts/`(views/prompts.html, app.js PROMPTS·renderPrompts): 튜토리얼의 item.prompt·master.prompt 를 자동으로 모음. 프롬프트 글(kind prompts)이 앞. 주소 ?cat=&q=, 프롬프트마다 #<튜토리얼주소>-<번호>.
  - 판정(써볼 만해요·지켜보세요·과장이에요, 11/2~)은 11/29 사용자 결정으로 뺐다: `/verdict/`·`/weekly/` 페이지 삭제(옛 주소는 /news/ 로 넘김, news/redirects.json), 기사 배지·판정 상자·첫 화면 '이번 주 판정'(→ '이번 주 AI 뉴스')·주간 메일 판정 줄 삭제, news/verdicts.json·weekly_notes.json 삭제. assemble.py 가 기사 JSON 의 "verdict" 를 지운다.
  - AI 서비스 비교 `/vs/`·`/vs/<a>-vs-<b>/`(build.py, news/vs.json): 요금제 칼럼(c-ai-plans-compare, 10/29 확인)의 사실만. 칼럼 가격을 고치면 vs.json 도 같이. 사전 제품 용어 페이지에 비교 링크(data VS).
  - 무료 도구 3개: 글자 수·토큰 세기(/tools/char-count/, /lib/gpt-tokenizer/o200k.js — gpt-tokenizer MIT를 esbuild 로 묶음), HEIC → JPG(/tools/heic-to-jpg/, /lib/heic-to/ heic-to 1.6.7 LGPL-3.0 그대로 + /lib/jszip/ MIT; 사진 정보(EXIF·위치)는 안 남음), 유료 프로그램 무료 대체 찾기(/tools/free-alternatives/, news/alternatives.json → build.py fa_render 가 정적 HTML로, widgets/fa.js 는 거르기만). 사진 속 글자 뽑기도 HEIC 를 받아 JPG로 바꿔 읽음.
- 튜토리얼 목록: 분류 버튼 맨 앞에 '무료 도구'(tools.json 목록을 보여 줌, /tutorial/?cat=무료 도구). 썸네일은 실제 사진(위키미디어 공용, 출처는 news/tutorial_links.json TFIG) 위에 'SHIFT AI 튜토리얼'과 cover.line 을 얹은 것 — `python3 _src/tut_thumbs.py [튜토리얼 id…]` 로 다시 만든다. 새 사진 찾기·받기는 손으로 돌리는 Actions `commons-photos`(결과는 commons-tmp 가지).
- 튜토리얼 형식(10/27~): 목록은 검색칸·'도구' 줄(tool 태그)·'주제' 줄(cat, 무료 도구 포함), 카드에 'STEP N개/프롬프트 N개 · 읽는 데 N분'. 글은 이 글에 담긴 것(목차) → 바쁘면 이것만(quick) → 통째로 맡기는 프롬프트(master) → STEP(time·d·how·more·term·code·bad/good·table) → 솔직히 한계(limits) → 공식 자료(sources). 쓰는 법은 news/TUTORIAL_GUIDE.md.
- 사람이 쓴 글처럼(10/29~): `_src/humanize/HUMANIZE.md`(다듬기 규칙) · `shift_humanize.py`(점검 scan · 내보내기 export · 되돌려 넣기 apply) · `vendor/`(PC 에 설치한 humanize-korean 2.3.2·humanizer-kr 0.1.10 원본 사본, MIT). assemble.py 는 2026-10-29 이후 기사에서 AI 티 S1(정해진 소제목 틀 3개 이상, 핵심은·시사합니다·대시 등)이 남으면 멈춘다(GitHub Actions 에서는 경고만). 작업 파일은 저장소 루트 `_workspace/`(커밋 안 함).
- 검색 노출(10/29~):
  - AI 사전 용어마다 페이지 `/dict/<s>/`(assemble.py 가 주소 `s`·관련 기사 `arts`·튜토리얼 `tuts` 를 붙임, 화면은 app.js renderTerm, 경로 이름 `w-<s>`). 제품·회사 용어는 제목·요약에 이름이 나온 기사까지 모아 '최신 소식' 모음 페이지가 된다. 기사 용어 칩·사전 목록·첫 화면·검색 결과가 이 페이지로 이어진다.
  - 구조화 데이터: 기사 NewsArticle · 튜토리얼 TechArticle · 칼럼 OpinionNewsArticle · 데일리 CollectionPage(ItemList) · 용어 DefinedTerm · 사전 DefinedTermSet · 소개 AboutPage, 모든 페이지 BreadcrumbList. 브랜드 다른 이름(시프트 AI 등)은 build.py BRAND_ALT.
  - `news-sitemap.xml`(구글 뉴스, 최근 48시간 기사, 빌드마다 새로) · `llms.txt`(AI 검색용 안내) · robots.txt 에 사이트맵 2개.
  - IndexNow: 키 파일 `/<INDEXNOW_KEY>.txt`(build.py). build-site 가 끝나면 `.github/workflows/indexnow.yml` 이 배포를 기다렸다가 `_src/indexnow.py` 로 사이트맵에서 새로 생기거나 lastmod 가 바뀐 주소를 api.indexnow.org(빙 등)·네이버 서치어드바이저에 알린다. 전체를 다시 알리려면 Actions 에서 indexnow 를 손으로 돌리고 all=yes.
- 이미지·시각 자료(10/29~): 규칙은 `news/VISUAL_GUIDE.md`. 칼럼 본문 블록 `bars`·`matrix`·`cards`·`steps`·`link`(app.js viz*, site.css .viz). 표지 인포그래픽은 `news/covers.json` → `python3 _src/covers.py <id>`(covers.js 가 Playwright 로 그림 → img/cover/<id>.webp). assemble.py 는 사이트 로고 대표 이미지, 대표 이미지 없는 칼럼(image·rel 둘 다 없음), 출처 없는 칼럼 이미지를 막는다.
- 같은 페이지 안 링크(11/7~): 모든 페이지 head 에 `<base href="/">` 가 있어서 `href="#s1"`·`#top` 이 첫 화면(/#s1)으로 나가던 문제를 app.js 「같은 페이지 안 링크」 클릭 처리로 막는다(그 id 가 페이지에 있을 때만, 주소는 replaceState 로 #만 바꿈). 튜토리얼 단계 `.ti` 는 고정 머리말(약 117px) 아래로 오게 scroll-margin-top 132px.
- 무료 도구 3개(11/9~): 문서 비교(/tools/doc-compare/, widgets/doc-compare.js — 한글·워드·PPT 는 같은 사이트의 assets/doc-text.js(SHIFT_DT)를 불러 읽고 PDF 는 PDF.js, 비교 화면은 프롬프트 비교의 .pdout 모양을 같이 씀) · 엑셀 합치기(/tools/excel-merge/, widgets/excel-merge.js — .xlsx 를 JSZip 으로 직접 읽고 직접 씀, 값만 옮김) · PDF 서명·도장 넣기(/tools/pdf-sign/, widgets/pdf-sign.js — 서명·도장·글자를 캔버스로 그린 투명 PNG 를 pdf-lib 로 얹음, 돌린 쪽(/Rotate)·잘린 쪽(CropBox)도 화면 자리 그대로).
- 보안·법 점검(11/29, PR #7): 바이브코딩 사이트 보안 18항목 · 법 20항목 체크리스트로 점검. ① `assets/stats.js` — 구독 확정 링크(`/subscribe/?t=`)의 토큰 앞부분이 이메일(base64)이라 GoatCounter `count.js`(주소 `?` 뒤를 통째로 보냄)로 새던 것을, 그 페이지에서만 DOMContentLoaded 뒤에 세게 고침(app.js 가 토큰을 지운 다음). **새 페이지에서 주소에 개인정보·토큰을 넣으면 같은 문제가 생김** — 넣지 말거나 stats 를 늦출 것. ② 개인정보처리방침 8번 파기·9번 안전 조치 추가(12/6 시행). 처리 방식을 바꾸면 방침도 같이, 시행 7일 전 공지. ③ axe-core(WCAG 2.1 AA)로 첫 화면·도구·튜토리얼·소개 등 9쪽 × 휴대폰/PC 점검 — 이름 없는 링크·대비·ARIA 고침. 새 UI 를 만들면 같은 방법으로(`bypass_csp` 컨텍스트에 axe 주입). ④ 그대로 둔 것: GitHub Pages 라 HSTS·X-Frame-Options 같은 응답 머리는 못 넣음(Cloudflare Pages 이전 때). `out/*.png` 는 공개돼 있지만 화면 캡처라 무해.
- 파일 변환기 11개(12/12): 이미지 확장자(widgets/image-convert.js) · MP3(mp3.js, /lib/lamejs/ LGPL-3.0 그대로, WebCodecs 로 MP4 속 AAC 를 조금씩 풀고 안 되면 Web Audio) · GIF(video-gif.js, /lib/gifenc/ MIT) · 엑셀↔CSV↔JSON(excel-csv.js — 읽기·쓰기를 `window.SHIFT_XL` 로 내놓아 다른 도구가 /assets/excel-csv.js 를 불러 씀) · AI 답변→워드·PDF(md-docx.js). PDF 양방향: 워드·한글·엑셀·텍스트 → PDF 는 doc-pdf.js 한 위젯으로 /tools/word-to-pdf/·/hwp-to-pdf/·/excel-to-pdf/ 세 쪽(`#dpDrop data-kind` 로 안내만 다름), PDF → 워드·엑셀·PPT 는 pdf-out.js 한 위젯으로 /tools/pdf-to-word/·/pdf-to-excel/·/pdf-to-ppt/ 세 쪽(처음 고른 형식만 다름). 공용 모듈: `assets/doc-model.js`(SHIFT_DM — 마크다운·SHIFT_DT 블록 → 블록 모델, .docx 쓰기), `assets/pdf-write.js`(SHIFT_PDFW — 블록 → PDF, pdf-lib + /lib/fontkit/(@pdf-lib/fontkit MIT) + /lib/fonts/pretendard/ 프리텐다드 Regular·Bold TTF 를 고치지 않고 그대로(OFL, 예약 이름 때문), 쓴 글자만 담음). fontkit 1.1.1 의 글꼴 줄이기는 글자 모양 길이가 홀수면 한글이 빠지는 버그가 있어 pdf-write.js 의 padFix 로 덧댄다(라이브러리 파일은 그대로). doc-text.js 는 `opt.imgData` 일 때만 DOCX·HWPX·HWP 그림 바이트를 붙인다(HWP 5.0 = 그림 개체(HWPTAG_SHAPE_COMPONENT_PICTURE, 85) 71바이트째 BinItem 번호 → DocInfo BIN_DATA(18) 목록(1부터) → `BinData/BIN000N.확장자`, 그림마다 압축 여부, 형식은 바이트 앞부분으로 다시 정함, 번호로 하나도 못 찾으면 목록 차례대로. 크기는 개체 공통 속성 너비·높이 ÷100 pt, 캡션은 그림 뒤 문단. 12/14). PDF 읽기는 글자 조각 자리로 줄·문단·제목(글자 크기)·표(칸 둘 이상 줄이 3줄 이상, 세로 빈 띠로 열 나눔)를 짓는다. 위 열한 쪽은 convert.json 칸·nav 에 들어 있어 변환표·위쪽 바로가기가 자동으로 붙는다.
- 문서 → PDF 다시 만듦(12/29, 가지 collab/261229-quality): 읽기 `widgets/doc-text.js`(워드·한글의 글자 모양·맞춤·들여쓰기·표 색·합친 칸·머리말) · `widgets/xlsx-look.js`(새 파일, `SHIFT_XLOOK` — 엑셀 숫자 서식·글꼴·칸 색·테두리·합친 칸·열 너비·숨긴 행/열·인쇄 영역) → 쓰기 `widgets/pdf-write.js`(쪽마다 용지 방향 바꾸기, 넓은 표는 열을 나눠 여러 쪽). 안 옮기는 것: 엑셀 차트·그림·조건부 서식, 한글 도형. CSV 는 예전 모양 그대로
- 두 명단 비교(12/14): /tools/excel-compare/, widgets/excel-compare.js — 엑셀·CSV 는 /assets/excel-csv.js(SHIFT_XL)로 읽음(읽을 때 합친 칸 `merges` 도 같이 내놓게 고침 → 합친 칸은 아래로 채워 비교). 머리글 줄·기준 열(이름·사번·전화…)·비교할 열은 말뭉치(GROUPS)로 짐작하고 고칠 수 있음. 결과 .xlsx 는 JSZip 으로 직접 씀(요약·A에만·B에만·값이 다름·둘 다·비슷한 값·겹침·A 전체·B 전체, 색 칸·첫 줄 고정·거르기). 표 글자가 바뀌지 않게 app.js fixBreaks SKIP 에 `.lctbl,.lcv,.lcprev` 를 넣음. 사용법 사진은 tool_guide_shots.py `g_excel_compare`.
- 무료 도구 화면 다듬기(12/29, 57개 모두):
  - `widgets/tool-kit.js` — 도구 57쪽에 위젯보다 먼저 실리는 공통 동작. ① 견본으로 해 보기(`lib/samples/`, 23개 도구 · 모두 코드로 그린 견본이고 이름·번호는 지어낸 것) ② 점선 칸 밖에 놓은 파일도 첫 파일 칸으로(브라우저가 파일을 열며 하던 일이 사라지지 않게) ③ 이어서 하기: 내려받은 결과를 다음 도구로 넘김(브라우저 IndexedDB `shift-next`, 읽는 즉시 지우고 10분이 지나면 버림. 서버로 가는 것 없음) ④ 결과가 화면 밖이면 '결과 보기' 단추 ⑤ `.pdfset`이 한 줄일 때 지금 도구가 보이게. 새 도구에 견본이나 다음 도구를 붙이려면 이 파일 위쪽 표에 한 줄 더하면 됨.
  - 오류 말: 위젯의 `catch` 에서는 `e.message` 를 그대로 보이지 말고 `toolErr(e, "한글 안내")`(tool-kit.js)를 쓸 것 — 우리가 쓴 한글 안내면 그대로, 라이브러리의 영어 오류면 준비한 말이 나감.
  - 찾기(`/tools/?q=`): 이어진 말("사진 용량")이 그대로 있는 도구가 먼저 나옴. 찾는 말은 tools.json `kw`.
  - 색: 결과 글자의 초록·주황·빨강은 `--goodb/--goodf/--warnf/--bad`·`--ok` 변수로 쓸 것(직접 쓴 색은 어두운 화면에서 명암이 2~4:1로 떨어졌음).
  - `build.py`: `<h1>이름 — 덧말</h1>`은 이름과 작은 덧말로 나눠 그림, 변환표는 휴대폰에서 지금 도구와 상관있는 줄만, 다른 도구 목록은 비슷한 6개 + 접힌 나머지.
  - '사용법' 사진 149장은 `tool_guide_shots.py`로 다시 찍음(AI 모델을 받는 배경 지우기·화질 올리기·받아쓰기·자막은 못 찍어서 예전 사진 그대로). 화면을 바꾸면 그 도구만 `python3 _src/tool_guide_shots.py <id>`.
  - 점검: 57개를 실제 파일로 휴대폰·PC·어두운 화면에서 돌려 스크립트 오류 0, axe(WCAG 2.1 AA) 첫 화면·결과 화면 위반 0, 내려받은 PDF·워드·엑셀·PPT·그림·영상 60여 개를 다른 프로그램(pikepdf·openpyxl·python-docx·ffprobe)으로 열어 확인.
