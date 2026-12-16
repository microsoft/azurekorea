---
title: "GitHub Copilot 활동 기록, 이제 설정만으로 가능합니다: Copilot agent session streaming"
author: changjuahn
tag: [GitHub Copilot, Usage Records, Audit Log Streaming, Azure Blob Storage, Public Preview]
category: [Update]
featured: false
image: assets/images/thumnails/changjuahn_261214_copilot_usage_records_thumbnail.png
---

고객과 Copilot 에이전트 도입을 이야기하면 보안·감사 담당자에게서 꼭 나오는 질문이 있습니다.

> “직원이 Copilot에 **어떤 내용을 입력했는지**, 에이전트가 **어떤 파일을 읽고 어떤 명령을 실행했는지** 나중에 확인할 수 있나요?”

사내 소스나 고객 정보가 모델로 넘어갔는지, 에이전트가 권한 안에서 무엇을 했는지 설명할 수 있어야 도입을 승인할 수 있다는 뜻입니다.

이 질문에 답하는 방법은 이미 있었습니다. 다만 GitHub가 기능으로 주는 부분은 GitHub Enterprise Cloud(GHEC) 감사 로그까지였고, 감사 로그에는 “Copilot이 이 저장소에 PR을 만들었다” 같은 **행위**가 남습니다. 그 사이에 **무엇을 묻고 무엇을 했는지**는 중간에 프록시를 두거나 IDE·CLI마다 로그를 모으는 식으로 고객이 직접 구성해서 남겨 왔습니다.

이번에 나온 **Copilot Usage Records**는 이 부분을 GitHub가 기능으로 제공합니다. 정책을 켜고 받을 곳만 정하면, Copilot 클라이언트가 모델과 주고받은 요청과 응답 원문이 고객의 저장소로 들어옵니다. 문서상 대상은 클라우드 에이전트, Copilot CLI, VS Code, Visual Studio, JetBrains·Eclipse 같은 파트너 IDE입니다. 아직 Public Preview이지만 고객에게는 충분히 의미 있는 기능입니다.

| 같은 질문 | Enterprise 감사 로그 | Copilot Usage Records |
| --- | --- | --- |
| 에이전트가 무엇을 했나? | `"action": "pull_request.create"`<br>`"actor_is_agent": true` | `"name": "apply_patch"`<br>`"arguments": "… src/app.js …"` |
| **이렇게 읽습니다** | 에이전트가 PR을 **만들었다**는 사실이 남습니다. | 에이전트가 **어느 파일을 어떻게 고쳤는지**가 남습니다. |

*왼쪽은 GitHub Docs의 에이전트 감사 이벤트 필드, 오른쪽은 이번 시험에서 실제로 기록된 도구 호출입니다.*

> **먼저 알아 두세요**
>
> - Public Preview라 동작과 화면이 바뀔 수 있습니다.
> - Enterprise Managed Users(EMU)를 쓰는 GHEC와 데이터 레지던시 GHEC에서만 쓸 수 있습니다. 문서상 Enterprise가 비용을 내는 Copilot 라이선스 사용자의 활동이 대상입니다.
> - 스트림을 켜면 Enterprise 전체의 기록이 쌓입니다. 일부 사용자만 골라 켜는 방법은 문서에서 찾지 못했습니다.
> - 계정, Enterprise, 세션 ID, 로컬 경로, 지역명은 가렸습니다.

## 요약

- **Copilot 활동 기록을 GitHub 기능으로 받을 수 있습니다.** EMU 기반 GHEC라면 직접 구성하지 않아도 정책을 켜고 목적지만 정하면 됩니다. 사용자 질문(일부 경로 제외, 7장), Copilot이 읽은 파일 내용, 실행한 명령과 결과, 서브에이전트에 내린 지시, 토큰 사용량이 남습니다.
- **Enterprise 감사 로그를 대신하지 않고 보완합니다.** 감사 로그는 “누가 무엇을 했나”, Usage Records는 “무엇을 묻고 어떻게 답했나”를 답합니다. 둘을 같은 저장소로 받으면 됩니다.
- **1 MB 제한은 레코드 1건 단위입니다.** 세션 누적 제한은 없고, 세션 하나는 여러 레코드로 나뉘어 남습니다. 1MB가 넘는 경우, `truncated: true` 표시와 함께 나머지 영역은 기록되지 않습니다.
- **받는 곳은 8종입니다.** Azure Blob, Event Hubs, S3, GCS, Splunk, Datadog에 더해 Microsoft Purview와 Agent 365로도 보낼 수 있습니다.
- **작성일 기준, 아직은 프리뷰입니다.** 공식 문서는 레코드 필드 9개만 설명하고, 정작 중요한 `body` 안에 무엇이 어떻게 남는지는 설명하지 않습니다. 그래서 실제로 켜고 쌓인 로그를 열어 질문, 첨부 파일, 도구 실행, 추론이 어디에 남는지 확인했습니다.
- **EMU 기반 GHEC라면 지금 바로 켜 보세요.** 시험용 Storage 하나로 하루 안에 우리 환경의 기록을 직접 열어 볼 수 있습니다(11장).

