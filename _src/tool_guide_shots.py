# 무료 도구 '사용법' 탭 사진(img/tools/guide/<id>-<번호>.webp)을 만든다(11/5~).
# 실제 도구 화면을 Playwright 로 띄워 단계마다 찍고, 눌러야 할 곳은 빨간 테두리(.tg-hl)로 표시한다. 글은 news/tool_guides.json.
# 실행(저장소 루트, 빌드가 끝난 상태): python3 _src/tool_guide_shots.py [id ...]   → 다시 빌드해야 페이지에 그림 크기가 들어간다.
import io, json, os, sys, time
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tool_thumbs import serve, CC_SAMPLE, HIDE

SRC = os.path.dirname(os.path.abspath(__file__)) + '/'
ROOT = os.path.dirname(SRC.rstrip('/')) + '/'
OUTD = ROOT + 'img/tools/guide/'
TH = SRC + 'thumbs/'
CSS = HIDE + ' .ttabs,.pdfset,.cvset{display:none!important} .tg-hl{outline:3px solid #ff3b1f!important;outline-offset:4px!important;border-radius:8px}'
VW, MAXW = 620, 1100

def poll(p, sel, word, t=240):
    end = time.time() + t
    while time.time() < end:
        try:
            if word in p.locator(sel).first.inner_text(): return
        except Exception: pass
        time.sleep(0.4)
    raise TimeoutError(f'{sel} ~ {word}')

def hl(p, *sels):
    p.evaluate('()=>document.querySelectorAll(".tg-hl").forEach(e=>e.classList.remove("tg-hl"))')
    for s in sels: p.locator(s).first.evaluate('e=>e.classList.add("tg-hl")')

def box(p, sel):
    return p.locator(sel).first.evaluate('e=>{const r=e.getBoundingClientRect();return {x:r.left+scrollX,y:r.top+scrollY,w:r.width,h:r.height}}')

def cap(p, first, last=None, maxh=None, pad=14):
    a = box(p, first); b = box(p, last) if last else a
    x0, y0 = max(0, min(a['x'], b['x']) - pad), max(0, a['y'] - pad)
    x1 = min(VW, max(a['x'] + a['w'], b['x'] + b['w']) + pad); y1 = b['y'] + b['h'] + pad
    if maxh: y1 = min(y1, y0 + maxh)
    p.wait_for_timeout(150)
    im = Image.open(io.BytesIO(p.screenshot(clip={'x': x0, 'y': y0, 'width': x1 - x0, 'height': y1 - y0}, full_page=True))).convert('RGB')
    if im.width > MAXW: im = im.resize((MAXW, round(im.height * MAXW / im.width)), Image.LANCZOS)
    return im

T = lambda n: f'#tpTool section.tstep >> nth={n}'

# ---------- 도구별 찍는 방법: 단계 하나 = 이미지 하나 ----------
def g_ai_format(p):
    p.click('#fmSample'); poll(p, '#fmStatus', '카톡')
    hl(p, '#fmIn'); yield cap(p, T(0))
    hl(p, '#tpTool .seg'); yield cap(p, T(1))
    hl(p, '#fmCopy'); yield cap(p, T(2), maxh=760)
    p.check('input[name=fmTo][value=rich]'); poll(p, '#fmStatus', '서식'); hl(p, '#fmRich'); yield cap(p, T(2), maxh=900)
    # 한글 2018 의 'HTML 문서 붙이기' 창(11/5 사용자 PC에서 실제로 뜬 창, thumbs/guide/hwp-paste.png)
    im = Image.open(TH + 'guide/hwp-paste.png').convert('RGB'); yield im

def g_exif(p):
    hl(p, '#exDrop'); yield cap(p, T(0))
    hl(p, '#tpTool .seg'); yield cap(p, T(1))
    p.set_input_files('#exFile', TH + 'exif-sample.jpg'); poll(p, '#exStatus', '1장 처리')
    hl(p, '.exrows'); yield cap(p, T(2), maxh=520)
    hl(p, '.exok'); yield cap(p, T(2), maxh=520)

def g_image(p):
    hl(p, '#irDrop'); yield cap(p, T(0))
    hl(p, '#tpTool section.tstep:nth-of-type(2) .seg'); yield cap(p, T(1), maxh=520)
    p.set_input_files('#irFile', TH + 'guide/책상사진.jpg'); p.wait_for_selector('.irpv canvas'); p.wait_for_timeout(700)
    hl(p, '.irpv'); yield cap(p, T(2), maxh=560)
    hl(p, '#irZip'); yield cap(p, T(2))

def g_pdf_merge(p):
    hl(p, '#tpTool .seg'); yield cap(p, T(0))
    p.set_input_files('#pmFile', [TH + 'guide/지원서.pdf', TH + 'guide/증빙자료.pdf']); poll(p, '#pmStatus', '2개 파일')
    hl(p, '#pmList'); yield cap(p, T(1))
    p.check('input[name=pmJob][value=pick]'); p.set_input_files('#pmFile', TH + 'sample.pdf')
    p.wait_for_selector('.pmpg.done'); p.wait_for_timeout(1200)
    p.locator('.pmpg').nth(0).click(); p.locator('.pmpg').nth(2).click()
    hl(p, '.pmpages'); yield cap(p, T(1), maxh=640)
    hl(p, '#pmGo'); yield cap(p, T(2))

def g_table(p):
    p.click('#tmSample'); poll(p, '#tmStatus', '행')
    hl(p, '#tmIn'); yield cap(p, T(0))
    p.locator('#tmCols button').nth(4).click(); hl(p, '#tmCols'); yield cap(p, T(1))
    p.wait_for_timeout(1200); hl(p, '#tmCopy'); yield cap(p, T(2), maxh=620)

