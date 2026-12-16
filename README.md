# 블로그 포스팅 가이드

## 새 블로그 미리보기

Node.js 22 이상에서 `npm ci`를 한 번 실행한 뒤 `npm run dev`를 실행하세요. 기본 주소는 `http://localhost:8080/azurekorea/`입니다. 글과 이미지는 기존 위치에서 편집합니다. `npm run build`는 `_preview/`에 정적 HTML을 생성하고, `npm test`는 글 주소, 표, Mermaid, GA4 설정을 검사합니다.

새 빌드는 검토용입니다. 전환 전까지 기존 GitHub Pages 배포와 Codespaces 설정은 아래의 Jekyll 방식을 유지합니다.

## 신규 기능 업데이트 자동 수집

공식 Azure RSS의 최신 6개 항목을 GitHub Actions로 매일 한국 시간 오전 6시(UTC 21시)에 수집합니다. 제목과 요약은 MyMemory로 자동 번역하며, 이미 번역한 항목은 재사용합니다. 공개 RSS 텍스트만 외부 번역 서비스로 전송하며 API 키는 필요하지 않습니다. 번역 제공사의 한도가 적용되며, 선택적으로 저장소 변수 `MYMEMORY_EMAIL`을 설정할 수 있습니다.

데이터는 `microsoft/azurekorea`의 `azure-updates` 브랜치 아래 `updates/` 폴더에 커밋됩니다.

- `latest.json`: 화면에 표시할 한국어 최신 목록
- `all.json`: 원문·번역을 포함한 링크별 누적 목록
- `daily/YYYY-MM-DD.json`: 한국 시간 수집 날짜별 스냅샷. 같은 날짜에 재실행하면 해당 날짜 파일을 갱신합니다.

수집 실패 시 기존 파일을 보존합니다. 번역 실패 항목은 일별 파일에 미번역 상태로 저장해 재시도하며, 기존 한국어 게시 데이터는 유지합니다. 수집 후 Pages 워크플로를 명시적으로 실행하므로 봇 커밋이 다른 워크플로를 자동으로 촉발하지 않는 GitHub 제한에도 갱신됩니다.

예약 실행은 워크플로가 기본 브랜치 `main`에 병합된 후 활성화됩니다. `main`의 필수 PR 승인 정책은 우회하지 않습니다. Actions의 **Collect Azure updates**에서 수동 실행할 수 있으며, 로컬에서는 `npm run updates:sync`를 사용합니다. Pages 빌드는 데이터 브랜치의 최신 목록을 불러오고, 아직 데이터 브랜치가 없으면 코드에 포함된 초기 데이터를 사용합니다.

## 레포지토리 복제