## 인사이트

### 1. GitHub 기능만으로 “행위”와 “대화”를 함께 볼 수 있습니다

GitHub가 제공하는 두 기록이 각각 어떤 질문에 답하는지 나란히 놓으면 이렇습니다.

| 보안·감사 담당자의 질문 | Enterprise 감사 로그 | Usage Records |
| --- | --- | --- |
| 누가 Copilot 정책을 바꿨나? | **예** (`copilot.cfb_enterprise_settings_changed`) | — |
| 에이전트가 어느 저장소에 PR을 만들었나? | **예** (`actor:Copilot`, `pull_request.create`) | 직접은 아니요 |
| 사용자가 Copilot에 무엇을 물었나? | 아니요 | **예** (일부 경로 제외) |
| 에이전트가 어떤 파일을 읽었나? | 아니요 | **예**, 파일 원문까지 |
| 에이전트가 어떤 셸 명령을 실행했고 결과는? | 아니요 | **예** |
| 리뷰 에이전트가 왜 반려했나? | 아니요 | **예** (`Spec ❌ … 레이아웃 깨짐`) |

표의 “아니요”는 감사 로그 기능 기준입니다. 이미 프록시나 클라이언트 로그로 이 내용을 모으고 있었다면 볼 수 있던 정보입니다. 달라진 점은 **별도 구성 없이 GitHub 기능으로, 모든 Copilot 클라이언트에 대해 같은 형식으로** 받을 수 있게 됐다는 것입니다. 에이전트가 사람 대신 파일을 읽고 명령을 실행할수록 이 차이가 커집니다.

### 2. 로그에는 내가 입력한 질문보다 훨씬 많은 것이 남습니다

“이거 무슨 내용?” 한 줄을 물었는데 로그에는 이렇게 남았습니다.

| 내가 한 일 | 로그에 남은 것 |
| --- | --- |
| 파일 하나를 첨부하고 “이거 무슨 내용?”이라고 물음 | 사람 메시지 1개 + Copilot이 끼워 넣은 지침 메시지 3개 |
| (보이지 않음) | Copilot이 `view`로 첨부 파일을 연 기록 |
| (보이지 않음) | **첨부 파일 원문 10,005자 전체** |
| 답변을 받음 | 답변 전문, 추론 요약, 토큰 수 |

### 3. 프리뷰라서 아직 더 확인해야 할 부분도 있었습니다

| 빈틈 | 운영에 미치는 영향 |
| --- | --- |
| 일부 경로의 요청 본문이 깨져 있음 | 그 세션은 “사용자가 무엇을 시켰나”를 복원할 수 없습니다. |
| 같은 레코드가 여러 번 들어옴 | `event_id`로 중복을 지우지 않으면 사용량이 부풀려집니다. |
| 문서와 다른 형식 (`@timestamp` 문자열 등) | 문서대로 만든 파서가 깨질 수 있습니다. |

그래도 GitHub Enterprise Cloud EMU와 함께 Copilot을 쓰고 있는 고객에게는 충분히 의미 있는 기능입니다.

## 1. Enterprise 감사 로그와 무엇이 다른가

| 구분 | Enterprise 감사 로그 | Copilot Usage Records |
| --- | --- | --- |
| 상태 | GA | Public Preview (EMU 기반 GHEC, 데이터 레지던시 GHEC) |
| 남는 것 | 설정·정책 변경, 접근, 멤버십, Git, Actions, Copilot 에이전트의 행위 | 모든 Copilot 클라이언트의 모델 요청·응답 원문 |
| 대상 클라이언트 | — | 클라우드 에이전트, Copilot CLI, VS Code, Visual Studio, JetBrains·Eclipse 등 파트너 IDE (문서 기준) |
| 켜는 곳 | 기본 제공 | AI controls → Copilot → “Billing & usage”의 `Copilot Usage Records Streaming`, `Copilot Usage Records API` 정책 |
| 화면에서 조회 | Enterprise Settings → Audit log (`actor:Copilot`은 180일) | 없음 |
| REST API | `GET /enterprises/{enterprise}/audit-log` | `GET /enterprises/{enterprise}/copilot/usage-records` (최근 48시간, 페이지당 최대 25건, EMU Enterprise owner) |
| 스트리밍 | Blob, Event Hubs, S3, GCS, Splunk, Datadog | 위 6종 + Purview, Agent 365 |
| GitHub 보관 | 180일 (Git 이벤트 7일) | API는 48시간. 장기 보관은 스트리밍 목적지에서만 |
| 저장소·PR 정보 | `repo`, `agent_session_id` 있음 | 없음 |