def g_diff(p):
    p.click('#pdSample'); poll(p, '#pdStatus', '바뀐 곳')
    hl(p, '.pdin'); yield cap(p, T(0), maxh=560)
    hl(p, '#tpTool section.tstep:nth-of-type(2) .trow'); yield cap(p, T(1))
    p.wait_for_timeout(1000); hl(p, '#pdOut'); yield cap(p, T(2), maxh=760)
    hl(p, '#pdCopy'); yield cap(p, '#pdCopy >> xpath=..', '#tpTool section.tstep:nth-of-type(3) p.hint')

def g_subs(p):
    p.evaluate('()=>{try{localStorage.removeItem("shift-subs-v1")}catch(e){}}'); p.reload(); p.add_style_tag(content=CSS)
    for k in ('chatgpt:1', 'claude:1', 'gemini:1'): p.click(f'button[data-k="{k}"]')
    hl(p, '#sSvc'); yield cap(p, T(0), maxh=640)
    hl(p, '#sList'); yield cap(p, T(1))
    hl(p, '#sSum'); yield cap(p, T(2), maxh=760)

def g_ai_cost(p):
    p.wait_for_timeout(500); hl(p, '#cPresets'); yield cap(p, T(0))
    hl(p, '.cgrid'); yield cap(p, T(0))
    hl(p, '#cTable'); yield cap(p, T(1), maxh=700)

def g_pdf(p):
    hl(p, '#pDrop'); yield cap(p, T(0))
    p.set_input_files('#pFile', TH + 'sample.pdf'); poll(p, '#pStatus', '다 읽었습니다')
    hl(p, '#pOut'); yield cap(p, T(1), maxh=640)
    hl(p, '#pCopy'); yield cap(p, T(1), maxh=640)

def g_free(p):
    p.add_style_tag(content='.fac:nth-child(n+3){display:none}')
    p.fill('#faQ', '포토샵'); p.dispatch_event('#faQ', 'input'); p.wait_for_timeout(300)
    hl(p, '#faQ'); yield cap(p, '.fafind', '#faCats')
    hl(p, '#faCats'); yield cap(p, '.fafind', '#faCats')
    hl(p, '.fap:not([hidden]) .fac'); yield cap(p, '.fap:not([hidden])', maxh=820)

def g_char(p):
    p.fill('#ccIn', CC_SAMPLE); p.dispatch_event('#ccIn', 'input')
    hl(p, '#ccIn'); yield cap(p, T(0))
    hl(p, '#ccStats'); yield cap(p, T(1))
    p.fill('#ccGoal', '500'); p.dispatch_event('#ccGoal', 'input'); hl(p, '#ccGoal'); yield cap(p, T(2))
    poll(p, '#ccTok', 'o200k'); hl(p, '#ccTok'); yield cap(p, T(3))

def g_heic(p):
    hl(p, '#hDrop'); yield cap(p, T(0))
    hl(p, '#tpTool section.tstep:nth-of-type(2) .seg'); yield cap(p, T(1))
    p.set_input_files('#hFile', TH + 'sample.heic'); poll(p, '#hStatus', '바꿨습니다')
    hl(p, '#hZip'); yield cap(p, T(2))

def g_ocr(p):
    p.set_input_files('#oFile', TH + 'ocr-sample.png'); p.wait_for_timeout(500)
    hl(p, '#oDrop'); yield cap(p, T(0))
    hl(p, '#oRun'); yield cap(p, T(1))
    p.click('#oRun'); poll(p, '#oStatus', '다 읽었습니다')
    hl(p, '#oCopy'); yield cap(p, T(2), maxh=700)

def g_ai_tell(p):
    p.click('#aSample'); hl(p, '#aRun'); yield cap(p, T(0), maxh=520)
    p.click('#aRun'); p.wait_for_selector('#aRes:not([hidden])'); p.wait_for_timeout(300)
    hl(p, '#aLevel'); yield cap(p, '#aRes', maxh=560)
    hl(p, '#aList'); yield cap(p, '#aList', maxh=620)
    hl(p, '#aPrompt'); yield cap(p, T(2))

def g_prompt(p):
    p.click('#pReset'); p.click('button[data-t="report"]')
    hl(p, '#pTpl'); yield cap(p, T(0))
    p.click('#pFill'); p.wait_for_timeout(300); hl(p, '#pFields'); yield cap(p, T(1), maxh=760)
    hl(p, '#pCopy'); yield cap(p, T(2), maxh=700)

def g_redact(p):
    p.click('#rSample'); p.wait_for_timeout(500)
    hl(p, '#rIn'); yield cap(p, T(0), maxh=560)
    hl(p, '#rTypes'); yield cap(p, T(1), maxh=600)
    hl(p, '#rPrev'); yield cap(p, T(2), maxh=700)
    p.fill('#rAi', '[가림1]님, 문의하신 결제 오류는 확인 후 [전화번호1]로 연락드리겠습니다. 환불은 [계좌번호1] 계좌로 진행됩니다.'); p.dispatch_event('#rAi', 'input'); p.wait_for_timeout(300)
    hl(p, '#rAi'); yield cap(p, T(3), maxh=700)

def g_doc(p):
    p.set_input_files('#dtFile', [TH + 'guide/주간업무보고.hwpx', TH + 'guide/신제품출시계획.pptx']); poll(p, '#dtStatus', '다 읽었습니다')
    hl(p, '#dtDrop'); yield cap(p, T(0), maxh=560)
    hl(p, '#tpTool .ochecks'); yield cap(p, T(0), maxh=700)
    p.select_option('#dtPick', p.locator('#dtPick option').nth(1).get_attribute('value')); p.wait_for_timeout(300)
    hl(p, '#dtOut'); yield cap(p, T(1), maxh=680)
    hl(p, '#dtCopy', '#dtAsk'); yield cap(p, T(1), maxh=760)

def g_jpg(p):
    p.set_input_files('#ipFile', [TH + 'guide/책상사진.jpg', TH + 'ocr-sample.png', TH + 'insta-sample.jpg']); poll(p, '#ipStatus', '장')
    p.wait_for_timeout(400); hl(p, '#ipDrop'); yield cap(p, T(0), maxh=600)
    hl(p, '#ipList'); yield cap(p, T(0), maxh=600)
    hl(p, '#tpTool section.tstep:nth-of-type(2) .seg'); yield cap(p, T(1))
    p.click('#ipGo'); poll(p, '#ipHint', '만들었습니다'); hl(p, '#ipOutList'); yield cap(p, T(2))