1. 브라우저에서 [https://github.com/microsoft/azurekorea](https://github.com/microsoft/azurekorea)에 접속한 뒤, **회사 계정(alias@microsoft.com)**으로 GitHub에 로그인합니다.
2. 오른쪽 상단 Fork 버튼을 클릭합니다.
    
    ![image.png](assets/images/guide/image.png)
    
3. Owner에 본인 계정을 선택하고 `Create fork` 버튼을 클릭합니다.
    
    ![image.png](assets/images/guide/image%201.png)
    
4. 복제가 완료되면 본인 계정에서 **azurekorea** 레포지토리를 확인할 수 있습니다.
5. Code 버튼을 클릭하고 `Codespaces` 탭을 선택합니다.
6. `Create codespace on main` 버튼을 클릭합니다.
    
    ![image.png](assets/images/guide/image%202.png)
    

## Codespaces 구성

Codespaces에 필요한 환경은 `.devcontainer/devcontainer.json` 파일에 구성되어 있어, 자동으로 세팅됩니다.

구성이 완료되면 Preview 페이지에서 수정 사항을 실시간으로 확인하며 포스트를 작성할 수 있습니다.

* 초기 구성 시 약간의 시간이 소요될 수 있습니다. (약 1~3분)

1. 화면이 뜨더라도 터미널의 의존성 설치 프로세스가 끝날 때까지 잠시 기다려주세요.
    
    ![image.png](assets/images/guide/image%203.png)
    
2. 컨테이너 구성이 완료되면 아래 명령어를 실행해 줍니다.
    
    **최초 1회 실행**
    
    ```bash
    bundle config set path vendor/bundle
    bundle install
    bundle info webrick >/dev/null 2>&1 || bundle add webrick
    ```
    
    **이후 아래 명령어만 실행**
    
    ```bash
    bundle exec jekyll serve --host 0.0.0.0 --livereload --force_polling --baseurl ""
    ```
    
3. 자동으로 열린 새탭에서 정상적으로 실행이 되지 않을 경우, 터미널의 Server address를 클릭하면 새 탭에서 정상적으로 Preview를 확인하실 수 있습니다.

**(팝업 차단)** 팝업 차단 알림이 뜰 경우, 해당 사이트에 대한 팝업 차단을 해제하고, 실행중인 프로세스를 중지 후, 아래 명령어를 한 번 더 실행합니다.

```bash
bundle exec jekyll serve --host 0.0.0.0 --livereload --force_polling --baseurl ""
```

## Google Analytics 4 설정

1. Google Analytics의 **관리 > 데이터 스트림**에서 배포된 사이트의 웹 스트림을 만들거나 선택하고 `G-...` 형식의 측정 ID를 확인합니다.
2. 조직의 개인정보 및 쿠키 정책을 확인한 뒤, [_config.yml](_config.yml)의 `google_analytics`에 측정 ID를 입력합니다. 값을 비워 두거나 로컬 개발 모드로 실행하면 태그를 로드하지 않습니다.
3. `main`에 반영해 GitHub Pages 배포가 완료되면, 배포된 사이트를 열고 Google Analytics의 **실시간** 보고서에서 `page_view` 이벤트를 확인합니다.

## 포스트 작성 가이드

수정할 부분은 아래와 같습니다.

- _posts : 실제 포스트.md 업로드 폴더
- assets/images/profiles : 프로필 사진(필수) 업로드 폴더
- assets/images/thumbnails : 포스트 썸네일(필수) 업로드 폴더
- assets/images/{본인alias} (생성): 포스트 내 이미지 업로드 폴더
- _config.yml : 작성자 정보 등록 파일 (최초 1회)

**작성자 정보 등록**

1. assets/images/profiles 폴더에 본인이 사용할 프로필 이미지를 복사해 줍니다.
2. _config.yml 파일을 열어 authors: 필드 마지막에 아래 내용을 추가해 줍니다.
    
    ```yaml
    {alias}:
        name: {alias}
        display_name: {writer name}
        avatar: 'assets/images/profiles/{profile_image_name}'
        email: {alias}@microsoft.com
        description: {description}
    
    **example**
      annajeong:
        name: annajeong
        display_name: Boram Jeong
        avatar: 'assets/images/profiles/annajeong.jpg'
        email: annajeong@microsoft.com
        description: "Azure Infra Technical Specialist"
    ```
    

**포스트 작성**

1. _posts 폴더에 {yyyy-mm-dd}-{postname}.md 파일을 생성합니다.
2. 최상단에 아래 내용을 작성합니다.
    
    ```yaml
    ---
    layout: post
    title:  "{post title}"
    author: {alias}
    tag: [ {,으로 구분하여 작성} ]
    category: [ Solution / Update / Business 중 선택 1]
    image: assets/images/thumnails/{thumbnail_image_name}
    ---
    ```
    
3. Markdown을 활용해 내용을 작성합니다.
4. 작성이 완료되면 thumbnails로 사용할 이미지를 assets/images/thumbnails에 복사한 뒤, 상단의 image 부분을 수정합니다.

**[링크 첨부]**
1. 아래와 같이 사용합니다.
    ```markdown
    [링크 설명](http://)
    ```
    * 링크 설명에 '|'가 있으면 인식이 안됩니다.

**[이미지 첨부]**

1. assets/images/{alias} 폴더 하위에 images 폴더에 이미지를 업로드합니다.
2. 아래와 같이 사용합니다.
    
    ```markdown
    ![이미지 설명](../assets/images/{alias}/{image_name})
    ```
    

**[YouTube 동영상 첨부]**

1. 아래와 같이 사용합니다.
    
    ```markdown
    [![비디오 설명](http://img.youtube.com/vi/{동영상 HASH}/0.jpg)](https://youtu.be/{동영상 HASH})
    ```
    

* 이 외의 내용은 Markdown 표준 작성법에 따릅니다.

### 포스트 업로드

1. Repository Clone 받은 폴더로 이동하여 터미널을 켭니다.
2. 아래 명령어를 사용하여 본인 Repository에 변경 내용을 푸시합니다.
    
    ```markdown
    git add .
    git commit -m "commit messgage"
    git push
    ```
    
3. GitHub 포털에 접속하여 본인 Repository로 이동합니다.
4. 상단의 Pull Requests 를 클릭합니다.
    
    ![image.png](assets/images/guide/image3.png)

5. New pull request 버튼을 클릭합니다.
6. 변경 내용을 확인한 후 Create pull request 버튼을 클릭합니다.

    ![image.png](assets/images/guide/image4.png)

### Azure Korea 블로그

완성된 포스트는 [Azure Korea](https://microsoft.github.io/azurekorea/)에서 확인 가능합니다.