Usage Records는 화면에서 볼 수 없고 API로도 48시간만 조회됩니다. **오래 남기려면 스트리밍으로 받아야 합니다.**

### 무엇을 보려면 어디를 보나

| 보려는 것 | 볼 곳 |
| --- | --- |
| Copilot 정책을 누가 언제 바꿨는지 | 감사 로그 |
| 에이전트가 어느 저장소에 어떤 PR을 만들었는지 | 감사 로그 `actor:Copilot` |
| 사용자의 질문, 답변, 에이전트가 실행한 명령과 쓴 코드 | Usage Records 스트리밍 |
| 어제 특정 사용자가 무엇을 했는지 빠르게 | Usage Records REST API (`user_id`, `type`, `created`로 필터) |
| Microsoft 보안·컴플라이언스 도구에서 다른 AI 활동과 함께 보기 | Purview 또는 Agent 365로 스트리밍 |
| 에이전트의 행위와 대화를 함께 | 두 로그를 같은 목적지로 받아 시각과 내용으로 연결 |

## 2. 어디로 받을 수 있나

정책을 켠 뒤 Enterprise Settings → Audit log → Log streaming에서 목적지를 고릅니다. 이번 시험은 Azure Blob Storage로 받았습니다.

| 목적지 | 받는 것 | 인증 | 알아 둘 점 |
| --- | --- | --- | --- |
| **Azure Blob Storage** (이번 시험) | 감사 + Copilot | 컨테이너 SAS URL (Create, Write) | 이번 시험처럼 계정 키로 서명한 SAS를 쓰면 Storage의 키 인증(Shared Key)이 켜져 있어야 합니다. 데이터 레지던시 GHEC는 Storage IP 방화벽을 쓸 수 없습니다. |
| Azure Event Hubs | 감사 + Copilot | 연결 문자열 | Stream Analytics, Sentinel 연계. 데이터 레지던시 GHEC는 IP 방화벽 불가 |
| Amazon S3 | 감사 + Copilot | Access key 또는 OIDC | |
| Google Cloud Storage | 감사 + Copilot | 서비스 계정 키 | |
| Splunk | 감사 + Copilot | HEC 토큰 | 본문이 커서 수집 비용을 먼저 따져 봐야 합니다. |
| Datadog | 감사 + Copilot | API 키 | 18시간 지난 로그는 받지 않습니다. |
| **Microsoft Purview** | Copilot만 | Microsoft Entra 승인 | Microsoft 컴플라이언스 쪽에서 Copilot 활동을 봅니다. |
| **Microsoft Agent 365** (2026-11 추가) | Copilot만 | Microsoft Entra 승인 | 다른 AI 에이전트와 함께 세션을 봅니다. 연결마다 **원문 포함(Include raw content)** 을 끌 수 있습니다. |

Agent 365의 원문 포함 설정은 민감도를 조절하는 몇 안 되는 수단입니다.

| 원문 포함 | Agent 365에 가는 것 |
| --- | --- |
| 켬 (기본값) | 질문, 답변, 도구 입력과 결과, 클라이언트 주소 |
| 끔 | 날짜, 모델 이름, 토큰 수, 도구 이름 같은 메타데이터만 |

여러 목적지로 동시에 보내는 기능도 프리뷰로 있습니다. 예를 들어 원문은 고객 Blob에만 쌓고, Agent 365에는 메타데이터만 보내는 구성을 생각해 볼 수 있습니다.

## 3. 레코드 한 건을 열어 보면

Blob에는 `YYYY/MM/DD/HH/MM/<uuid>.json.log.gz` 경로로 약 1분마다 파일이 쌓였습니다. 파일 하나에 레코드가 1~18건 들어 있고, 모델 호출 1번마다 요청(request) 1건과 응답(response) 1건이 생깁니다.

공식 문서는 아래 필드까지만 설명합니다. `body` 안쪽(5~7장)은 문서에 없어서 직접 열어 확인한 내용입니다.

```text
{
  "@timestamp": "1794373065875",      // 문서는 숫자라고 하지만 Blob에서는 문자열
  "user_id": <숫자 ID>,               // 사용자 이름이 아니라 숫자만
  "enterprise_id": <숫자 ID>,
  "type": "request",                  // request 또는 response
  "endpoint": "responses-ws",         // 어느 경로로 모델을 불렀나
  "event_id": "78e772aa-…",           // 중복 제거 기준
  "github_request_id": "…",
  "body": "{\"type\":\"response.create\", …}"   // 모델과 주고받은 원문 전체
}
```