def g_pj(p):
    p.set_input_files('#pjFile', TH + 'sample.pdf'); p.wait_for_selector('.pmpg.done'); p.wait_for_timeout(1200)
    hl(p, '#pjDrop'); yield cap(p, T(0), maxh=640)
    p.locator('.pmpg').nth(0).click(); p.locator('.pmpg').nth(2).click(); p.wait_for_timeout(200)
    hl(p, '#pjPages'); yield cap(p, T(0), maxh=700)
    hl(p, '#tpTool section.tstep:nth-of-type(2) .seg'); yield cap(p, T(1))
    p.click('#pjGo'); poll(p, '#pjHint', '만들었습니다'); hl(p, '#pjOut'); yield cap(p, T(2))

def g_chart(p):
    p.click('#tcSample'); p.wait_for_timeout(300)
    hl(p, '#tcIn'); yield cap(p, T(0), maxh=620)
    hl(p, '#tcColsW'); yield cap(p, T(0))
    hl(p, '.tcseg'); yield cap(p, T(1), maxh=720)
    p.wait_for_timeout(300); hl(p, '#tcPng', '#tcCopy'); yield cap(p, T(2), maxh=820)

def g_box(p):
    p.evaluate('()=>{try{localStorage.removeItem("shift-promptbox-v1")}catch(e){}}'); p.reload(); p.add_style_tag(content=CSS); p.wait_for_timeout(300)
    p.click('#pbStarter'); p.wait_for_timeout(200)
    p.fill('#pbTitle', '거래처 납기 안내 메일'); p.fill('#pbTag', '메일')
    p.fill('#pbBody', '당신은 [회사명] 영업 담당자입니다. [거래처 이름]에 납기가 [새 납기]로 늦어진다고 알리는 메일을 써 주세요.\n- 사과는 한 번만, 늦어진 까닭은 한 문장으로\n- 300자 이내, 습니다체'); p.dispatch_event('#pbBody', 'input')
    hl(p, '#pbBody', '#pbFound'); yield cap(p, T(0), maxh=640)
    hl(p, '#pbList'); yield cap(p, T(1), maxh=640)
    p.locator('.pbc', has_text='고객 메일').locator('button[data-use]').click(); p.wait_for_timeout(300)
    f = p.locator('#pbFields [data-b]'); f.nth(0).fill('SHIFT 상사'); f.nth(0).dispatch_event('input'); f.nth(1).fill('11월 14일까지'); f.nth(1).dispatch_event('input'); p.wait_for_timeout(200)
    hl(p, '#pbFields'); yield cap(p, T(2), maxh=760)
    hl(p, '#pbCopy'); yield cap(p, '#pbPrev', '#pbCopy')

def g_check(p):
    p.click('#kcSample'); p.wait_for_timeout(300)
    hl(p, '#kcIn'); yield cap(p, T(0))
    hl(p, '#kcSlots'); yield cap(p, '#kcSlots', '#kcMark')
    hl(p, '#kcMark'); yield cap(p, '#kcMark', '#kcList', maxh=760)
    hl(p, '#kcCopy'); yield cap(p, T(2), maxh=760)

def g_doc_compare(p):
    p.click('#dcSample'); poll(p, '#dcStatus', '바뀐 곳')
    hl(p, '.dcin'); yield cap(p, T(0), maxh=640)
    hl(p, '#tpTool section.tstep:nth-of-type(2) .trow'); yield cap(p, T(1))
    hl(p, '#dcListW'); yield cap(p, '#dcStats', '#dcListW', maxh=760)
    p.locator('#dcList button').nth(2).click(); p.wait_for_timeout(600)
    hl(p, '#dcR2'); yield cap(p, '#dcOut', maxh=560)
    hl(p, '#dcCopy >> xpath=..'); yield cap(p, '#dcCopy >> xpath=..', '#tpTool section.tstep:nth-of-type(3) p.hint')

def g_excel_merge(p):
    hl(p, '#tpTool .seg'); yield cap(p, T(0))
    p.click('#xmSample'); poll(p, '#xmSum', '줄')
    hl(p, '#xmList'); yield cap(p, T(1))
    hl(p, '.xmgrid'); yield cap(p, T(2))
    hl(p, '#xmPrev', '#xmGo'); yield cap(p, T(3), maxh=900)

def g_pdf_sign(p):
    hl(p, '#psDrop'); yield cap(p, T(0))
    p.check('input[name=psKind][value=seal]'); p.fill('#psName', '김하늘'); p.dispatch_event('#psName', 'input'); p.wait_for_timeout(700)
    hl(p, '#psSeal'); yield cap(p, T(1), maxh=640)
    p.click('#psSealUse'); p.check('input[name=psKind][value=text]'); p.click('#psTextUse'); p.click('.pstk:nth-child(1) > button:first-child'); p.wait_for_timeout(300)
    hl(p, '#psTrayW'); yield cap(p, '#psTrayW')
    p.set_input_files('#psFile', TH + 'guide/지원서.pdf'); p.wait_for_selector('.pspage.done'); p.wait_for_timeout(800)
    pg = p.locator('.pspage').first; bb = pg.bounding_box()
    pg.click(position={'x': bb['width'] * 0.72, 'y': bb['height'] * 0.82}); p.wait_for_timeout(300)
    p.evaluate('()=>{const s=document.querySelector(".psit.on");if(s)s.scrollIntoView({block:"center"})}'); p.wait_for_timeout(300)
    hl(p, '.psit.on'); yield cap(p, '#psPages', maxh=760)
    hl(p, '#psGo'); yield cap(p, T(3))

