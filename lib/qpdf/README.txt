qpdf (WebAssembly) — PDF 암호 걸기·풀기 (SHIFT AI 무료 도구 /tools/pdf-password/)

들어 있는 파일
- qpdf.js, qpdf.wasm : npm @neslinesli93/qpdf-wasm 0.3.1 의 dist/ 그대로 (고치지 않음). 안에 든 qpdf 는 12.2.0.
  · @neslinesli93/qpdf-wasm 포장(빌드 스크립트): ISC License, Copyright (c) 2026 Tommaso Pifferi — LICENSE-qpdf-wasm.txt
  · qpdf: Apache License 2.0, Copyright (c) 2005-2021 Jay Berkenbilt, Copyright (c) 2022-2025 Jay Berkenbilt and Manfred Holger
    (qpdf --copyright 출력 그대로) — 전문은 LICENSE-qpdf-Apache-2.0.txt, 원본 https://github.com/qpdf/qpdf
  · 함께 묶인 것: libjpeg-turbo 2.1.1(IJG·BSD-3-Clause·zlib 라이선스, 파일 안 표기 "Copyright (C) 1991-2021 The libjpeg-turbo Project and many others"),
    zlib(zlib 라이선스, 판 번호는 파일 안에서 확인 못 함)
- qpdf.js 는 window.Module(만드는 함수)을 내놓는다. 화면 출력은 만들 때의 console.log/console.error 를 그대로 묶으므로,
  /assets/pdf-password.js 가 만들기 직전에 잠깐 바꿔 끼워 결과 글을 모은다.
- eval·new Function 을 쓰지 않아 페이지 CSP('wasm-unsafe-eval')를 더 열 필요가 없다.

판을 올릴 때: npm pack @neslinesli93/qpdf-wasm@<새 판> → dist/qpdf.js·qpdf.wasm 를 함께 바꾸고 /tools/pdf-password/ 에서 걸기·풀기를 다시 시험.