| 필드 | 이렇게 읽습니다 |
| --- | --- |
| `user_id` | 숫자만 있습니다. 사람 이름으로 바꾸려면 EMU 사용자 목록과 따로 연결해야 합니다. |
| `body` | 핵심입니다. 질문, 대화 이력, 도구 호출과 결과가 모두 이 문자열 안에 있습니다. |
| `event_id` | 같은 레코드가 여러 번 들어올 수 있어(at-least-once) 이 값으로 중복을 지웁니다. |
| `truncated` | 문서상 1 MB를 넘어 잘렸을 때만 붙습니다. 이번 시험에서는 한 번도 보지 못했습니다(4장). |

## 4. 1 MB 제한은 무엇 단위로 걸리나

고객에게서 실제로 받은 문의입니다. “레코드마다 크기 제한이 있나요? 넘으면 표시가 되나요? 그 제한은 세션 단위인가요, 스트리밍 단위인가요? 세션이 길어지면 어떻게 되나요?”

### Q1. 크기 제한과 표시

문서에 따르면 `body`는 **1 MB 문서 크기 제한**에 맞춰 잘릴 수 있고, 잘리면 레코드에 `truncated: true`가 붙습니다.

### Q2. 제한 단위는 레코드 1건입니다

스트리밍에는 단위가 세 가지 있어서 헷갈리기 쉽습니다.

| 단위 | 무엇인가 | 이번 시험에서 본 크기 | 1 MB 제한 |
| --- | --- | --- | --- |
| **레코드** | 모델 호출 1번의 request 또는 response `body` 하나 | 중앙값 281 KB, 최대 3.56 MB | **여기에 걸립니다** (문서 기준. Blob에서는 실제로 잘리지 않음, Q5) |
| 스트리밍 파일 | 약 1분마다 Blob에 쌓이는 `.json.log.gz` 하나. 레코드 1~18건이 줄 단위로 들어 있음 | 담긴 레코드 수에 따라 다름 | 해당 없음 (문서에 언급 없음) |
| 세션 | 대화창 하나. 레코드 수십~수백 건 | 가장 긴 세션: 11분에 레코드 137건 | **누적 제한 없음** |

**이렇게 읽습니다.** 1 MB는 세션 전체나 파일 하나가 아니라 **레코드 한 건**의 크기 기준입니다. 세션이 아무리 길어도 기록이 멈추지는 않습니다.

### Q3. 세션 하나는 여러 레코드로 나뉘어 남습니다

세션 ID로 묶을 수 있었던 것 중 가장 긴 세션은 11분 동안 레코드 137건으로 나뉘어 들어왔습니다. 그중 8건이 1 MB를 넘었지만 **그 뒤의 레코드도 계속 정상으로 쌓였습니다.**

나뉜 레코드를 다시 한 세션으로 묶을 때 쓰는 값입니다.

| 묶는 값 | 묶이는 범위 | 주의 |
| --- | --- | --- |
| `X-Client-Session-Id` (`body` 안) | 대화창 하나 | `responses-ws` 경로에만 있습니다. 다른 경로는 작업 경로나 시각으로 맞춰야 했습니다. |
| `X-Interaction-Id` (`body` 안) | 질문 하나(턴) | 위와 같음 |
| `previous_response_id` (`body` 안) | 직전 응답 → 다음 요청 | 같은 연결 안에서만 이어집니다. |
| `github_request_id` | `responses-ws`는 연결 하나(최대 40건), 다른 경로는 호출 하나 | 세션 ID 대용으로 쓰기는 어렵습니다. |

### Q4. 세션이 길어지면 레코드도 커지나

경우에 따라 다릅니다. 커지는 것은 **대화 전체를 매번 다시 보내는 요청**뿐이었습니다.

| 경우 | 크기 변화 | 세션이 길어지면 |
| --- | --- | --- |
| `/responses` 메인 에이전트 | 매번 대화 전체를 보냄: 40 → 129 → 200 → 294 KB (18분, 54번 호출) | **커집니다.** 이 속도면 약 50분 더 쓰면 1 MB에 닿을 것으로 추정 |
| `responses-ws` 같은 연결의 후속 호출 | 이전 응답 키로 새 내용만 보냄: 294~321 KB로 거의 일정 | 일정 |
| `responses-ws` 재연결 직후 | 대화 전체 재전송: 510 KB → 9분 뒤 619 KB | 커집니다 |
| 응답 (모든 경로) | 약 0.5~1 MB. 도구 정의 반복과 답변 길이에 좌우 | 관계없음 |

### Q5. 실제로 잘렸나