# ---------- 12/7 새로 더한 사용법(새 도구 3개 + 사용법이 없던 도구 8개) ----------
# AI 모델이 있어야 나오는 결과(배경 지우기·받아쓰기)는 검수용 #bot 갈고리로 견본 결과를 넣어 화면만 찍는다(견본 그림은 단색 바탕 그림, 받아쓰기는 예시 글).
#  화질 올리기 결과처럼 그렇게 보여 줄 수 없는 단계는 None(사진 없음)을 낸다.
def g_id_photo(p):
    hl(p, '#zpDrop'); yield cap(p, T(0), maxh=620)
    p.set_input_files('#zpFile', TH + 'guide/증명사진견본.jpg'); poll(p, '#zpStatus', '맞췄습니다')
    hl(p, '#tpTool .zpseg'); yield cap(p, T(1))
    p.evaluate('()=>document.querySelector("#zpWork").scrollIntoView()'); p.wait_for_timeout(300)
    hl(p, '#zpStage', '#zpCheck'); yield cap(p, '#zpWork', maxh=900)
    p.check('input[name=zpSize][value=half]'); p.wait_for_timeout(300); p.evaluate('()=>__zp.fakeMatte()'); p.check('input[name="zpBg"][value="#dfe9f3"]'); p.wait_for_timeout(300)
    p.evaluate('()=>{document.getElementById("zpBgNote").textContent="배경을 바꿨습니다. 머리카락 가장자리가 어색하면 다른 배경 색을 골라 보세요."}')
    p.add_style_tag(content='.zpside{display:none!important}'); p.wait_for_timeout(200)
    hl(p, '#zpBgSec .seg'); yield cap(p, '#zpStage', '#zpBgSec', maxh=1100)
    p.add_style_tag(content='.zpside{display:block!important}')
    hl(p, '#zpSave', '#zpSheet'); yield cap(p, '#zpOut')

def g_qr_code(p):
    p.fill('#qcIn', 'https://shiftaimagazine.com/tools/'); p.wait_for_timeout(200)
    hl(p, '#qcIn'); yield cap(p, T(0))
    p.check('input[name=qcDot][value=round]'); p.fill('#qcFg', '#1f3a5f'); poll(p, '#qcRead', '읽힘')
    hl(p, '#tpTool section.tstep:nth-of-type(2) .trow:nth-of-type(1)', '#tpTool section.tstep:nth-of-type(2) .trow:nth-of-type(2)'); yield cap(p, T(1), maxh=640)
    hl(p, '#qcRead', '#qcPng'); yield cap(p, T(2), maxh=760)

def g_csv_korean(p):
    hl(p, '#ckSample'); yield cap(p, T(0))
    p.click('#ckSample'); poll(p, '#ckStatus', '알아냈습니다')
    hl(p, '#ckList', '.ckprev'); yield cap(p, '#ckWork', maxh=760)
    hl(p, '#ckOut .seg', '#ckSave'); yield cap(p, '#ckOut', maxh=760)

def g_pdf_compress(p):
    hl(p, '#pcDrop'); yield cap(p, T(0))
    p.set_input_files('#pcFile', TH + 'guide/지원서.pdf'); p.wait_for_timeout(1200)
    hl(p, '#tpTool section.tstep:nth-of-type(2) .seg'); yield cap(p, T(1), maxh=760)
    p.click('#pcGo'); poll(p, '#pcHint', '줄', 300); p.wait_for_timeout(800)
    hl(p, '#pcList'); yield cap(p, '#pcList', maxh=520)

def g_video_trim(p):
    hl(p, '#vtDrop'); yield cap(p, T(0))
    p.set_input_files('#vtFile', TH + 'guide/매장영상.mp4'); poll(p, '#vtInfo', 'fps', 60); p.wait_for_timeout(800)
    p.fill('#vtStart', '0:02'); p.dispatch_event('#vtStart', 'change'); p.fill('#vtEnd', '0:08'); p.dispatch_event('#vtEnd', 'change'); p.wait_for_timeout(400)
    hl(p, '#vtRange', '#vtSetA'); yield cap(p, T(1), maxh=640)
    p.check('input[name=vtRes][value="720"]'); p.wait_for_timeout(300)
    hl(p, '#tpTool section.tstep >> nth=2 >> .seg'); yield cap(p, T(2), maxh=700)
    hl(p, '#vtGo'); yield cap(p, T(3), maxh=520)

def g_table_ocr(p):
    p.set_input_files('#toFile', TH + 'guide/표사진.jpg'); p.wait_for_timeout(800)
    hl(p, '#toDrop'); yield cap(p, T(0), maxh=700)
    hl(p, '#toGo'); yield cap(p, T(1))
    p.click('#toGo'); p.wait_for_selector('#toTable td', timeout=300000); p.wait_for_timeout(800)
    hl(p, '#toTable', '#toXlsx'); yield cap(p, T(2), maxh=900)

def g_photo_mosaic(p):
    hl(p, '#pmDrop'); yield cap(p, T(0))
    p.set_input_files('#pmFile', TH + 'guide/모임사진.jpg'); p.wait_for_timeout(2500)
    # 견본은 사람 그림이라 얼굴 검출기가 찾지 못한다 → 검출기가 그리는 것과 같은 모양의 칸을 두 얼굴 자리에 넣어 화면을 찍는다
    p.evaluate("""()=>{ const q = __pm.photos()[0]; q.boxes = [{x:150,y:150,w:300,h:380,auto:"face"},{x:750,y:150,w:300,h:380,auto:"face"}]; q.state = "done";
      document.querySelector('input[name=pmMode][value=pixel]').dispatchEvent(new Event('change', {bubbles:true})); }""")
    p.wait_for_timeout(600)
    hl(p, '#pmStage'); yield cap(p, T(1), maxh=900)
    hl(p, '#pmSave'); yield cap(p, T(2))

