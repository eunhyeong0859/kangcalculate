@AGENTS.md

# kangcalculate

급여 업무 도구. 브라우저에서만 동작하며 서버로 데이터를 보내지 않는다.

- `/` 급여명세서 보험료 합산기: 명세서 PDF에서 월급여·건강·요양·비과세를 읽어 건강보험 연말/퇴직정산 보험료를 계산
- `/dc` 퇴직연금 DC형 납입액: 근로자별 연도 임금총액 ÷ 12(올림)으로 납입액 산정, 산정내역 PDF 현출

## 구조

- `lib/`: 순수 로직. React에 의존하지 않는다.
  - `parser.ts` 명세서 텍스트 파싱, `nhis.ts` 건강보험 정산식, `dc.ts` DC 계산, `dcPdf.ts` 산정내역 PDF 생성, `pdfjs.ts` pdf.js 로더
- `components/`: 화면(클라이언트 컴포넌트). `ui.tsx`는 공용 UI.
- `app/`: 라우트와 레이아웃. 페이지는 서버 컴포넌트로 두고 화면 컴포넌트만 렌더한다.
- `app/globals.css`: 전체 스타일(원본 style.css 이식). Tailwind는 쓰지 않는다.

## 검증

작업 후 이 순서로 확인한다.

```
npx tsc --noEmit
npx eslint .
npx next build
```

테스트는 아직 없다. 계산 로직을 바꾸면 손으로 검산한 예시를 결과에 적는다.

## Next.js 주의

- 코드를 쓰기 전에 `node_modules/next/dist/docs/`의 해당 문서를 확인한다.
- `cacheComponents`가 켜져 있다. 렌더 중에 `Date.now()`, `new Date()`, `Math.random()`, `crypto.randomUUID()`를 부르지 않는다. 이벤트 핸들러 안에서만 쓴다.
- `localStorage`는 `lib/useStored.ts`(useSyncExternalStore)로만 읽어 하이드레이션 불일치를 피한다.

## 개인정보

- 근로자 명단·주민번호·임금은 저장하지 않는다(메모리에만). `localStorage`에는 회사명(`dc`)과 비과세 항목(`nontax`)만 둔다.
- 실제 급여명세서 PDF, 실명, 주민번호를 저장소·커밋·로그·테스트 데이터에 넣지 않는다. 예시가 필요하면 가짜 값을 쓴다.
- 외부 요청(분석 도구, API 등)을 추가하지 않는다.

## 건드리지 말 것

- `public/lib/`: pdf.js 원본 파일. 수정하지 않는다(린트 제외 대상).
- `lib/nhis.ts`의 `NHIS_RATES`, `NHIS_PAY_LIMITS`: 공단 연도별 기준값. 근거(공단 고시) 없이 바꾸지 않는다. 새 연도 추가는 출처를 함께 적는다.