**한 번도 잘리지 않았습니다.** Blob으로 받은 1,972건 중 1 MB를 넘은 135건이 최대 3.56 MB까지 원문 그대로 들어왔고, `truncated`는 0건이었습니다.

문서와 다른 동작이라 원인은 확정하지 못했습니다. Blob은 파일로 저장하기 때문에 제한이 적용되지 않았을 수 있습니다. 이벤트 크기 한도가 있는 목적지(예: Event Hubs Standard 1 MB)에서는 잘리는지 따로 확인해야 합니다.

만약 끝부분부터 잘린다면(추정) 이런 정보가 먼저 사라집니다.

| 레코드 | 끝부분에 있는 것 | 잘리면 |
| --- | --- | --- |
| 요청 | `tools`, `headers` (세션·턴 ID) | 세션으로 묶을 수 없게 됩니다. |
| 응답 | `response.completed` (최종 상태, 토큰 사용량) | 사용량 집계에서 빠집니다. |

## 5. 시나리오 테스트 1: 파일을 첨부하고 “이거 무슨 내용?”

### 장면 1. 내가 입력한 질문은 메시지 4개 중 1개였습니다

```text
"initiator": "user",
"input": [
  {"role":"system", …},
  {"role":"user", "content":"<EXTREMELY_IMPORTANT>You have superpowers…"},     // Copilot이 끼워 넣음
  {"role":"user", "content":"<system_reminder>…"},                             // Copilot이 끼워 넣음
  {"role":"user", "content":"Attached file: agent2-3-azure.md (<로컬 경로>) 이거 무슨 내용?"},   // ← 실제 사람 입력
  {"role":"user", "content":"<system_reminder>IMPORTANT: There are additional deferred tools…"}  // Copilot이 끼워 넣음
]
```

**이렇게 읽습니다.** `role: "user"`라고 해서 모두 사람이 입력한 말은 아닙니다. 스킬 지침, 안내문, 도구 목록도 같은 역할로 들어갑니다. “사용자가 무엇을 물었나”를 뽑으려면 `initiator: "user"`인 요청에서 실제 입력을 골라내는 규칙이 필요합니다.

### 장면 2. 질문에는 파일 경로만, 파일 내용은 다음 요청에

| 순서 | 로그 | 이렇게 읽습니다 |
| --- | --- | --- |
| ① 응답 | `"name":"view", "arguments":"{\"path\":\"…/agent2-3-azure.md\"}"` | Copilot이 첨부 파일을 열기로 했습니다. |
| ② 다음 요청 | `"function_call_output", "output":"# 제안 에이전트 2·3 구축 가이드 (Azure) …"` | 첨부 파일 원문 10,005자가 그대로 남았습니다. |

두 기록은 같은 `call_id`로 이어집니다. “에이전트가 어떤 파일을 읽었나”는 이렇게 추적합니다.

### 장면 3. “생각 중…”은 모델마다 다르게 남습니다

| 모델 (응답 형식) | 로그에 남은 추론 | 이렇게 읽습니다 |
| --- | --- | --- |
| `mai-code-2-flash` (OpenAI Responses 형식) | `"summary": "**Fetching weather data** I need to check the weather for <도시>…"`<br>`"encrypted_content": "gAAAAA…(8,980자)"` | 요약만 평문이고 원문은 암호문입니다. 한국어로 물어도 요약은 영어였습니다. |
| `gpt-6-luna` (OpenAI Responses 형식) | `"summary": []` | 추론 토큰 61개를 썼는데 요약이 비어 있었습니다. 항상 남지는 않습니다. |
| `claude-haiku-5-5` (Anthropic Messages 형식) | `"thinking": "I'm reading the three files now, and since they don't depend on each other, I'll request all of them at once."` | 추론이 평문으로 남습니다. |

### 장면 4. 질문은 654바이트인데 모델 입력은 7만 토큰

| 로그에 남은 요청 | 응답의 사용량 |
| --- | --- |
| `"고객에게는 이 파일 두 개를 주면서 뭐라고 하면좋을까"` (654 B) + `previous_response_id` | `"input_tokens": 73939` (캐시 73,790) |

**이렇게 읽습니다.** 요청에는 새 질문만 있지만 모델은 이전 대화 전체를 보고 답했습니다. 이전 대화는 `previous_response_id`라는 키로 이어지고 로그에는 다시 적히지 않습니다. 그래서 이 요청 하나만 봐서는 맥락을 알 수 없고, 키를 따라 대화 전체가 실린 요청까지 거슬러 올라가야 합니다. 그 시작점이 수집 이전이면 복원할 수 없습니다.

반대로 연결이 새로 열리면(세션 재개, 재연결, 모델 변경) 과거 질문, 답변, 파일 내용이 **한 요청에 통째로 다시** 실립니다. 가장 큰 경우 2.54 MB였습니다.