def g_bg_remove(p):
    hl(p, '#bgDrop'); yield cap(p, T(0))
    p.set_input_files('#bgFile', TH + 'guide/상품사진.jpg'); p.wait_for_timeout(1500)
    p.evaluate('()=>__bg.fake(0)'); p.wait_for_timeout(400)
    p.evaluate('()=>{const r=document.getElementById("bgSplit"); r.value=40; r.dispatchEvent(new Event("input"))}'); p.wait_for_timeout(300)
    hl(p, '#bgStage', '#bgSplit'); yield cap(p, '#bgWork', maxh=900)
    p.check('input[name=bgBg][value=white]'); p.evaluate('()=>{const r=document.getElementById("bgSplit"); r.value=0; r.dispatchEvent(new Event("input"))}'); p.wait_for_timeout(300)
    hl(p, '#bgOut .seg', '#bgSave'); yield cap(p, '#bgOut')

def g_upscale(p):
    hl(p, '#upDrop'); yield cap(p, T(0))
    p.set_input_files('#upFile', TH + 'guide/책상사진.jpg'); p.wait_for_timeout(1200)
    hl(p, '#tpTool section.tstep >> nth=1 >> .seg', '#upGo'); yield cap(p, T(1), maxh=640)
    # 키운 결과는 AI 모델이 있어야 나와서, 비교 막대 · 저장 단추 자리만 보이게 그냥 늘린 그림(__up.fake)으로 찍음
    p.evaluate('()=>{const r=document.querySelector("input[name=upScale][value=\'2\']"); r.checked=true; r.dispatchEvent(new Event("change",{bubbles:true}))}'); p.wait_for_timeout(200)
    p.evaluate('()=>__up.fake()'); p.wait_for_timeout(500)
    p.evaluate('()=>{const r=document.getElementById("upSplit"); r.value=50; r.dispatchEvent(new Event("input"))}'); p.wait_for_timeout(300)
    hl(p, '#upSplit', '#upSave'); yield cap(p, T(2), maxh=900)

def _asr_cues(p, video):
    cues = ([{"s":0.4,"e":3.1,"text":"오늘 들르신 분들 모두 반갑습니다."},{"s":3.3,"e":6.2,"text":"이번 주는 겨울 신메뉴를 먼저 소개할게요."},{"s":6.5,"e":9.8,"text":"매장에서 바로 맛보실 수 있습니다."}] if video else
            [{"s":0.5,"e":6.0,"text":"이번 주 회의는 연말 행사 준비부터 보겠습니다."},{"s":6.4,"e":12.0,"text":"안내문은 금요일까지 마케팅팀이 초안을 올리기로 했습니다."},{"s":12.5,"e":18.8,"text":"예산은 다음 회의 전까지 재무팀과 한 번 더 맞춰 보겠습니다."}])
    p.evaluate('c=>__as.setCues(c)', cues); p.wait_for_timeout(500)

def g_audio_to_text(p):
    hl(p, '#asDrop'); yield cap(p, T(0))
    p.set_input_files('#asFile', TH + 'guide/회의녹음.m4a'); poll(p, '#asInfo', '회의녹음', 60); p.wait_for_timeout(500)
    hl(p, '#tpTool section.tstep:nth-of-type(2) .seg', '#asGo'); yield cap(p, T(1), maxh=640)
    _asr_cues(p, False); hl(p, '#asText', '#asPrompt'); yield cap(p, T(2), maxh=900)

def g_video_subtitle(p):
    hl(p, '#asDrop'); yield cap(p, T(0))
    p.set_input_files('#asFile', TH + 'guide/매장영상.mp4'); poll(p, '#asInfo', '매장영상', 60); p.wait_for_timeout(800)
    hl(p, '#tpTool section.tstep:nth-of-type(2) .seg', '#asGo'); yield cap(p, T(1), maxh=640)
    _asr_cues(p, True); hl(p, '#asList', '#asBurn'); yield cap(p, T(2), maxh=1000)

# ---------- 12/12 파일 변환기(11개) ----------
GD = '/tmp/shift-guide/'   # 찍을 때 쓰는 견본 파일(그 자리에서 만든다)
def _files():
    os.makedirs(GD, exist_ok=True)
    if not os.path.exists(GD + 'done'):
        from PIL import Image as I
        im = I.new('RGBA', (360, 200), (0, 0, 0, 0)); ImageDraw.Draw(im).rounded_rectangle([20, 20, 340, 180], 30, fill=(229, 50, 45, 255)); im.save(GD + '로고-투명.png')
        I.open(TH + 'guide/상품사진.jpg').convert('RGB').save(GD + '상품사진.webp', quality=80)
        open(GD + 'done', 'w').write('1')
    return GD
def _wait(p, expr, t=240):
    end = time.time() + t
    while time.time() < end:
        if p.evaluate(expr): return
        time.sleep(0.4)
    raise TimeoutError(expr)
S2 = '#tpTool section.tstep >> nth=1'
def g_word_pdf(p):
    hl(p, '#dpDrop'); yield cap(p, T(0))
    p.click('#dpSample'); poll(p, '#dpStatus', '바꿨습니다', 120)
    hl(p, S2 + ' >> .seg >> nth=0', S2 + ' >> .seg >> nth=1'); yield cap(p, T(1), maxh=640)
    hl(p, '#dpList'); yield cap(p, T(2), maxh=520)
def g_hwp_pdf(p):
    hl(p, '#dpDrop'); yield cap(p, T(0))
    p.set_input_files('#dpFile', TH + 'guide/주간업무보고.hwpx'); poll(p, '#dpStatus', '바꿨습니다', 120)
    hl(p, S2 + ' >> .seg >> nth=0', S2 + ' >> .seg >> nth=1'); yield cap(p, T(1), maxh=640)
    hl(p, '#dpList'); yield cap(p, T(2), maxh=520)
def g_excel_pdf(p):
    hl(p, '#dpSample'); yield cap(p, T(0))
    p.click('#dpSample'); poll(p, '#dpStatus', '바꿨습니다', 120)
    hl(p, S2 + ' >> .seg >> nth=0', S2 + ' >> .ochecks'); yield cap(p, T(1), maxh=640)
    hl(p, '#dpList'); yield cap(p, T(2), maxh=520)
