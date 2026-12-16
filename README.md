# 블로그 포스팅 가이드

## 로컬에서 실행

Node.js 22 이상에서 저장소 루트에서 다음 명령을 실행합니다.

```bash
npm install
npm run dev
```

[로컬 미리보기](http://localhost:8080/azurekorea/)에서 글을 확인하세요. Eleventy는 `npm run build`로 `_preview/`에 정적 HTML을 생성합니다. 생성된 파일은 수정하거나 커밋하지 않습니다.

블로그 UI를 수정할 때는 [azure-korea-color-guide.md](docs/design/azure-korea-color-guide.md)를 따릅니다. Copilot 작업 지침에도 같은 가이드가 연결되어 있습니다.

## 레포지토리 복제

1. 회사 GitHub 계정으로 로그인한 뒤 [microsoft/azurekorea](https://github.com/microsoft/azurekorea)에서 **Fork**를 선택합니다.
2. **Owner**에서 본인 계정을 선택하고 **Create fork**를 누릅니다.
3. Codespaces에서 작업하려면 생성된 포크에서 **Code → Codespaces → Create codespace on main**을 선택합니다.

## Codespaces 구성

Codespaces는 Node.js 22 환경을 준비하고 의존성을 설치합니다. 설치가 끝나면 `npm run dev`를 실행하고, **Ports** 탭의 8080 주소에 `/azurekorea/`를 붙여 미리보기를 엽니다.

## 포스트 작성 가이드

### 작성자 등록 (최초 1회)

프로필 이미지를 `assets/images/profiles/`에 추가하고, [site.yml](blog/site.yml)의 기존 `authors:` 항목 아래에 본인 GitHub 별칭을 등록하세요. 이미 등록된 작성자는 이 단계를 건너뜁니다.

```yaml
authors:
  your-alias:
    display_name: Your Name
    avatar: assets/images/profiles/your-alias.jpg
```

### 새 글 작성

1. `_posts/`에 `YYYY-MM-DD-post-slug.md` 형식으로 파일을 만듭니다. 예: `2026-12-16-azure-network-guide.md`. 날짜는 글 정렬에, `post-slug`는 공개 주소 `/azurekorea/post-slug/`에 쓰입니다. 게시된 글의 파일명을 바꾸면 기존 링크가 깨질 수 있습니다.
2. 목록에 표시할 썸네일은 `assets/images/thumnails/`에 추가합니다. 저장소의 실제 폴더명은 `thumnails`입니다. 본문 이미지는 `assets/images/<alias>/`에 두고 대소문자를 포함해 파일명을 정확히 맞춥니다.
3. 파일 첫 줄부터 아래처럼 YAML 메타데이터를 작성하고, 닫는 `---` 다음에 Markdown 본문을 작성합니다. `author`는 등록한 작성자 키와 일치해야 합니다. `category`는 `Solution`(솔루션), `Update`(신기능), `Trend`(적용 사례) 중 선택하고, `tag`에는 관련 제품명과 주제를 배열로 적습니다.

```yaml
---
title: "Azure 네트워크 구성 가이드"
author: your-alias
category: [Solution]
tag: [Azure Virtual Network, Azure Firewall]
image: assets/images/thumnails/azure-network-guide.png
---
```

선택 항목으로 `toc: true`는 본문 목차를 표시하고, `featured: true`는 홈 추천 글 후보에 포함합니다. `published: false`인 글은 빌드와 미리보기에서 제외됩니다. 게시 전 확인이 필요하면 로컬에서만 값을 잠시 빼고 확인하세요.

### 본문 작성 예시

글 제목은 메타데이터에서 표시되므로 본문의 섹션은 `##`부터 시작합니다. 표와 Mermaid는 아래처럼 표준 Markdown으로 작성합니다. 표 셀 안에 `|`를 넣을 때는 `\|`로 작성하세요.

````markdown
## 구성 요소

| 구성 요소 | 역할 |
| --- | --- |
| Azure Firewall | 네트워크 트래픽 필터링 |

![네트워크 구성도](../assets/images/your-alias/network-diagram.png)

[Azure Firewall 문서](https://learn.microsoft.com/azure/firewall/)

```mermaid
flowchart LR
    Client --> Firewall
    Firewall --> App
```
````

코드 예제에는 `bash`, `yaml`, `json`처럼 언어를 표시합니다. YouTube 영상은 `[영상 제목](https://youtu.be/VIDEO_ID)`처럼 링크로 추가할 수 있습니다.

### 검토 및 게시

1. `npm run dev`로 제목, 작성자, 썸네일, 본문 링크와 이미지를 확인합니다. 표와 Mermaid가 있다면 좁은 화면에서도 확인합니다.
2. `npm run build`와 `npm test`를 실행합니다.
3. 글·이미지와 필요한 작성자 설정만 커밋하고 포크의 작업 브랜치에 푸시합니다. GitHub에서 원본 `microsoft/azurekorea`의 `main`을 대상으로 PR을 열고, 병합 후 GitHub Pages 배포에서 게시 결과를 확인합니다.

게시된 글은 [Azure Korea](https://microsoft.github.io/azurekorea/)에서 확인할 수 있습니다.

## 라이선스 및 콘텐츠 이용

- **라이선스 고지:** [LICENSE.txt](LICENSE.txt)는 WowThemes.net에서 제공한 소프트웨어의 MIT 라이선스 고지입니다. 이 고지를 블로그 글, 이미지, 코드 예제 전체에 적용되는 재사용 허가로 해석하지 마세요. 재사용하려는 자료에 별도 라이선스가 표시되어 있다면 해당 조건을 따르고, 조건이 명확하지 않으면 권리자에게 확인하세요.
- **외부 자료 인용·번역:** 글에 외부 자료나 번역문을 포함할 때는 원문 링크와 출처를 표시하고, 해당 자료의 이용 조건을 확인하세요. 출처 표기가 복제·번역·재배포 허가를 대신하지는 않습니다. 신규 기능 업데이트의 자동 번역은 참고용이며, 정확한 내용과 적용 조건은 연결된 공식 원문을 확인하세요.
- **상표와 로고:** Microsoft 제품명과 로고 사용에는 [Microsoft 상표 및 브랜드 가이드라인](https://www.microsoft.com/legal/intellectualproperty/trademarks)이 적용됩니다. 제3자 상표와 로고는 각 권리자의 가이드라인을 따르세요.

## 문의 및 보안 신고

글의 오류나 사이트 사용 중 발견한 일반 문제는 [GitHub Issues](https://github.com/microsoft/azurekorea/issues)에 알려주세요. 보안 취약점은 공개 이슈로 등록하지 말고 [SECURITY.md](SECURITY.md)에 안내된 Microsoft Security Response Center(MSRC) 경로로 신고해 주세요.