## 6. 시나리오 테스트 2: 코딩 에이전트의 18분

날씨를 물어본 뒤 “한국 날씨 지도 앱”을 설계하고 만들게 했습니다. 메인 에이전트가 계획을 세우고, 구현 서브에이전트가 코드를 쓰고, 리뷰 서브에이전트가 검토하는 구조입니다. 시험 1을 포함해 18분 동안 레코드 295건(원문 118.6 MB)이 쌓였습니다.

로그만으로 재구성한 타임라인입니다.

| 시각 | 누가 | 로그에 남은 것 |
| --- | --- | --- |
| 13:19~13:24 | 메인 에이전트 | 사용자에게 설계 질문 4번(`ask_user`), 설계·계획 문서 작성(`apply_patch`), `git` 커밋 |
| 13:25:07 | 메인 → 구현 | `task` 도구로 “Build app scaffold” 지시. **지시문 전문**이 남음 |
| 13:25:47 | 구현 | 테스트 결과: `✔ defaults to Seoul …`, `ℹ pass 2`, `ℹ fail 0` |
| 13:26:30 | 리뷰 | `Spec ✅`, 파일 5개 생성 확인 |
| 13:29:03 | 리뷰 | `Spec ❌` — 레이아웃 깨짐, 오래된 응답 처리 문제 지적 |
| 13:29:48~13:30:01 | 구현 | `apply_patch` 5번: `src/app.js`, `styles.css`, `index.html`, 테스트 추가 |
| 13:31:37 | 리뷰 | `Spec ❌ / Quality not approved` → 수정 4번 |
| 13:35:45 | 리뷰 | `Spec ✅ / Quality approved`, 테스트 10/10 통과 |
| 13:36:02 | 메인 → 구현 | “Integrate live weather API” 지시 후 사용자가 종료 |

**이렇게 읽습니다.** 에이전트들이 서로 무엇을 지시하고, 어떤 파일을 고치고, 어떤 명령을 실행했는지가 그대로 남습니다. 사람이 화면에서 본 것은 마지막 결과뿐이지만, 로그에는 그 사이의 과정이 모두 있습니다.

다만 이 세션에서 **사람이 처음 입력한 프롬프트는 읽지 못했습니다.** 메인 에이전트의 요청 본문이 전부 깨져 있었기 때문입니다.

## 7. 프리뷰라 아직 아쉬운 장면들

### 장면 1. 사람이 입력한 질문이 깨진 경우가 있었습니다

| 경로 | 요청 본문 | 이렇게 읽습니다 |
| --- | --- | --- |
| `responses-ws` | 평문 JSON | 질문, 세션 ID 모두 읽힙니다. |
| `/responses` 일부, `/v1/messages`(Claude) 이번에 본 전부 | `"(/\u0000H…"` 처럼 깨진 압축 바이트 | zstd 압축 본문이 문자열로 저장되며 일부 바이트가 빠져 **복원이 안 됩니다.** 응답은 읽힙니다. |

어느 경로를 쓸지는 클라이언트가 정하고 관리자가 고를 수 없었습니다. 같은 세션 안에서도 메인 에이전트, 구현, 리뷰가 서로 다른 경로를 썼습니다.

### 장면 2. PR에서 대화로 바로 갈 수 없습니다

| Enterprise 감사 로그 (클라우드 에이전트, 11/26) | Usage Records |
| --- | --- |
| `agent_session.task_started`, `pull_request.create`, `repo`, `agent_session_id` | 같은 작업의 요청·응답은 있지만 `repo`도 `agent_session_id`도 없음 |

**이렇게 읽습니다.** 두 로그를 잇는 공통 키가 없어 시각과 내용으로 맞춰야 했습니다.

### 장면 3. 문서와 다르게 동작한 것

| 항목 | 문서 | 실제 |
| --- | --- | --- |
| `@timestamp` | 숫자 | Blob으로 받은 1,972건 모두 **문자열** |
| 1 MB 제한 | 넘으면 잘리고 `truncated: true` | 1 MB를 넘은 135건이 **최대 3.56 MB까지 잘리지 않음.** `truncated`는 0건 |
| `body` | JSON 문자열 | JSON 외에 SSE 텍스트, 이어 붙인 JSON, 깨진 압축 바이트가 섞임 |

1 MB 제한은 4장에서 자세히 다뤘습니다.

## 8. 얼마나 쌓이나

| 지표 | 값 |
| --- | --- |
| 레코드 1건 크기 | 중앙값 281 KB, 최대 3.56 MB |
| 1 MB 넘는 레코드 | 135건 (6.8%) |
| 사용자 1명 하루 생성량 | 약 83 MB (11/26, 에이전트를 많이 쓴 날의 원문 기준. Blob 압축률 약 3.6배) |
| 적재 지연 | 중앙값 21초, 최대 63초 |