def _po(p, sel2):
    hl(p, '#poDrop'); yield cap(p, T(0))
    p.click('#poSample'); poll(p, '#poStatus', '바꿨습니다', 180)
    hl(p, *sel2); yield cap(p, T(1), maxh=700)
    hl(p, '#poList'); yield cap(p, T(2), maxh=620)
def g_pdf_word(p): yield from _po(p, ['#poDocOpt .seg'])
def g_pdf_excel(p): yield from _po(p, ['#poXlsOpt .seg'])
def g_pdf_ppt(p): yield from _po(p, [S2 + ' >> .seg >> nth=0'])
def g_image_convert(p):
    d = _files(); hl(p, '#icDrop'); yield cap(p, T(0))
    p.set_input_files('#icFile', [d + '로고-투명.png', d + '상품사진.webp']); p.check('input[name=icType][value=jpg]', force=True)
    _wait(p, '()=>!window.__ic.busy() && window.__ic.items().every(x=>x.size||x.err)'); p.wait_for_timeout(400)
    hl(p, S2 + ' >> .seg'); yield cap(p, T(1), maxh=640)
    hl(p, '#icList', '#icZip'); yield cap(p, T(2), maxh=700)
def g_mp3(p):
    hl(p, T(0) + ' >> .seg'); yield cap(p, T(0))
    p.set_input_files('#m3File', TH + 'guide/회의녹음.m4a'); _wait(p, '()=>!window.__m3.running() && window.__m3.items().every(x=>x.size||x.msg)', 180); p.wait_for_timeout(500)
    hl(p, '#m3Drop'); yield cap(p, T(1), maxh=520)
    hl(p, '#m3List'); yield cap(p, T(2), maxh=520)
def g_gif(p):
    hl(p, '#vgDrop'); yield cap(p, T(0))
    p.set_input_files('#vgFile', TH + 'guide/매장영상.mp4'); _wait(p, '()=>window.__vg.dur()>0', 60); p.wait_for_timeout(1200)
    hl(p, '#vgStart', '#vgLen'); yield cap(p, T(1), maxh=900)
    p.click('#vgMake'); _wait(p, '()=>!!window.__vg.out()', 240); p.wait_for_timeout(600)
    hl(p, T(2) + ' >> .seg >> nth=0', '#vgMake'); yield cap(p, T(2), maxh=1100)
def g_gif_mp4(p):
    hl(p, '#gmDrop', '#gmSample'); yield cap(p, T(0))
    p.click('#gmSample'); _wait(p, '()=>window.__gm.files().some(f=>f.out)', 120); p.wait_for_timeout(900)
    hl(p, T(1) + ' >> .seg >> nth=0', T(1) + ' >> .seg >> nth=1'); yield cap(p, T(1), maxh=700)
    hl(p, '#gmList'); yield cap(p, T(2), maxh=600)
def g_excel_csv(p):
    hl(p, '#ecDrop'); yield cap(p, T(0))
    p.click('#ecSample'); poll(p, '#ecStatus', '바꿨습니다', 60)
    hl(p, S2 + ' >> .seg >> nth=0'); yield cap(p, T(1), maxh=640)
    hl(p, '#ecList'); yield cap(p, T(2), maxh=560)
def g_md_word(p):
    p.click('#mwSample'); p.wait_for_timeout(1500)
    hl(p, '#mwIn'); yield cap(p, T(0), maxh=520)
    hl(p, S2 + ' >> .trow', S2 + ' >> .ochecks'); yield cap(p, T(1))
    hl(p, '#mwSave', '#mwPdf'); yield cap(p, T(2))
def g_excel_compare(p):
    p.click('[data-lcsample="pay"]'); poll(p, '#lcStatus', '비교했습니다', 60); p.wait_for_timeout(300)
    hl(p, '.lcin'); yield cap(p, T(0), maxh=1000)
    hl(p, '#lcKeys', '#lcAddKey'); yield cap(p, T(1), maxh=640)
    hl(p, '#lcSum', '#lcSim'); yield cap(p, T(2), '#lcSim', maxh=900)
    hl(p, '#lcGo', '#lcKeysCopy'); yield cap(p, '#lcGo >> xpath=..', '#lcGoHint')

# ---------- 12/15 새 도구 7개(쪽 번호·워터마크·암호·사진 자르기·스캔 PDF 글자 인식·PPT→PDF·PDF 개인정보 가리기) ----------
# 견본 PDF 는 그 자리에서 크로미움 page.pdf 로 만든다(한글 글꼴은 시스템 Noto CJK). 스캔본은 그 PDF 를 그림으로 바꿔 만든다.
_CSS_PDF = '<style>@page{size:A4;margin:22mm 20mm}body{font-family:"Noto Sans CJK KR","Noto Sans KR",sans-serif;color:#222;font-size:12.5pt;line-height:1.75}h1{font-size:24pt;margin:0 0 6mm}h2{font-size:15pt;margin:8mm 0 3mm}.pb{page-break-after:always}.cv{height:230mm;display:flex;flex-direction:column;justify-content:center}.cv h1{font-size:32pt}.cv p{color:#666}table{border-collapse:collapse;width:100%;margin-top:4mm}td{border:1px solid #999;padding:3mm 4mm}td:first-child{width:32%;background:#f3f3f3}</style>'
def _pdf(p, name, body):
    d = _files(); f = d + name
    if not os.path.exists(f):
        q = p.context.browser.new_page(); q.set_content('<html><head><meta charset="utf-8">' + _CSS_PDF + '</head><body>' + body + '</body></html>')
        q.pdf(path=f, format='A4', print_background=True); q.close()
    return f
_PARA = '<p>올해 상반기 신제품 세 가지의 반응을 지역별로 나눠 살폈습니다. 서울·경기는 온라인 주문이 매장보다 두 배 많았고, 부산·대구는 매장 체험 뒤 구매가 많았습니다. 하반기에는 지역마다 판촉 방식을 다르게 가져갑니다.</p>' * 3
def _report(p):
    body = '<div class="cv pb"><h1>2027 상반기 판매 보고서</h1><p>영업기획팀 · 2027년 7월</p></div>'
    for i, h in enumerate(['요약', '지역별 판매', '온라인·매장 비교', '고객 의견', '하반기 계획'], 1):
        body += f'<div class="{"pb" if i < 5 else ""}"><h2>{i}. {h}</h2>{_PARA}</div>'
    return _pdf(p, '판매보고서.pdf', body)
def _contract(p):
    return _pdf(p, '근로계약서.pdf', '<h1>근로계약서</h1><p>(주)시프트상사(이하 "회사")와 아래 근로자는 다음과 같이 근로계약을 맺습니다.</p>'
        '<table><tr><td>근로자</td><td>김하늘</td></tr><tr><td>주민등록번호</td><td>900101-1234567</td></tr><tr><td>연락처</td><td>010-2481-3579</td></tr>'
        '<tr><td>이메일</td><td>haneul.kim@example.com</td></tr><tr><td>주소</td><td>서울특별시 종로구 세종대로 175</td></tr></table>'
        '<h2>제1조 (계약 기간)</h2><p>2027년 1월 5일부터 2027년 12월 31일까지로 한다.</p><h2>제2조 (근무 장소와 업무)</h2><p>회사 본사에서 고객 상담 업무를 맡는다.</p>'
        '<h2>제3조 (임금)</h2><p>월 3,000,000원을 매월 25일에 근로자 명의 계좌로 지급한다.</p>')
def _scan(p):
    d = _files(); f = d + '스캔계약서.pdf'
    if not os.path.exists(f):
        import pypdfium2 as pdfium
        im = pdfium.PdfDocument(_contract(p))[0].render(scale=200 / 72).to_pil().convert('L').rotate(0.6, fillcolor=255, expand=False)
        im.save(f, 'PDF', resolution=200)
    return f
def _enabled(p, sel, t=120): _wait(p, f'()=>{{const e=document.querySelector("{sel}");return e&&!e.disabled}}', t)

def g_pdf_page_number(p):
    hl(p, '#pnDrop'); yield cap(p, T(0))
    p.set_input_files('#pnFile', _report(p)); _enabled(p, '#pnGo'); p.wait_for_timeout(800)
    hl(p, '.pnpos', '#pnFmt'); yield cap(p, T(1), maxh=560)
    p.check('#pnSkip', force=True); p.wait_for_timeout(900)
    hl(p, '#pnStart', '#pnSkip'); yield cap(p, T(1), maxh=900)
    hl(p, '#pnPrev', '#pnGo'); yield cap(p, T(2), maxh=1000)
def g_watermark(p):
    hl(p, '#wmDrop'); yield cap(p, T(0))
    p.set_input_files('#wmFile', _contract(p)); _enabled(p, '#wmGo'); p.wait_for_timeout(600)
    p.click('.wmchips [data-t="견본"]'); p.wait_for_timeout(500)
    hl(p, '#wmText', '.wmchips'); yield cap(p, T(1), '.wmchips')
    p.select_option('#wmPos', index=1); p.wait_for_timeout(900)
    hl(p, '#wmPos', '#wmSize', '#wmAlpha'); yield cap(p, T(1), maxh=900)
    hl(p, '#wmPrev', '#wmGo'); yield cap(p, T(2), maxh=1000)
def g_pdf_password(p):
    hl(p, T(0) + ' >> .seg'); yield cap(p, T(0))
    p.set_input_files('#pwFile', _contract(p)); poll(p, '#pwStatus', '암호', 60); p.wait_for_timeout(400)
    hl(p, '#pwDrop'); yield cap(p, T(1))
    p.fill('#pwNew', 'shift2027'); p.fill('#pwNew2', 'shift2027'); p.check('#pwNoPrint', force=True); p.check('#pwNoCopy', force=True); p.wait_for_timeout(300); p.fill('#pwOwn', 'admin2027'); p.wait_for_timeout(400)
    hl(p, '#pwNew', '#pwNew2'); yield cap(p, '#pwLockBox')
    _enabled(p, '#pwGo', 30); hl(p, '#pwShow', '#pwGo'); yield cap(p, T(4))
def g_image_crop(p):
    hl(p, '#ieDrop'); yield cap(p, T(0))
    p.set_input_files('#ieFile', [TH + 'guide/책상사진.jpg', TH + 'guide/상품사진.jpg']); _enabled(p, '#ieGo', 60); p.wait_for_timeout(900)
    p.select_option('#ieAspect', '1'); p.wait_for_timeout(700)
    hl(p, '#ieAspect', '#ieCrop'); yield cap(p, '#ieEdit', '#ieStage', maxh=1000)
    hl(p, '.ierot'); yield cap(p, '.ierot', '#ieReset', pad=10)
    p.select_option('#ieMode', index=2); p.wait_for_timeout(400)
    hl(p, '#ieMode', '#ieFmt'); yield cap(p, '#ieSizeBox')
    hl(p, '#ieGo'); yield cap(p, T(3))
def g_pdf_ocr(p):
    hl(p, '#poDrop'); yield cap(p, T(0))
    p.set_input_files('#poFile', _scan(p)); _enabled(p, '#poRun', 60); p.wait_for_timeout(400)
    hl(p, T(1) + ' >> .seg', '#poRange'); yield cap(p, T(1), '#poRange', pad=8)
    p.click('#poRun'); p.wait_for_timeout(1500)
    hl(p, '#poRun', '#poBar'); yield cap(p, T(1), maxh=900)
    _enabled(p, '#poPdf', 240); p.wait_for_timeout(500)
    hl(p, '#poPdf', '#poTxt'); yield cap(p, T(2), maxh=900)