레코드가 큰 이유를 열어 보면 의외였습니다.

| 레코드 | 크기 | 무엇이 차지했나 |
| --- | --- | --- |
| 응답 (실제 출력 18토큰) | 511 KB | 시작·진행·완료 이벤트 3개가 **도구 정의 73~75개를 매번 한 벌씩** 반복. 실제 출력은 약 2% |
| 요청 (대화 전체 재전송) | 2.69 MB | 이전에 읽은 **파일 원문 3개가 약 88%** |

**이렇게 읽습니다.** 크기의 대부분은 “대화”가 아니라 반복되는 도구 정의와 읽은 파일입니다. 사용자 수를 곱해 보면 규모가 금방 커지므로, 켜기 전에 보관 기간과 저장 계층을 정해 두는 것이 좋습니다.

## 9. 켜기 전에 정할 것

| 구분 | 체크 항목 |
| --- | --- |
| **누가 보나** | 로그에 소스 코드, 파일 원문, 명령 출력, 시스템 프롬프트가 남습니다. Storage 데이터 접근 권한(RBAC)을 보안·감사 담당으로 좁힙니다. |
| **얼마나 남기나** | GitHub는 쌓기만 하고 지우지 않습니다. 보존 기간, 변경 불가(WORM), 수명 주기 정책을 Storage에서 정합니다. |
| **어디로 보내나** | 데이터 레지던시 요건이 있으면 목적지 지역을 먼저 맞춥니다. Agent 365에는 원문을 뺀 메타데이터만 보내는 선택지가 있습니다. |
| **네트워크** | 데이터 레지던시 GHEC는 Blob·Event Hubs에 IP 방화벽을 쓸 수 없습니다. SAS는 Create·Write만, 만료일은 비밀 교체 주기에 맞춥니다. |
| **멈추지 않게** | 계정 키로 서명한 SAS를 쓰는 경우, 보안 정책으로 Shared Key를 끄면 Blob 스트림이 **멈춥니다.** 마지막 적재 시각에 알림을 겁니다. 설정 오류는 6일 안에 고쳐야 유실이 없습니다. |
| **읽을 수 있게** | `event_id`로 중복 제거, `@timestamp`는 숫자로 변환, 경로(`endpoint`)별로 파서를 나눕니다. |

스트림을 잠시 멈춰도 7일 안에 재개하면 유실이 없습니다. 7일을 넘기면 1주 전부터 다시 보내고, 3주 이상이면 현재 시점부터 새로 시작합니다.

## 10. 아직 모르는 것

이번 시험으로 확정하지 못한 부분입니다. 프리뷰 동안 바뀔 수 있으니 이후 다시한번 확인이 필요한 부분입니다.

- **경로가 나뉘는 이유.** 같은 모델도 날에 따라 WebSocket과 HTTP 경로를 오갔습니다.
- **요청 본문이 깨지는 원인.** Purview나 Agent 365로 받으면 같은 요청이 읽히는지 비교해 볼 필요가 있습니다.
- **1 MB 잘림이 적용되는 목적지.** Blob에서는 잘리지 않았습니다.
- **수집 범위.** 이번에는 Copilot 앱과 클라우드 에이전트만 봤습니다. IDE 자동완성이나 코드 리뷰도 남는지는 확인하지 못했습니다.
- **클라이언트 주소.** Agent 365 문서는 원문에 클라이언트 주소가 포함된다고 하지만 Blob 레코드에서는 IP를 찾지 못했습니다.

## 11. 지금 바로 켜 보기

설명만으로는 감이 잘 오지 않는 기능입니다. 레코드 한 건을 직접 열어 보는 순간 “우리 회사에서 이걸로 무엇을 볼 수 있겠다”가 바로 보입니다. EMU 기반 GHEC를 쓰고 있다면 시험용 Storage 하나로 하루 안에 확인할 수 있습니다.

**준비 (Azure)**

1. 시험용 Storage 계정과 컨테이너를 만듭니다. 이 로그는 소스 코드만큼 민감하므로 접근할 사람을 먼저 좁히고, 보존 기간도 짧게(예: 7일) 잡습니다.
2. 컨테이너에서 SAS를 만듭니다. 권한은 `Create`, `Write`만, 만료일은 짧게 둡니다.

**켜기 (GitHub, Enterprise owner)**

3. AI controls → Copilot → “Billing & usage”에서 `Copilot Usage Records Streaming`을 켭니다. 최근 48시간 조회도 해 보려면 `Copilot Usage Records API`도 켭니다.
4. Enterprise Settings → Audit log → Log streaming → Azure Blob Storage를 고르고 SAS URL을 넣습니다. **Check endpoint**로 연결을 확인하고 저장합니다.