def g_ppt_to_pdf(p):
    hl(p, '#ppDrop'); yield cap(p, T(0))
    p.set_input_files('#ppFile', TH + 'guide/신제품출시계획.pptx'); _enabled(p, '#ppGo', 60); p.wait_for_timeout(500)
    hl(p, '#ppGo'); yield cap(p, T(0), T(1), maxh=900)
    p.click('#ppGo'); _wait(p, '()=>document.querySelector("#ppPrev").children.length>0', 180); p.wait_for_timeout(1200)
    hl(p, '#ppOut', '#ppPrev'); yield cap(p, T(1), maxh=1100)
def g_pdf_redact(p):
    hl(p, '#rdDrop'); yield cap(p, T(0))
    p.set_input_files('#rdFile', _contract(p)); _wait(p, '()=>document.querySelectorAll(".rdb").length>0', 60); p.wait_for_timeout(800)
    p.fill('#rdWords', '김하늘, 세종대로 175'); p.dispatch_event('#rdWords', 'input'); p.dispatch_event('#rdWords', 'change'); p.wait_for_timeout(900)
    hl(p, '#rdTypes', '#rdWords'); yield cap(p, T(1))
    hl(p, '.rdpage'); yield cap(p, T(2), maxh=1000)
    _enabled(p, '#rdGo', 30); hl(p, '#rdGo'); yield cap(p, T(3))

G = {'ai-format': g_ai_format, 'exif-remove': g_exif, 'image-resize': g_image, 'pdf-merge': g_pdf_merge, 'table-to-markdown': g_table,
     'prompt-diff': g_diff, 'ai-subscriptions': g_subs, 'ai-cost': g_ai_cost, 'pdf-to-text': g_pdf, 'free-alternatives': g_free,
     'char-count': g_char, 'heic-to-jpg': g_heic, 'ocr': g_ocr, 'ai-tell': g_ai_tell, 'prompt': g_prompt, 'redact': g_redact,
     'doc-to-text': g_doc, 'jpg-to-pdf': g_jpg, 'pdf-to-jpg': g_pj, 'table-to-chart': g_chart, 'prompt-box': g_box, 'prompt-check': g_check,
     'doc-compare': g_doc_compare, 'excel-merge': g_excel_merge, 'pdf-sign': g_pdf_sign,
     'id-photo': g_id_photo, 'qr-code': g_qr_code, 'csv-korean': g_csv_korean, 'pdf-compress': g_pdf_compress, 'video-trim': g_video_trim, 'table-ocr': g_table_ocr,
     'photo-mosaic': g_photo_mosaic, 'bg-remove': g_bg_remove, 'upscale': g_upscale, 'audio-to-text': g_audio_to_text, 'video-subtitle': g_video_subtitle,
     'word-to-pdf': g_word_pdf, 'hwp-to-pdf': g_hwp_pdf, 'excel-to-pdf': g_excel_pdf, 'pdf-to-word': g_pdf_word, 'pdf-to-excel': g_pdf_excel, 'pdf-to-ppt': g_pdf_ppt,
     'image-convert': g_image_convert, 'mp4-to-mp3': g_mp3, 'video-to-gif': g_gif, 'gif-to-mp4': g_gif_mp4, 'excel-to-csv': g_excel_csv, 'markdown-to-word': g_md_word,
     'excel-compare': g_excel_compare, 'pdf-page-number': g_pdf_page_number, 'watermark': g_watermark, 'pdf-password': g_pdf_password,
     'image-crop': g_image_crop, 'pdf-ocr': g_pdf_ocr, 'ppt-to-pdf': g_ppt_to_pdf, 'pdf-redact': g_pdf_redact}
# #bot 갈고리를 쓰는 도구(주소 끝 #bot 으로 열고 도구 탭을 띄움)
BOT = {'id-photo', 'qr-code', 'csv-korean', 'photo-mosaic', 'bg-remove', 'audio-to-text', 'video-subtitle', 'upscale', 'image-convert', 'mp4-to-mp3', 'video-to-gif', 'gif-to-mp4'}
# 영상·녹음(H.264·AAC)을 푸는 도구는 구글 크롬으로 찍는다(Playwright 의 크로미움은 못 품)
CHROME = {'video-trim', 'audio-to-text', 'video-subtitle', 'mp4-to-mp3', 'video-to-gif', 'gif-to-mp4'}

if __name__ == '__main__':
    guides = {k: v for k, v in json.load(open(SRC + 'news/tool_guides.json')).items() if not k.startswith('_')}
    tools = {t['id']: t for t in json.load(open(SRC + 'news/tools.json'))}
    only = set(sys.argv[1:]); os.makedirs(OUTD, exist_ok=True)
    srv, base = serve(); bad = []
    with sync_playwright() as pw:
        b = pw.chromium.launch(); bc = None
        for tid, g in guides.items():
            if only and tid not in only: continue
            if tid in CHROME and bc is None: bc = pw.chromium.launch(channel='chrome')
            ctx = (bc if tid in CHROME else b).new_context(viewport={'width': VW, 'height': 1000}, device_scale_factor=2, color_scheme='light', accept_downloads=False)
            p = ctx.new_page(); p.goto(base + tools[tid]['href'] + ('#bot' if tid in BOT else '#use')); p.add_style_tag(content=CSS); p.wait_for_timeout(400)
            if tid in BOT: p.evaluate('()=>{document.documentElement.setAttribute("data-tpane","tool")}')
            n = 0
            try:
                for im in G[tid](p):
                    n += 1
                    if im is None:   # 사진 없이 글로만 안내하는 단계 — 예전 사진이 남지 않게 지운다
                        if os.path.exists(OUTD + f'{tid}-{n}.webp'): os.remove(OUTD + f'{tid}-{n}.webp')
                        continue
                    im.save(OUTD + f'{tid}-{n}.webp', quality=82, method=6)
            except Exception as e: bad.append((tid, n + 1, str(e)[:200]))
            print(tid, f'{n}/{len(g["steps"])}장')
            if n != len(g['steps']): bad.append((tid, '단계 수와 사진 수가 다름', n, len(g['steps'])))
            ctx.close()
        b.close()
        if bc: bc.close()
    srv.shutdown()
    if bad: print('문제:', *bad, sep='\n'); sys.exit(1)