**확인하기**

5. Copilot에서 평소처럼 질문 하나, 파일을 첨부한 질문 하나, 에이전트 작업 하나를 해 봅니다.
6. 1~2분 뒤 컨테이너에 `.json.log.gz` 파일이 생겼는지 봅니다. 파일을 열어 아래 세 가지를 찾아보세요.

| 찾아볼 것 | 보이면 |
| --- | --- |
| `"initiator":"user"` | 사용자가 입력한 질문이 남았습니다. |
| `"function_call_output"` | 에이전트가 읽은 파일이나 실행한 명령의 결과가 남았습니다. |
| `"truncated"` | 우리 목적지에서 1 MB 잘림이 생겼습니다. |

7. REST API로도 같은 기록을 볼 수 있습니다(최근 48시간).

```bash
gh api "/enterprises/<ENTERPRISE>/copilot/usage-records?per_page=5"
```

**우리 환경에서 꼭 확인해 볼 것**

이 글의 시험은 사용자 1명, Copilot 앱과 클라우드 에이전트, Azure Blob 기준입니다. 고객 환경에서는 아래를 직접 확인해 보시길 권합니다.

- 주로 쓰는 클라이언트(VS Code, Visual Studio, JetBrains 등)의 기록도 같은 모양으로 남는지
- 사람이 입력한 질문이 읽히는지, 깨진 요청이 얼마나 되는지
- 실제로 쓸 목적지(Event Hubs, Splunk, Purview 등)에서 `truncated`가 생기는지
- 하루 동안 쌓이는 양이 우리 사용자 수 기준으로 얼마인지

> 스트림을 켜면 Enterprise 전체의 기록이 쌓입니다. 시험이라도 켜기 전에 사내 보안·개인정보 담당과 접근 권한, 보존 기간, 사용자 고지가 필요한지를 먼저 확인하세요. 확인이 끝나면 스트림은 언제든 멈추거나 지울 수 있습니다.

## 마치며

GitHub 감사 로그는 “Copilot이 무엇을 했나”를 알려 주고, 그 안쪽은 고객이 직접 구성해서 남겨 왔습니다. Copilot Usage Records는 “Copilot에게 무엇을 시켰고, Copilot이 무엇을 보고 무엇을 실행했나”를 GitHub 기능으로 남겨 줍니다. 클라이언트마다 따로 수집하지 않아도 된다는 점에서, 에이전트에게 코드와 명령을 맡기는 조직일수록 의미가 큽니다.

이미 직접 구성한 수집 체계가 있다면 바로 바꿀 필요는 없습니다. 같은 기간을 두 방식으로 받아 보고 수집 범위와 운영 부담을 비교해 보는 것부터 권합니다.

아직 프리뷰라 읽을 수 없는 요청도 있고, PR과 바로 이어지지도 않습니다. 그래도 저는 고객에게 지금 켜 보기를 권합니다. 기록은 켠 시점부터만 쌓이고, 빈틈은 프리뷰 동안 고쳐질 수 있지만 지나간 기록은 다시 받을 수 없기 때문입니다. 프리뷰 기간에 우리 환경에서 직접 확인해 두면, 정식 출시 때 무엇을 요청하고 어떻게 운영할지 훨씬 분명해집니다.

## 참고 자료

기능 범위는 2026년 12월 14일 기준 GitHub Docs와 Changelog입니다.

- [Copilot agent session streaming is now in public preview (2026-07-02)](https://github.blog/changelog/2026-07-02-copilot-agent-session-streaming-is-now-in-public-preview/)
- [Monitor GitHub Copilot activity through Microsoft Agent 365 (2026-11-17)](https://github.blog/changelog/2026-11-17-monitor-github-copilot-activity-through-microsoft-agent-365/)
- [Streaming the audit log for your enterprise](https://docs.github.com/en/enterprise-cloud@latest/admin/monitoring-activity-in-your-enterprise/reviewing-audit-logs-for-your-enterprise/streaming-the-audit-log-for-your-enterprise)
- [Audit log events for agents](https://docs.github.com/en/enterprise-cloud@latest/copilot/reference/enterprise-administrators/agentic-audit-log-events)
- [Get Copilot usage records for an enterprise (REST API)](https://docs.github.com/en/enterprise-cloud@latest/rest/copilot/copilot-usage-metrics#get-copilot-usage-records-for-an-enterprise)
- [About the audit log for your enterprise](https://docs.github.com/en/enterprise-cloud@latest/admin/monitoring-activity-in-your-enterprise/reviewing-audit-logs-for-your-enterprise/about-the-audit-log-for-your-enterprise)
